// 달콤 바삭 호떡 타이쿤 — AI 사장님 (난이도: 보통/어려움) — 4차 자유 철판 버전
// 가운데 화구에서 반죽 굽기 → 황금 구간 뒤집기(1/3) → 누르개 대기 → 한 번 더 뒤집기 → 다 익으면 가장자리로 밀어 보온 대기 → 서빙 → 새 반죽 올리기 → 견제 공격.
// tick() 은 이벤트 배열을 돌려준다: {type:'attack', kind} | {type:'win'} | {type:'served', amount} | {type:'burn'}
import {
  ING, ING_ORDER, TARGET, FLIP_TOTAL, ROUND_SIDE, ROUND_COOK_MS, cookRateMul,
  PERFECT_A, PERFECT_B, BURN_AT, PRESS_FULL_MS, PRESS_PERFECT_MS, PRESS_PERFECT_MAX_MS,
  FIRE_SPEED, COMBO_STEP, COMBO_MAX_STEPS, TENSION_MAX, ATTACKS, ATTACK_ORDER,
  ITEM_R, MAX_ITEMS, CENTER_ZONE, EDGE_HEAT, EDGE_READY_HEAT,
  rnd, pick, clamp, fmtWon, COST, NET_TARGET, ATTACK_SHIELD_MS,
} from '../config.js';
import { S } from '../state.js';

const RUSH_NEED = 3;
const RUSH_SPEED = 1.3;
const CENTER_SPEED = 1.0;
// 봇은 자기 나름의 철판 비율(약 1.15)로 위치를 잡는다 — 사람 화면과 거의 같은 배치
const AR = 1.15;
const RN = ITEM_R;
const CENTER_RN = CENTER_ZONE;

function randBotIng() {
  const W = [['honey', 30], ['seed', 32], ['cheese', 38]];
  let r = Math.random() * 100;
  for (const [t, w] of W) { r -= w; if (r < 0) return t; }
  return 'honey';
}

function distPx(a, b) { return Math.hypot((a.x - b.x) * AR, a.y - b.y); }
function heatAt(it) {
  const d = Math.hypot((it.x - 0.5) * AR, it.y - 0.5);
  if (d <= CENTER_RN + RN * 0.12) return CENTER_SPEED;
  const ready = it.round >= FLIP_TOTAL && it.cook >= 66;
  return ready ? EDGE_READY_HEAT : EDGE_HEAT;
}

export function createBot(cfg) {
  // 해당 라운드에서 뒤집을 게이지 지점(정확도 + 반응 지연, 가끔 실수로 늦음)
  function makePlan(round, mistakeRate) {
    const c = cfg;
    const lag = (c.react / 1000) * (100 / (ROUND_COOK_MS[round] || 4000)) * c.speed * 1.6;
    const mistake = Math.random() < mistakeRate;
    return { plan: mistake ? rnd(100, 110) : rnd(c.accMin, c.accMax) + lag, mistake };
  }

  const bot = {
    cfg, diff: cfg.id,
    items: [],
    nextItemId: 0,
    nextPlaceAt: 0,
    lastServeAt: 0,
    money: 0, combo: 0, maxCombo: 0, tension: 0, served: 0, perfect: 0, burnt: 0,
    ingCost: 0, oilCost: 0, waste: 0, sampleLost: 0,
    effects: { fireUntil: 0 }, smokeUntil: 0,
    rushUntil: 0, rushIng: null, rushLeft: 0,
    pendingAt: 0, pendingKind: null, winSent: false, serveLog: [], shieldUntil: 0,
    pushedToEdge: 0, held: 0, placed: 0,

    _edgeSlots() {
      return [
        { x: 0.10, y: 0.26 }, { x: 0.90, y: 0.26 },
        { x: 0.10, y: 0.74 }, { x: 0.90, y: 0.74 },
        { x: 0.10, y: 0.50 }, { x: 0.90, y: 0.50 },
      ];
    },
    _freeSpot(preferEdge) {
      const cands = [];
      if (!preferEdge) {
        cands.push({ x: 0.5, y: 0.5 });
        const near = RN * 2.05;
        cands.push({ x: 0.5 - near / AR, y: 0.5 }, { x: 0.5 + near / AR, y: 0.5 });
        const step = RN * 2.86;
        for (let ring = 1; ring <= 3; ring++) {
          const rad = step * ring, n = 6 * ring;
          for (let k = 0; k < n; k++) {
            const a = (k / n) * Math.PI * 2 + (ring % 2 ? 0.26 : 0);
            cands.push({ x: 0.5 + Math.cos(a) * rad / AR, y: 0.5 + Math.sin(a) * rad });
          }
        }
      }
      for (const e of this._edgeSlots()) cands.push(e);
      for (const c of cands) {
        const p = { x: clamp(c.x, RN * 1.1 / AR, 1 - RN * 1.1 / AR), y: clamp(c.y, RN * 1.1, 1 - RN * 1.1) };
        let ok = true;
        for (const it of this.items) if (distPx(it, p) < RN * 2.0 * 0.95) { ok = false; break; }
        if (ok) return p;
      }
      return null;
    },

    onStart(now) {
      this.items = [];
      this.nextItemId = 0;
      this.ingCost = 0; this.oilCost = 0; this.waste = 0; this.sampleLost = 0;
      this.nextPlaceAt = now + 120;
      this.nextItemAt = Array.from({ length: 6 }, (_, i) => now + 120 + i * this.cfg.fillGap * 0.5);
    },

    // 6차: 골목 대결은 순수익(매출 − 재료·기름 원가 − 폐기 손실)으로 승부
    net() { return Math.round(this.money - this.ingCost - this.oilCost - this.waste); },
    // 6차: 상대가 호떡 시식을 돌려 내 손님을 끌어갔다 — 보온 대기 중인 호떡 하나를 뺏긴다
    receiveSample(now, cup) {
      this.sampleLost = (this.sampleLost || 0) + 1;
      const held = this.items.find((h) => h.stage === 'held') || this.items.slice().sort((a, b) => (b.cook || 0) - (a.cook || 0))[0];
      if (held) { this.items = this.items.filter((x) => x !== held); return true; }
      return false;
    },

    receiveAttack(kind, now) {
      // v28: 피격 보호 — 한 번 공격받은 AI 트럭도 10초 동안 연속 피격 면제
      if ((this.shieldUntil || 0) > now) return false;
      this.shieldUntil = now + ATTACK_SHIELD_MS;
      if (kind === 'fire') { this.effects.fireUntil = now + ATTACKS.fire.dur; }
      else if (kind === 'smoke') { this.smokeUntil = now + ATTACKS.smoke.dur; }
      else if (kind === 'freeze') {
        const occ = this.items.filter((h) => h.stage === 'front' || h.stage === 'back' || h.stage === 'press').sort(() => Math.random() - 0.5).slice(0, 2);
        if (occ.length) for (const h of occ) h.frozenUntil = now + ATTACKS.freeze.dur;
      } else if (kind === 'rush') {
        this.rushUntil = now + ATTACKS.rush.dur; this.rushLeft = RUSH_NEED; this.rushIng = pick(ING_ORDER);
      }
    },

    _place(now, rushOn) {
      if (this.items.length >= Math.min(MAX_ITEMS, 6)) return false;
      const spot = this._freeSpot(false);
      if (!spot) return false;
      const h = {
        id: ++this.nextItemId, stage: 'front', ing: rushOn ? this.rushIng : randBotIng(),
        x: spot.x, y: spot.y, cook: 0, round: 0, perfRounds: new Array(FLIP_TOTAL).fill(false), plan: 0, perfF: false,
        frozenUntil: 0, pressUntil: 0, holdUntil: 0, mistake: false,
      };
      const p = makePlan(0, cfg.id === 'hard' ? 0.025 : 0.10);
      h.plan = p.plan; h.mistake = p.mistake;
      this.items.push(h);
      this.placed++;
      // 6차: 봇 장부 — 재료 원가 + 기름 원가
      this.ingCost += (COST[h.ing] || 0) + 40;
      return true;
    },

    tick(dt, now) {
      const evs = [];
      const c = this.cfg;
      const fire = now < this.effects.fireUntil;
      const smoke = now < this.smokeUntil;
      const rushOn = now < this.rushUntil && this.rushLeft > 0;

      // 단체 손님 폭탄 시간 초과 → 벌금 + 콤보 초기화
      if (this.rushUntil && now >= this.rushUntil) {
        if (this.rushLeft > 0) {
          this.money = Math.max(0, this.money - 1200);
          this.combo = 0;
          evs.push({ type: 'rush_fail', extra: 'rush_fail' });
        }
        this.rushUntil = 0; this.rushLeft = 0; this.rushIng = null;
      }

      // 새 반죽 올리기 — 가운데 빈 자리에 차례로
      if (now >= this.nextPlaceAt) {
        if (this._place(now, rushOn)) {
          this.nextPlaceAt = now + c.fillGap * rnd(0.8, 1.25) * (rushOn ? 0.6 : 1);
        } else {
          this.nextPlaceAt = now + 280;
        }
      }

      for (const h of this.items.slice()) {
        if (h.frozenUntil && now >= h.frozenUntil) h.frozenUntil = 0;
        if (h.frozenUntil > now) continue;

        // 가장자리로 밀어둔 보온 대기 → 잠시 뒤 서빙
        if (h.stage === 'held') {
          if (now >= h.holdUntil) {
            const ing = ING[h.ing] || ING.honey;
            this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo);
            const cm = 1 + Math.min(COMBO_MAX_STEPS, this.combo - 1) * COMBO_STEP;
            let amount = Math.round(ing.price * (h.allPerfect ? 1.25 : 1.0) * cm / 10) * 10;
            if (rushOn && h.ing === this.rushIng) this.rushLeft--;
            this.served++; if (h.allPerfect) this.perfect++;
            this.money += amount;
            this.lastServeAt = now;
            this.tension = Math.min(TENSION_MAX, this.tension + (h.allPerfect ? 15 : 8));
            this.serveLog.push({ t: Math.round(now), ing: h.ing, amount, perfect: h.allPerfect });
            if (this.serveLog.length > 60) this.serveLog.shift();
            evs.push({ type: 'served', amount, perfect: h.allPerfect });
            this.items = this.items.filter((x) => x !== h);
          }
          continue;
        }

        if (h.stage === 'press') {
          if (now >= h.pressUntil) {
            h.round = 1; h.stage = ROUND_SIDE[1] || 'back'; h.cook = 0;
            const p = makePlan(1, c.id === 'hard' ? 0.035 : 0.12);
            h.plan = p.plan; h.mistake = p.mistake;
          }
          continue;
        }

        let rate = 100 / (ROUND_COOK_MS[h.round] || 4000);
        rate *= cookRateMul(h.cook);
        rate *= c.speed;
        rate *= heatAt(h);
        if (fire) rate *= FIRE_SPEED;
        if (smoke) rate *= 0.82;           // 연기: 시야 방해로 느려짐
        if (rushOn) rate *= RUSH_SPEED;
        h.cook += rate * dt;

        if (h.cook >= BURN_AT) {
          const bc = COST[h.ing] || 500;
          this.ingCost = Math.max(0, this.ingCost - bc); this.waste += bc;
          h.stage = 'empty'; h.ing = null; h.cook = 0; h.round = 0;
          this.burnt++; this.combo = 0;
          this.items = this.items.filter((x) => x !== h);
          evs.push({ type: 'burn' });
          continue;
        }

        if (h.cook >= h.plan) {
          const perfect = h.cook >= PERFECT_A && h.cook <= PERFECT_B;
          if (h.round < FLIP_TOTAL) {
            h.perfRounds[h.round] = perfect;
            if (h.round === 0) {
              h.perfF = perfect;
              h.stage = 'press'; h.cook = 0;
              // 5차: 봇은 완벽 구간(350~780ms) 안에서만 누르고 뗀다 (과압으로 터지지 않게)
              h.pressUntil = now + clamp(PRESS_FULL_MS / Math.max(0.55, c.speed), PRESS_PERFECT_MS + 30, PRESS_PERFECT_MAX_MS - 40);
            } else {
              h.round += 1;
              h.stage = ROUND_SIDE[h.round] || 'back';
              h.cook = 0;
              const p = makePlan(h.round, c.id === 'hard' ? 0.035 : 0.12);
              h.plan = p.plan; h.mistake = p.mistake;
            }
          } else {
            // 마지막 면 다 익음 → 가장자리 보온 구역으로 밀어두고(hold) 잠시 뒤 서빙, 그 사이 가운데에 새 반죽
            h.allPerfect = h.perfRounds.every(Boolean) && perfect;
            h.stage = 'held';
            h.heldAt = now;
            h.holdUntil = now + rnd(550, 1500) * (rushOn ? 0.35 : 1);
            const slot = this._freeSpot(true);
            if (slot) { h.x = slot.x; h.y = slot.y; }
            this.pushedToEdge++;
            this.held++;
          }
        }
      }

      // 견제 공격: 게이지가 차면 잠시 뒤 랜덤 공격 발사
      if (this.tension >= TENSION_MAX && !this.pendingAt) {
        this.pendingAt = now + rnd(400, c.attackDelay);
        if (Math.random() > c.attackChance) this.pendingKind = null; // 이번엔 참음
        else { const w = c.aggressive ? [0.3, 0.22, 0.24, 0.24] : [0.25, 0.25, 0.25, 0.25]; let r = Math.random(), k = 0, acc = 0; for (; k < 4; k++) { acc += w[k]; if (r <= acc) break; } this.pendingKind = ATTACK_ORDER[Math.min(3, k)]; }
      }
      if (this.pendingAt && now >= this.pendingAt) {
        if (this.pendingKind) evs.push({ type: 'attack', kind: this.pendingKind });
        this.tension = 0; this.pendingAt = 0; this.pendingKind = null;
      }

      if (!this.winSent && this.net() >= NET_TARGET) { this.winSent = true; evs.push({ type: 'win' }); }
      return evs;
    },
  };
  return bot;
}
