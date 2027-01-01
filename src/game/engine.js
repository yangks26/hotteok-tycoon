// 달콤 바삭 호떡 타이쿤 — 핵심 게임 엔진 (4차 자유 철판 · 열 구역 · 반죽 밀기 개편)
// 고정 6칸(QWEASD) 폐기 → 철판 위 연속 좌표(x,y 정규화)의 items[] · 드래그로 밀기 + 원형 충돌 · 가운데 강불/가장자리 약불·보온
// 기름 붓기 · 도마에서 손으로 빚기 · 여러 번 뒤집어 가며 굽기 · 누르개로 꾹(Hold) · 보온 쟁반(최대 8개)
// 손님 3슬롯 · 콤보/피버 · 견제 게이지 · 방해 4종 · 포장/정산 연출 훅 · AI/멀티
import {
  ING, TARGET, GOLD_START, PERFECT_A, PERFECT_B, WARN_START, BURN_AT,
  FLIP_TOTAL, ROUND_SIDE, ROUND_COOK_MS, cookRateMul,
  OIL_START, OIL_MAX, OIL_POUR, OIL_POUR_CD_MS, OIL_DRAIN_PER_HOLE, OIL_PLACE_COST, OIL_LOW,
  OIL_LOW_SPEED, OIL_LOW_QUALITY, OIL_BONUS_MS, OIL_BONUS_MUL,
  ITEM_R, MAX_ITEMS, CENTER_ZONE, CENTER_HEAT, EDGE_HEAT, EDGE_READY_HEAT,
  TRAY_CAP, COMBO_STEP, COMBO_MAX_STEPS, FEVER_COMBO_EVERY,
  FEVER_MS, FEVER_SPEED, FEVER_REV, FEVER_CAP, TENSION_MAX, TENSION_PERFECT, TENSION_GOLDEN,
  TENSION_FAST, ATTACKS, FIRE_SPEED, SMOKE_HOLES, FREEZE_HOLES, FREEZE_HP,
  CUST, CUST_SLOTS, CUST_REENTRY, CUST_REENTRY_SIM_DAY_TIGHTEN, CUST_REENTRY_MIN_CLAMP, CUST_REENTRY_FEVER_MUL, CUST_WALKER_LEAD_MS, FAST_TIP_REMAIN, AI,
  CRAFT_MS, DOUGH_REFILL_MS, PRESS_FULL_MS, PRESS_PERFECT_MS, PRESS_AUTO_MS, PRESS_IDLE_MS,
  PRESS_PERFECT_MAX_MS, PRESS_OVER_MS, PRESS_BURST_PRICE_MUL, PRESS_OVER_PRICE_MUL, PRESS_STICK_PRICE_MUL,
  PRESS_ZONE_GOOD, PRESS_ZONE_OVER, FLIP_ANIM_MS,
  PRESS_OIL_MAX, PRESS_OIL_USE, CRISPY_COOK_MIN, CRISPY_TIP, PREF_WELL, PREF_RATE, CUST_REACT, CUST_REACT_BY_ING, PREF_REACT,
  clamp, rnd, fmtWon, pick,
  // ===== 6차: 2.5D 골목 트럭 시뮬레이터 =====
  SIM_DAY_MS, NET_TARGET, DUEL_TIME_MS, COST, OIL_COST, OIL_COST_UPG,
  // ===== v28: 멀티 개편 — 견제 쿨타임 · 피격 보호 · 방 시간 · 대결 모드 3종 =====
  ATTACK_COOLDOWN_MS, ATTACK_SHIELD_MS, MULTI_RULES, RACE_TARGET, COOP_TARGET_PER, SURVIVAL_HEARTS,
  FIRE_OIL_LOW_MS, FIRE_BURNT_MS, FIRE_COOL_MS, FIRE_RADIUS, FIRE_SPREAD_HEAT, FIRE_SPREAD_SMOKE, EXT_SPRAY_MS, EXT_RANGE_PX,
  GREET_EXT_MS, GREET_TEXT, PEST_ENABLED, PEST_MIN_MS, PEST_MAX_MS, PEST_APPROACH_MS, GUST_MIN_MS, GUST_MAX_MS, GUST_MS, GUST_COLD_MUL,
  SAMPLE_MAX, SAMPLE_GAIN_PERFECT, SAMPLE_GAIN_FAST, SAMPLE_GAIN_NORMAL, SAMPLE_LURE, SAMPLE_REP, SAMPLE_LURE_PATIENCE,
  UPGRADES, UPGRADE_ORDER, MAX_ITEMS_UPG, TRAY_CAP_UPG, OIL_SAVE_UPG, OIL_BONUS_MS_UPG, REP_PER_STAR, starsOf,
  // ===== v10: 시뮬레이터 일차별 이벤트 · 신메뉴 · 단골 보너스 =====
  SIM_EVENTS, SIM_EVENT_CYCLE, simEventOfDay, NEW_MENU, REGULAR_STREAK, OIL_WARN,
  // ===== v11: 알바생 고용 · 자동 포장/서빙 =====
  STAFF, STAFF_QUOTES, staffInfo, staffWage, staffNext,
  // ===== v18: 장사 미션 · 달성 칭호 =====
  MISSIONS,
  // ===== v24: 시뮬 일일 목표 · 효자 메뉴 · VIP 단골 · 특제 토핑 =====
  SIM_GOAL_BONUS, SIM_GOAL_REP_BONUS, simDailyGoal, bestMenuOf, MENU_ORDER,
  VIP_SPAWN_CHANCE, VIP_REACT, VIP_REACT as VIP_LINE, SPECIAL, SPECIAL_ORDER, SPECIAL_RATE, SPECIAL_TIP,
  // ===== v25: 도마 직접 빚기 3단계 · ✨ 속 듬뿍 · 포장 =====
  BOARD_STEP_MS, EXTRA_FILL_PRICE, EXTRA_FILL_OVER, EXTRA_FILL_OVER_SHIFT, pressOverZoneOf, PACK_FX_MS,
  // v34: 도마 속재료 직접 떠서 넣기 · 손님 초기 등장 템포
  FILL_SCOOP_MS, FILL_POUR_K, CUST_INITIAL_SPAWN, CUST_SIM_DAY_TIGHTEN,
  // ===== v29: 후반 업그레이드 5종 · 6종 호떡 · 2호점 =====
  ALL_MENU, upgLv, upgNext, upgLevelInfo, upgAllMaxed, upgMaxLevel, MAX_ITEMS_BY_LV, TRAY_CAP_BY_LV,
  STOVE_PATIENCE_MUL, NEON_TIP_MUL, STAND_INTERVAL_MS, STAND_INCOME, DOUBLE_PRESS_RADIUS, AUTO_OIL_AT,
  GOLD_COAT_OVER_BONUS, GOLD_COAT_PERFECT_MUL, FRANCHISE_BANK, FRANCHISE_ID, FRANCHISE_TITLE, EXTRA_TITLES, unlockedNewMenus,
  // ===== v31: 🧂 시나몬 상시 병 도구 — 조리대 시나몬 병을 탭/드래그해 바로 뿌리기 =====
  CINNA_SHOWER_MS,
} from '../config.js';
import * as Extras from './extras.js';
import { S, ui, net, saveSim, saveTitles } from '../state.js';
import * as SFX from '../audio/sfx.js';
import { FX } from '../ui/fx.js';
import * as Haptic from '../ui/haptics.js';
import { createBot } from './bot.js';

const COUNT_MS = 1500;
const COUNT_STEP_MS = 500;
const DEF_GEOM = { ar: 1.15, rn: ITEM_R, centerRn: CENTER_ZONE };

// 철판 안쪽 영역의 정규화 좌표계: x∈[0,1](가로), y∈[0,1](세로). 충돌·열 구역은 가로세로 비(ar)를 보정한 "높이 단위"로 계산한다.
function geom() {
  const g = ui.plateGeom ? ui.plateGeom() : null;
  if (g && g.ar > 0.2 && g.rn > 0.02) return g;
  return DEF_GEOM;
}

export function makeItem(ing, x, y) {
  return {
    id: ++S.itemSeq, ing: ing || null, stage: 'reserved', cook: 0,
    x, y, vx: 0, vy: 0, dragging: false, dragFrom: null, dragDir: null, dragVX: 0, dragVY: 0, pushedAt: 0,
    perfF: false, perfB: false, readyChimed: false, warnNext: 0, flashT: 0, shakeT: 0, flipAnimT: 0,
    frozenUntil: 0, freezeHp: 0, smokeUntil: 0, smokeSeed: Math.random() * 10, placedAt: 0,
    pressing: false, pressT0: 0, pressQ: 0, pressDone: null, perfPress: false,
    pressOver: false, pressWarned: false, pressStuck: false, pressHoldMs: 0, stickT: 0, glossT: 0,
    burst: false, burstAt: 0, leakAt: 0, steam2At: 0,
    pressIdleAt: 0, pressAnimT: 0, steamAt: 0, ashAt: 0, burntAt: 0,
    round: 0, frontBase: 0, backBase: 0, perfRounds: new Array(FLIP_TOTAL).fill(false),
    crisp: false, flipLog: [], zone: 'center', heat: CENTER_HEAT,
    // v25: 도마에서 직접 빚은 흔적 — shaped(3단계 빚기) · extra(✨ 속 듬뿍: 단가 +400원 · 과압 구간 78%)
    extra: false, shaped: false, bubbleAt: 0, sizzleN: 0,
    // v31: 철판 위에서 상시 시나몬 병으로 미리 뿌려 둔 ✨ 시나몬 토핑
    cinna: false, cinnaAt: 0, cinnaVia: '',
    // v32: 🍯 꿀+ 즉시 토핑 도구로 뿌려 둔 꿀+ 토핑
    honeyPlus: false, honeyPlusAt: 0, honeyPlusVia: '',
  };
}

export function itemById(id) {
  for (const it of S.items) if (it.id === id) return it;
  return null;
}
// v25: 도마 위 직접 빚기 상태 — step 0(생반죽 동그란 공) → 1(반죽 펴짐) → 2(속 넣음) → 3(오므리기 완료)
function newBoardShape() { return { step: 0, ing: null, extra: false, honey: false, fromBtn: false, t0: 0, changeT: 0, extraAt: 0, lastFoldTapAt: 0, scoopT0: 0, scoopMs: 0, scoopIng: null, scoopKind: null, scoopVia: null, scoopDone: false }; }
function removeItem(it) {
  const k = S.items.indexOf(it);
  if (k >= 0) S.items.splice(k, 1);
}

export function newStats() {
  return { served: 0, perfect: 0, burnt: 0, discarded: 0, attacksOut: 0, attacksIn: 0, tips: 0,
           expired: 0, fastServes: 0, bestServe: 0, feverServes: 0, placed: 0, crafted: 0, pressed: 0,
           oilPours: 0, crisp: 0, dry: 0, dragged: 0, pressBurst: 0, stuck: 0, prefMatched: 0, regular: 0,
           fires: 0, firesOut: 0, pestsCaught: 0, pestsStolen: 0, gustsClosed: 0, gustsMissed: 0, greets: 0, samples: 0, coldServed: 0,
           staffServed: 0, staffGreets: 0, pressPerfect: 0, golden: 0, attacksBlocked: 0,
           // v24: 맛별 판매 개수/매출(효자 메뉴) · VIP · 특제 토핑
           byIng: { honey: { sold: 0, revenue: 0 }, seed: { sold: 0, revenue: 0 }, cheese: { sold: 0, revenue: 0 }, sweet: { sold: 0, revenue: 0 }, choco: { sold: 0, revenue: 0 }, icecream: { sold: 0, revenue: 0 } },
           vipServed: 0, vipSpawned: 0, specialMatched: 0, topped: 0,
           // v25: 도마 빚기 3단계 · ✨ 속 듬뿍 · 종이컵 포장
           boardShape: 0, extraFill: 0, extraServed: 0, packs: 0,
           // v29: 후반 업그레이드 — 어묵 매대 부수입 · 더블 누르개 · 자동 기름 · 매니저 도마 준비 · 2호점
           standIncome: 0, doublePress: 0, autoOil: 0, managerPrep: 0, franchise: 0,
           // v30/v31: 시나몬 — 뿌리기 횟수 · 완료(쟁반/철판) · 빈 탭 안내
           cinnaTaps: 0, cinnaTopped: 0, cinnaSkipped: 0, cinnaItemTopped: 0, cinnaMiss: 0,
           // v32: 🍯 꿀+ 즉시 토핑 — 뿌리기 횟수 · 완료(쟁반/철판) · 빈 탭 안내
           honeyTopped: 0, honeyItemTopped: 0, honeyMiss: 0 };
}

export function say(text, kind) {
  S.toastLog.push({ text, kind: kind || '', t: Math.round(performance.now()) });
  if (S.toastLog.length > 100) S.toastLog.splice(0, S.toastLog.length - 100);
  if (ui.toast) ui.toast(text, kind || '');
}

// ---------- 손님 ----------
const hasBatchim = (w) => { const n = w.charCodeAt(w.length - 1); return n >= 0xac00 && n <= 0xd7a3 && (n - 0xac00) % 28 !== 0; };
const TYPE_W = [['normal', 46], ['busy', 20], ['gourmet', 18], ['group', 16]];
function randCustType() {
  const ev = S.simEvent;
  const boost = (S.spot && S.spot.weights) || {};
  const W = ((ev && ev.typeW) ? ev.typeW : TYPE_W).map(([t, w]) => [t, w * (boost[t] || 1)]);
  const total = W.reduce((a, b) => a + b[1], 0);
  let r = Math.random() * total;
  for (const [t, w] of W) { r -= w; if (r < 0) return t; }
  return 'normal';
}
// v10: 신메뉴(고구마 호떡)가 해금되면 손님 주문에도 섞인다 (시뮬레이터 업그레이드) — v29: 초코 바나나·아이스크림까지 6종 확장
function menuWeights() {
  if (S.mode === 'sim' && S.upg) {
    const menus = unlockedNewMenus(S.upg);
    const has = (id) => menus.includes(id);
    if (has('choco') && has('icecream')) return [['honey', 20], ['seed', 19], ['cheese', 20], ['sweet', 15], ['choco', 13], ['icecream', 13]];
    if (has('choco')) return [['honey', 23], ['seed', 22], ['cheese', 22], ['sweet', 18], ['choco', 15]];
    if (has('icecream')) return [['honey', 23], ['seed', 22], ['cheese', 22], ['sweet', 18], ['icecream', 15]];
    if (has('sweet')) return [['honey', 27], ['seed', 25], ['cheese', 25], ['sweet', 23]];
  }
  return [['honey', 34], ['seed', 32], ['cheese', 34]];
}
function randIng() {
  const W = menuWeights();
  let r = Math.random() * 100;
  for (const [t, w] of W) { r -= w; if (r < 0) return t; }
  return 'honey';
}
// 5차(리얼리티): 일반·미식가 손님 중 일부는 '🔥 바삭하게 구워주세요' 취향 주문을 달고 나온다
function randPref(type) {
  let rate = PREF_RATE[type] || 0;
  if (rate > 0 && S.simEvent && S.simEvent.prefAdd) rate = Math.min(0.9, rate + S.simEvent.prefAdd);
  return (rate > 0 && Math.random() < rate) ? PREF_WELL : null;
}
// v10: 시뮬레이터 일차별 이벤트 — 손님 등장 간격 배율
// v36: 현실적인 재입장 템포 — 모드별 기본 간격(자유 연습·시뮬 1일차 4.5~9초 · 대결 2.5~5초)에
//      시뮬 일차 곡선(조금씩 바빠짐) · 이벤트(spawnMul) · 장사 자리(spawnMul) · 피버 배율을 곱한다.
//      이 값은 "손님이 떠난 뒤 다음 손님이 슬롯에 도착하기까지"의 간격(ms)이다.
function reentryMul() {
  let mul = 1;
  if (S.mode === 'sim' && S.sim) mul *= Math.max(0.58, 1 - CUST_REENTRY_SIM_DAY_TIGHTEN * ((S.sim.day || 1) - 1));
  const ev = S.simEvent; if (ev && ev.spawnMul) mul *= clamp(ev.spawnMul, 0.62, 1.15);
  if (S.spot && S.spot.spawnMul) mul *= clamp(S.spot.spawnMul, 0.62, 1.3);
  if (S.now < S.feverUntil) mul *= CUST_REENTRY_FEVER_MUL;
  return mul;
}
export function reentryPlan() {
  const k = (S.mode === 'ai' || S.mode === 'multi') ? S.mode : (S.mode === 'sim' ? 'sim' : 'solo');
  const r = CUST_REENTRY[k] || CUST_REENTRY.solo;
  const mul = reentryMul();
  const lo = Math.max(CUST_REENTRY_MIN_CLAMP, Math.round(r.min * mul));
  const hi = Math.max(lo, Math.round(r.max * mul));
  return { key: k, min: lo, max: hi, baseMin: r.min, baseMax: r.max, mul: +mul.toFixed(3), fever: S.now < S.feverUntil };
}
function spawnDelay() {
  const p = reentryPlan();
  const d = Math.round(rnd(p.min, p.max));
  S.custReentryLast = d;
  return d;
}
// v36: 재입장 예약 기록 — E2E·디버그에서 실제 간격을 실측한다
function noteReentry(reason, slot, delay, at) {
  S.custReentryLog = S.custReentryLog || [];
  S.custReentryLog.push({ reason, slot, delay: Math.round(delay), at: Math.round(at), t: Math.round(S.now), mode: S.mode, plan: reentryPlan() });
  if (S.custReentryLog.length > 80) S.custReentryLog.shift();
}
function noteArrive(rec) {
  S.custArriveLog = S.custArriveLog || [];
  S.custArriveLog.push(rec);
  if (S.custArriveLog.length > 80) S.custArriveLog.shift();
}
// 이름 있는 손님(단골 · 달리아) — 단골은 좋아하는 맛을 주문하고, 친해지면 2개짜리 특별 주문을 한다
export function makeNamedCustomer(who, now) {
  const def = Extras.whoDef(who);
  if (!def) return null;
  const c = makeCustomer(def.type, def.ing || randIng(), now);
  c.who = who;
  c.line = def.lines[who === 'dalia' ? Math.floor(Math.random() * def.lines.length) : Extras.friendLevel(who)];
  if (who === 'dalia') { c.pref = null; c.patience = Math.round(c.patience * 1.2); c.until = now + c.patience; }
  else if (Extras.friendLevel(who) >= 2 && Math.random() < (typeof S.orderRate === 'number' ? S.orderRate : Extras.ORDER_RATE)) {
    c.order = true; c.need = c.qty = 2; c.extra = c.extra || pick(SPECIAL_ORDER);
    c.patience = Math.round(c.patience * 1.3); c.until = now + c.patience;
  }
  return c;
}
export function makeCustomer(type, ing, now, pref, special) {
  const cu = CUST[type] || CUST.normal;
  const qty = cu.qty || 1;
  const extra = special === undefined ? randSpecial(type) : (special && SPECIAL[special] ? special : null);
  // v29: 🔥 손님 난로 업그레이드 — 손님 대기시간 +20% · 장사 자리(학교 앞은 급함)
  const patience = Math.round(cu.patience * (S.patienceMul || 1) * (S.spot ? S.spot.patienceMul : 1));
  return {
    id: ++S.custSeq, type, ing: ing || randIng(), need: qty, qty,
    pref: pref === undefined ? randPref(type) : (pref || null),
    extra,   // v24: 특제 토핑 요청 ('cinnamon' | 'extraHoney' | null)
    patience, bornAt: now, until: now + patience, shakeT: 0,
  };
}
// v24: 일부 손님에게 붙는 특제 토핑 요청 (시나몬 톡톡 · 꿀 한 스푼 더) — 기본 취향(pref)과 별개
function randSpecial(type) {
  const rate = SPECIAL_RATE[type] || 0;
  if (rate > 0 && Math.random() < rate) return pick(SPECIAL_ORDER);
  return null;
}
function spawnCustomer(slot, now, type, ing) {
  let t = type;
  // v24: 피버 타임 중 새로 나오는 손님은 일정 확률로 '👑 VIP 단골'(주문 1개 · 팁 2배 · 평판 보너스)
  if (!t && now < S.feverUntil) {
    const chance = (typeof S.vipChance === 'number') ? S.vipChance : VIP_SPAWN_CHANCE;
    if (Math.random() < chance) t = 'vip';
  }
  S.spawned = (S.spawned || 0) + 1;
  let c = null;
  if (!t && !ing && !(S.tut && S.tut.active)) {   // 따라하기 중에는 이름 손님 없음
    const who = Extras.rollWho({ mode: S.mode, spawned: S.spawned, daliaCame: S.daliaCame, rate: S.whoRate,
      present: S.customers.filter(Boolean).map((x) => x.who).filter(Boolean) });
    if (who) c = makeNamedCustomer(who, now);
  }
  if (c) {
    if (c.who === 'dalia') { S.daliaCame = true; say('🐻 달리아TV의 달리아가 놀러 왔어요! 서빙하면 큰 팁!', 'gold'); if (ui.onVip) ui.onVip(slot); }
    else say(`${Extras.custEmoji(c)} ${Extras.custLabel(c)}${c.order ? ' 특별 주문!' : ''} "${c.line}"`, c.order ? 'gold' : 'info');
  }
  c = c || makeCustomer(t || randCustType(), ing || randIng(), now);
  if (c.type === 'vip') {
    S.stats.vipSpawned = (S.stats.vipSpawned || 0) + 1;
    S.vipLog = S.vipLog || [];
    S.vipLog.push({ type: 'spawn', slot, ing: c.ing, extra: c.extra || null, t: Math.round(now) });
    if (S.vipLog.length > 40) S.vipLog.shift();
    say('👑 VIP 단골 손님 등장! 주문 1개 · 팁 2배 · 서빙하면 평판 보너스!', 'gold');
    if (ui.onVip) ui.onVip(slot);
  }
  S.customers[slot] = c;
  S.custPending[slot] = 0;   // v36: 빈 슬롯 방문 예약이 있었다면 입장과 함께 소거
  return c;
}

// ---------- 6차: 순수익 장부 ----------
export function netProfit() {
  const l = S.ledger || { gross: 0, tips: 0, ingCost: 0, oilCost: 0, waste: 0, wage: 0 };
  return Math.round(l.gross + l.tips - l.ingCost - l.oilCost - l.waste - (l.wage || 0));
}
export function syncNet() { S.net = netProfit(); return S.net; }
function syncScore() {
  const sc = (S.mode === 'ai' || S.mode === 'multi') ? syncNet() : S.money;
  if (net.publishScore) net.publishScore(sc);
  return sc;
}
export function currentScore() { return (S.mode === 'ai' || S.mode === 'multi') ? netProfit() : S.money; }
// 6차: 업그레이드 적용 (혼자 장사 시뮬에서 구매한 업그레이드)
function applyUpgrades() {
  const u = S.upg || {};
  const pl = upgLv(u, 'plate'), tr = upgLv(u, 'tray'), pr = upgLv(u, 'press');
  S.maxItems = MAX_ITEMS_BY_LV[Math.max(0, Math.min(3, pl))] || MAX_ITEMS;
  S.trayCap = TRAY_CAP_BY_LV[Math.max(0, Math.min(3, tr))] || TRAY_CAP;
  S.oilSave = u.oil ? OIL_SAVE_UPG : 1;
  S.oilBonusMs = u.oil ? OIL_BONUS_MS_UPG : OIL_BONUS_MS;
  // v29: 후반 업그레이드 — 난로(대기시간) · 황금 네온(팁) · 골드 코팅 누르개(압착 보너스)
  S.patienceMul = u.stove ? STOVE_PATIENCE_MUL : 1;
  S.tipMul = u.neon ? NEON_TIP_MUL : 1;
  S.goldCoat = pr;
  S.plateLv = pl; S.trayLv = tr;
}

// ---------- 게임 초기화 ----------
export function resetGame(mode, opts) {
  opts = opts || {};
  const now = performance.now();
  S.mode = mode;
  S.diff = opts.diff || S.diff || 'easy';
  S.phase = 'idle';
  S.running = false;
  S.endless = false;
  S.now = now; S.t0 = now; S.elapsed = 0;
  S.money = 0; S.target = TARGET;
  // v28: 멀티 대결 모드(duel/race/coop/survival) · 방장이 고른 게임 시간(durSec) 반영
  const mRuleRaw = mode === 'multi' ? ((opts && opts.rule) || S.room.rule || 'duel') : '';
  S.multiRule = mode === 'multi' ? (MULTI_RULES[mRuleRaw] ? mRuleRaw : 'duel') : '';
  const roomDur = Math.max(1, Math.round(Number((opts && opts.durSec) || S.room.durSec || 120)));
  const durMs = roomDur * 1000;
  const roomCount = Math.max(2, (S.room.players && S.room.players.length) || 2);
  if (mode === 'multi' && S.multiRule === 'race') { S.netTarget = RACE_TARGET; S.timeLimit = 0; }
  else if (mode === 'multi' && S.multiRule === 'coop') { S.netTarget = roomCount * COOP_TARGET_PER; S.timeLimit = durMs; }
  else if (mode === 'multi') { S.netTarget = NET_TARGET; S.timeLimit = durMs; }
  else { S.netTarget = mode === 'ai' ? NET_TARGET : 0; S.timeLimit = mode === 'sim' ? SIM_DAY_MS : (mode === 'ai' ? DUEL_TIME_MS : 0); }
  S.coopTarget = mode === 'multi' && S.multiRule === 'coop' ? S.netTarget : 0;
  S.teamNet = 0; S.coopWon = false;
  S.hearts = mode === 'multi' && S.multiRule === 'survival' ? SURVIVAL_HEARTS : 0;
  S.heartsMax = S.hearts; S.heartLog = []; S.dead = false;
  S.attackCooldownUntil = 0; S.attackShieldUntil = 0;
  const UPG0 = () => ({ plate: false, press: false, oil: false, tray: false, sweet: false, choco: false, icecream: false, stove: false, neon: false, stand: false, double: false, autooil: false });
  S.upg = mode === 'sim' ? Object.assign(UPG0(), S.sim.upg) : UPG0();
  applyUpgrades();
  S.spot = mode === 'sim' ? Extras.spot() : null;
  S.spawned = 0; S.daliaCame = false; S.dailyDone = [];
  S.simEvent = mode === 'sim' ? simEventOfDay(S.sim.day || 1) : null;
  S.trayTapLog = []; S.perfectStreak = 0; S.regularLog = [];
  S.ledger = { gross: 0, tips: 0, ingCost: 0, oilCost: 0, waste: 0, wage: 0 };
  // v11: 알바생 — 시뮬레이터에서 고용한 레벨(0~2)이 이번 영업일에 적용된다(대결 모드에는 없음)
  const staffLv = mode === 'sim' ? Math.max(0, Math.min(STAFF.maxLevel, Math.round(Number(S.sim.staff) || 0))) : 0;
  S.staff = { level: staffLv, nextAt: 0, served: 0, greeted: 0, lastAt: 0, busyUntil: 0, lastType: '', lastQuote: '', lastCi: -1, lastIng: null };
  S.staffLog = [];
  S.net = 0; S.rep = 0;
  S.simDay = mode === 'sim' ? { day: S.sim.day || 1, endsAt: 0 } : null;
  S.simGoal = mode === 'sim' ? simDailyGoal(S.sim.day || 1) : 0;   // v24: 일차별 목표 순수익
  S.topping = null; S.toppingLog = []; S.vipLog = []; S.tubDragLog = [];
  // v31: 🧂 시나몬 상시 병 도구 모션 초기화
  S.cinna = { active: false, via: '', targetKind: '', targetSlot: -1, cupFid: 0, itemId: 0, ing: '', startedAt: 0, doneAt: 0, doneSfx: false, result: '', fxDone: false };
  S.cinnaLog = [];
  // v32: 🍯 꿀+ 즉시 토핑 도구 모션 초기화
  S.honey = { active: false, via: '', targetKind: '', targetSlot: -1, cupFid: 0, itemId: 0, ing: '', startedAt: 0, doneAt: 0, doneSfx: false, result: '' };
  S.honeyLog = [];
  S.fire = null; S.fireLog = []; S.fireCooldownUntil = 0; S.oilLowMs = 0; S.fireWarnAt = 0; S.fireSmokeAt = 0; S.fireSprayAt = 0;
  S.ext = { down: false, x: 0, y: 0, sprayMs: 0, auto: false };
  S.pest = null; S.pestLog = []; S.pestNextAt = Infinity;
  S.gust = null; S.gustLog = []; S.gustNextAt = 0;
  S.greetLog = []; S.lastGreet = null;
  S.sample = 0; S.sampleLog = []; S.sampleHit = 0;
  S.items = []; S.itemSeq = 0; S.reserved = []; S.dragLog = [];
  S.tray = []; S.traySeq = 0;
  S.fill = 'honey';
  S.bench = { dough: true, refillAt: 0, task: null, queue: [], want: null, nextTaskId: 0, shape: newBoardShape() };
  S.craftLog = []; S.pressLog = []; S.serveFxLog = []; S.heldKeys = {};
  // v29: 후반 업그레이드 상태 초기화
  S.standNextAt = 0; S.standLog = []; S.doubleLog = []; S.autoOilLog = []; S.managerLog = [];
  S.doublePress = null; S.franchiseNew = false;
  S.boardLog = []; S.packLog = []; S.pressSizzle = 0; S.extraFillLog = [];  S.oil = OIL_START; S.oilMax = OIL_MAX; S.oilBonusUntil = 0; S.oilLastPourAt = -99999; S.oilWarned = false;
  S.oilWave = { t0: -99999, x: 0, y: 0 }; S.oilLog = []; S.flipLog = []; S.burnLog = [];
  S.pressOil = PRESS_OIL_MAX; S.pressOilAt = 0; S.reactLog = [];
  S.combo = 0; S.maxCombo = 0; S.nextFeverAt = FEVER_COMBO_EVERY;
  S.feverUntil = 0; S.feverCount = 0; S.feverWasOn = false;
  S.tension = 0; S.effects = { fireUntil: 0 };
  S.stats = newStats();
  // v18: 미션·칭호(칭호 S.titles 는 누적 유지) · 햅틱 · 황금 호떡 기록
  S.missionLog = []; S.missionAwarded = {}; S.hapticLog = []; S.goldenLog = [];
  S.attackLog = [];
  S.lastAttackAt = 0;
  S.countdown = null;
  S.result = null; S.bestNew = false;
  S.endlessBest = 0;
  S.customers = [null, null, null];
  S.custNextAt = [Infinity, Infinity, Infinity];   // v34: beginPlay 에서 첫·둘째·셋째 손님을 차례로 입장시킨다
  S.custInitial = null;
  // v36: 행인 관심→방문 파이프라인 · 재입장 기록 초기화
  S.custPending = [0, 0, 0]; S.custArriveLog = []; S.custReentryLog = []; S.custReentryLast = 0;
  S.custLeave = [null, null, null];
  S.scoopLog = []; S.lockLog = [];
  S.opp = mode === 'ai' ? createBot(AI[S.diff]) : null;
  FX.clear();
  if (ui.resetOverFx) ui.resetOverFx();
  if (mode === 'multi') {
    S.others = (S.room.players || []).filter((p) => p.id !== S.myId).map((p) => ({ id: p.id, n: p.n, m: p.m || 0 }));
    if (!S.others.length) S.others = [{ id: 'rival', n: '친구', m: 0 }];
  } else {
    S.others = [];
  }
  return now;
}

// 카운트다운 뒤 실제 시작 (게임 화면은 resetGame 직후부터 보인다)
export function startCountdown() {
  const now = performance.now();
  S.phase = 'count';
  S.countdown = { until: now + COUNT_MS, step: 0 };
  SFX.startSizzle();
  if (ui.showCount) ui.showCount(3);
  SFX.sfxCount(3);
}
export function beginPlay() {
  const now = performance.now();
  S.countdown = null;
  S.phase = 'play';
  S.running = true;
  S.t0 = now; S.now = now; S.elapsed = 0;
  // v34: 손님 초기 등장 템포 — 시작하자마자 3명이 한꺼번에 오지 않고 차례로 들어온다
  applyInitialSpawnTempo(now);
  // 6차: 영업 타이머·방해요소 예약
  if (S.mode === 'sim' && S.simDay) S.simDay.endsAt = now + SIM_DAY_MS;
  S.pestNextAt = PEST_ENABLED ? now + rnd(PEST_MIN_MS, PEST_MAX_MS) : Infinity;
  S.gustNextAt = now + rnd(GUST_MIN_MS, GUST_MAX_MS);
  S.oilLowMs = 0; S.fireCooldownUntil = 0;
  if (S.staff && S.staff.level > 0) S.staff.nextAt = now + 500;   // v11: 알바 첫 서빙까지 잠깐 여유
  if (S.customers.length < CUST_SLOTS) {
    while (S.customers.length < CUST_SLOTS) S.customers.push(null);
  }
  if (S.opp && S.opp.onStart) S.opp.onStart(now);
  if (ui.showCount) ui.showCount(0);
  if (ui.onPlayStart) ui.onPlayStart();
  const msg = S.mode === 'multi' ? (S.multiRule === 'coop' ? '🤝 협동전 시작! 견제 없이 다 함께 팀 목표 순수익을 달성하세요!'
    : S.multiRule === 'race' ? '🏁 레이스 시작! 목표 순수익 ' + fmtWon(S.netTarget) + '원을 먼저 달성하면 우승!'
    : S.multiRule === 'survival' ? '❤️ 서바이벌 시작! 하트 ' + SURVIVAL_HEARTS + '개를 지켜 마지막 생존자가 되어라!'
    : '영업 시작! 순수익으로 맞은편 트럭을 이겨라!')
    : S.mode === 'ai' ? '영업 시작! 순수익으로 맞은편 AI 사장님을 이겨라!'
    : S.mode === 'sim' ? `장사 시뮬 ${S.sim.day}일차 영업 시작! ${SIM_DAY_MS / 1000}초 동안 순수익을 최대로!`
    : '영업 시작! 도마 생반죽을 철판으로 끌어다 놓거나 빈 철판을 두 번 톡톡! 옆으로 밀어 보온하며 구워라!';
  say(msg, 'info');
}

export function skipCountdown() {
  if (S.phase === 'count') beginPlay();
}

// ---------- v34: 손님 초기 등장 템포 (시작 직후 3명 동시 등장 방지) ----------
//  · 첫 손님: 시작 1.2초 뒤(대결 모드 0.9초) · 둘째: 첫 손님 뒤 9~12초 · 셋째: 둘째 뒤 10~14초
//  · 대결(AI·멀티)은 2~7분 승부라 더 촘촘하게, 시뮬은 일차가 오를수록·이벤트(러시/피크)일수록 좀더 좁아진다
export function initialSpawnDelays(now) {
  const k = (S.mode === 'ai' || S.mode === 'multi') ? S.mode : (S.mode === 'sim' ? 'sim' : 'solo');
  const base = CUST_INITIAL_SPAWN[k] || CUST_INITIAL_SPAWN.solo;
  let mul = 1;
  if (S.mode === 'sim' && S.sim) {
    const day = S.sim.day || 1;
    mul *= Math.max(0.58, 1 - CUST_SIM_DAY_TIGHTEN * (day - 1));
  }
  const ev = S.simEvent; if (ev && ev.spawnMul) mul *= Math.max(0.68, ev.spawnMul);
  const spotMul = S.spot ? S.spot.spawnMul : 1;
  if (spotMul) mul *= clamp(spotMul, 0.75, 1.15);
  const first = Math.round(base.first * (S.mode === 'sim' ? Math.max(0.75, Math.min(1, mul)) : 1));
  const t1 = now + first;
  const t2 = t1 + Math.round(rnd(base.gap2[0], base.gap2[1]) * mul);
  const t3 = t2 + Math.round(rnd(base.gap3[0], base.gap3[1]) * mul);
  return { t: [t1, t2, t3], delays: [t1 - now, t2 - t1, t3 - t2], mode: k, mul: +mul.toFixed(3) };
}
function applyInitialSpawnTempo(now) {
  const p = initialSpawnDelays(now);
  S.custNextAt = p.t.slice(0, CUST_SLOTS);
  S.custInitial = { t0: now, at: p.t.slice(0, CUST_SLOTS), delays: p.delays, mode: p.mode, mul: p.mul, day: (S.mode === 'sim' && S.sim) ? (S.sim.day || 1) : 1 };
}

// ---------- 업데이트 ----------
export function update(dt, now) {
  S.now = now;
  if (S.phase === 'count' && S.countdown) {
    const remain = S.countdown.until - now;
    const n = Math.max(1, Math.ceil(remain / COUNT_STEP_MS));
    if (n !== S.countdown.step) {
      S.countdown.step = n;
      if (ui.showCount) ui.showCount(n);
      if (n !== 3) SFX.sfxCount(n);
    }
    if (remain <= 0) beginPlay();
    SFX.pumpSizzle(dt);
    return;
  }
  if (S.phase !== 'play') { if (S.cinna && S.cinna.active) cancelCinna('phase'); if (S.honey && S.honey.active) cancelHoney('phase'); SFX.pumpSizzle(dt); return; }
  updateCinnaMotion(now);
  updateHoneyMotion(now);

  S.elapsed = Math.max(0, now - S.t0);
  updatePhysics(dt);
  updateItems(dt, now);
  updateBench(now);
  updateCustomers(now);
  updateStaff(now);       // v11: 알바생 자동 포장·서빙(시뮬레이터 · 고용 시)
  updateAutoOil(now);     // v29: 🤖 자동 기름 공급기 — 기름 25% 이하 자동 보충
  updateStand(now);       // v29: 🍢 어묵·음료 매대 — 주기적 자동 부수입
  updateFever(now);
  updateHazards(dt, now);
  syncNet();
  if (S.opp) {
    const evs = S.opp.tick(dt, now);
    for (const ev of evs) handleBotEvent(ev, now);
  }
  checkTimers(now);
  checkMissions();        // v18: 장사 미션 달성 시 칭호 수여 + 토스트
  // 지글지글 앰비언트 레벨
  let cooking = 0;
  for (const it of S.items) if ((it.stage === 'front' || it.stage === 'back' || it.stage === 'press') && it.frozenUntil <= now) cooking++;
  S.cookingCount = cooking;
  SFX.setSizzle(cooking ? clamp(0.38 + cooking * 0.115, 0, 1) : 0.12);
  SFX.pumpSizzle(dt);
}

// ---------- 4차: 자유 철판 위치 · 충돌 · 열 구역 ----------
function clampPos(x, y) {
  const g = geom();
  const m = g.rn * 1.04;
  return { x: clamp(x, m / g.ar, 1 - m / g.ar), y: clamp(y, m, 1 - m) };
}
function hitsAny(x, y, ignoreId) {
  const g = geom();
  const px = x * g.ar, py = y, minD = g.rn * 2.0 * 0.95;
  for (const it of S.items) {
    if (it.id === ignoreId) continue;
    if (Math.hypot(px - it.x * g.ar, py - it.y) < minD) return true;
  }
  return false;
}
// 원하는 위치에 최대한 붙여 겹치지 않는 자리를 찾는다(가까운 링부터 자동 보정).
function findSpotNear(nx, ny) {
  const g = geom();
  const p = clampPos(nx, ny);
  if (!hitsAny(p.x, p.y)) return p;
  for (let ring = 1; ring <= 10; ring++) {
    const rad = g.rn * 0.58 * ring;
    const n = 6 + ring * 2;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + ring * 0.43;
      const q = clampPos(p.x + Math.cos(a) * rad / g.ar, p.y + Math.sin(a) * rad);
      if (!hitsAny(q.x, q.y)) return q;
    }
  }
  return null;
}
// 재료통 탭 → 가운데 화구부터 빈 자리를 찾아 올린다(빈 가운데에 새 반죽).
// 가운데 강불 존 안: 정중앙 → 좌우 옆자리(총 3자리). 그 다음은 가장자리 약불 링으로.
function autoSpot() {
  const g = geom();
  if (!hitsAny(0.5, 0.5)) return clampPos(0.5, 0.5);
  const near = g.rn * 2.05;
  for (const sgn of [-1, 1]) {
    const q = clampPos(0.5 + sgn * near / g.ar, 0.5);
    if (!hitsAny(q.x, q.y)) return q;
  }
  const step = g.rn * 2.86;
  for (let ring = 1; ring <= 4; ring++) {
    const rad = step * ring;
    const n = 6 * ring;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + (ring % 2 ? 0.26 : 0);
      const q = clampPos(0.5 + Math.cos(a) * rad / g.ar, 0.5 + Math.sin(a) * rad);
      if (!hitsAny(q.x, q.y)) return q;
    }
  }
  return findSpotNear(0.5, 0.5);
}

// 열 구역: 가운데 화구(강불 1.0×) / 가장자리(약불 0.28×) / 가장자리에 밀어둔 다 익은 호떡(보온 0.12×)
export function heatOf(it) {
  const g = geom();
  const d = Math.hypot((it.x - 0.5) * g.ar, it.y - 0.5);
  const inCenter = d <= g.centerRn + g.rn * 0.12;
  if (inCenter) return { zone: 'center', mul: CENTER_HEAT };
  const ready = it.round >= FLIP_TOTAL && it.cook >= GOLD_START;
  return { zone: 'edge', mul: ready ? EDGE_READY_HEAT : EDGE_HEAT };
}

// 반죽끼리 닿으면 살짝 밀려나는 원형 충돌 물리 (드래그 중인 반죽이 다른 반죽을 밀어낸다)
function updatePhysics(dt) {
  const g = geom();
  for (const it of S.items) {
    if (it.dragging) { it.vx = 0; it.vy = 0; continue; }
    if (it.vx || it.vy) {
      it.x += it.vx * dt / 1000; it.y += it.vy * dt / 1000;
      const damp = Math.exp(-dt / 140);
      it.vx *= damp; it.vy *= damp;
      if (Math.abs(it.vx) < 0.004 && Math.abs(it.vy) < 0.004) { it.vx = 0; it.vy = 0; }
    }
  }
  const minD = g.rn * 2.0 * 0.96;
  const m = g.rn * 1.04;
  for (let iter = 0; iter < 4; iter++) {
    for (let i = 0; i < S.items.length; i++) for (let j = i + 1; j < S.items.length; j++) {
      const a = S.items[i], b = S.items[j];
      let dx = (b.x - a.x) * g.ar, dy = b.y - a.y;
      let d = Math.hypot(dx, dy);
      if (d >= minD) continue;
      if (d < 0.0001) { dx = 0.01; dy = 0; d = 0.01; }
      const ov = minD - d, ux = dx / d, uy = dy / d;
      const aFix = a.dragging ? 0 : (b.dragging ? 1 : 0.5);
      const bFix = b.dragging ? 0 : (a.dragging ? 1 : 0.5);
      if (aFix) { a.x -= (ux * ov * aFix) / g.ar; a.y -= uy * ov * aFix; a.vx -= ux * ov * aFix * 8 / g.ar; a.vy -= uy * ov * aFix * 8; }
      if (bFix) { b.x += (ux * ov * bFix) / g.ar; b.y += uy * ov * bFix; b.vx += ux * ov * bFix * 8 / g.ar; b.vy += uy * ov * bFix * 8; }
      a.pushedAt = S.now; b.pushedAt = S.now;
    }
    for (const it of S.items) {
      if (it.x < m / g.ar) { it.x = m / g.ar; it.vx = Math.max(0, it.vx); }
      if (it.x > 1 - m / g.ar) { it.x = 1 - m / g.ar; it.vx = Math.min(0, it.vx); }
      if (it.y < m) { it.y = m; it.vy = Math.max(0, it.vy); }
      if (it.y > 1 - m) { it.y = 1 - m; it.vy = Math.min(0, it.vy); }
    }
  }
}

// ---------- 4차: 반죽 밀기(드래그) ----------
export function dragStart(id) {
  const it = itemById(id);
  if (!it || S.phase !== 'play' || it.stage === 'reserved') return false;
  if (it.pressing) cancelPress(id);
  it.dragging = true; it.dragFrom = { x: it.x, y: it.y }; it.dragT0 = S.now;
  it.vx = 0; it.vy = 0; it.dragVX = 0; it.dragVY = 0;
  if (it.stage === 'press') it.pressIdleAt = S.now;
  S.stats.dragged++;
  return true;
}
export function dragMove(id, x, y) {
  const it = itemById(id);
  if (!it || !it.dragging) return false;
  const g = geom();
  const p = clampPos(x, y);
  const px = it.x * g.ar, py = it.y;
  it.dragVX = (p.x - it.x) * g.ar; it.dragVY = p.y - it.y;
  if (Math.abs(it.dragVX) + Math.abs(it.dragVY) > 0.004) it.dragDir = Math.atan2(it.dragVY, it.dragVX);
  it.x = p.x; it.y = p.y;
  return true;
}
export function dragEnd(id, opts) {
  const it = itemById(id);
  if (!it || !it.dragging) return false;
  it.dragging = false;
  // 6차: 탄 호떡을 철판 옆 쓰레기통으로 끌어다 놓으면 폐기
  if (opts && opts.trash && it.stage === 'burnt') { discardItem(it, 'trash'); return true; }
  const g = geom();
  const from = it.dragFrom || { x: it.x, y: it.y };
  const dx = (it.x - from.x) * g.ar, dy = it.y - from.y, dist = Math.hypot(dx, dy);
  if (dist > 0.015) {
    S.dragLog.push({ type: 'end', item: id, from: { x: +from.x.toFixed(3), y: +from.y.toFixed(3) }, to: { x: +it.x.toFixed(3), y: +it.y.toFixed(3) },
      dist: +dist.toFixed(3), angle: it.dragDir == null ? null : Math.round(it.dragDir * 100) / 100, t: Math.round(S.now) });
    if (S.dragLog.length > 200) S.dragLog.shift();
    const h = heatOf(it);
    if (dist > 0.06 && S.now - (it.movedToastAt || -99999) > 2500) {
      it.movedToastAt = S.now;
      if (h.zone === 'edge' && it.round >= FLIP_TOTAL && it.cook >= GOLD_START) say('♨ 가장자리 보온 구역에 밀어뒀어요 — 거의 타지 않아요!', 'info');
    }
  }
  it.dragFrom = null;
  if (it.stage === 'press') it.pressIdleAt = S.now;
  return true;
}

function updateItems(dt, now) {
  const fever = now < S.feverUntil;
  const fire = now < S.effects.fireUntil;
  const oilLow = S.oil < OIL_LOW;
  let drain = 0;
  for (const it of S.items.slice()) {
    // 2차: 탄 호떡 — 새까만 연기·재가 계속 올라온다
    if (it.stage === 'burnt') {
      if (now >= it.ashAt) {
        it.ashAt = now + 130;
        if (ui.itemXY) {
          const p = ui.itemXY(it.id);
          if (p) { FX.spawnSmoke(p.x, p.y, 2, true); FX.spawnAsh(p.x, p.y, 2); FX.spawnEmber(p.x, p.y, 1); }
        }
      }
      // 6차: 탄 호떡을 오래 두면 철판에 불이 붙는다
      if (!S.fire && now >= S.fireCooldownUntil && it.burntAt && now - it.burntAt >= FIRE_BURNT_MS) {
        startFire(it.x, it.y, now, 'burnt', it);
      }
      continue;
    }
    if (it.stage === 'reserved') continue;
    if (it.frozenUntil > now) continue;

    // 2차: 뒤집힌 호떡 — 누르개로 직접 꾹 누르는 단계 (누르는 동안에만 펴지고 굽기 시작)
    // 5차(리얼리티): 자동 완료 폐지 — 780ms 넘게 계속 누르면 과압 경고(떨림·색 변화), 900ms에 '속 터짐'
    if (it.stage === 'press') {
      if (it.pressing) {
        const el = now - it.pressT0;
        it.pressQ = clamp(el / PRESS_FULL_MS, 0, 1);      // v7: 실시간 누름 압력 게이지 0~100% (최대 1.2초)
        it.pressHoldMs = el;
        const overZone = pressOverZoneOf(it);             // v25: ✨ 속 듬뿍(extra)은 과압 구간이 78%부터
        it.pressOver = it.pressQ > overZone;              // 85% 초과(속 듬뿍은 78% 초과) → 빨강 과압 위험 구간
        if (it.pressOver && !it.pressWarned) {
          it.pressWarned = true;
          SFX.sfxPressWarn(it.id);
          say(it.extra ? `⚠️ 과압 위험! ✨ 속 듬뿍 호떡은 ${Math.round(overZone * 100)}%부터 과압이에요 — 지금 떼세요! 100%까지 가면 속이 터져요!` : '⚠️ 과압 위험! 지금 떼면 살짝 퍼져요 — 100%까지 가면 속이 터져요!', 'warn');
        }
        if (now >= it.steamAt) {
          it.steamAt = now + 85;
          if (ui.itemXY) { const p = ui.itemXY(it.id); if (p) FX.spawnSteam(p.x, p.y, 1); }
        }
        // v25: 누르는 동안 호떡 가장자리에서 부글부글 기름 거품/지글 파티클 — 철판에 기름이 넉넉하면 더 활발(지글지글)
        const oilRich = S.oil >= OIL_WARN || now < S.oilBonusUntil;
        if (!it.bubbleAt) it.bubbleAt = now;
        if (now >= it.bubbleAt) {
          it.bubbleAt = now + (oilRich ? 62 : 132);
          it.sizzleN = (it.sizzleN || 0) + 1;
          S.pressSizzle = (S.pressSizzle || 0) + 1;
          if (ui.itemXY) {
            const p = ui.itemXY(it.id);
            if (p) {
              const rad = (ui.itemRPx ? ui.itemRPx() : 14) * (1.06 + 0.30 * it.pressQ);
              const a = (it.sizzleN * 2.39996) % (Math.PI * 2);
              FX.spawnBubble(p.x + Math.cos(a) * rad, p.y + Math.sin(a) * rad * 0.62, oilRich ? 2 : 1);
            }
          }
        }
        // v10: 누를 때 철판에 튀는 미세 기름방울 스파크 (v25: 기름 넉넉하면 더 자주·많이)
        if (now >= (it.oilSparkAt || 0)) {
          it.oilSparkAt = now + (oilRich ? 80 : 150);
          if (ui.itemXY) { const p = ui.itemXY(it.id); if (p) { FX.spawnOilDrop(p.x + rnd(-14, 14), p.y + 4, oilRich ? 2 : 1); S.oilSparkCount = (S.oilSparkCount || 0) + 1; } }
        }
        if (el >= PRESS_OVER_MS) finishPress(it, now, false);   // 100% → 과압 '속 터짐'
      } else if (!it.dragging && it.pressIdleAt && now - it.pressIdleAt >= PRESS_IDLE_MS) {
        it.pressIdleAt = 0;
        burnItem(it, now);
      }
      continue;
    }

    if (it.stage !== 'front' && it.stage !== 'back') continue;
    // 5차(리얼리티): 과압으로 터진 호떡 — 옆구리로 새어 나온 속재료가 지글지글 눌어붙는다 (잠시)
    if (it.burst && now - it.burstAt < 2600 && now >= (it.leakAt || 0)) {
      it.leakAt = now + 170;
      if (ui.itemXY) {
        const p = ui.itemXY(it.id);
        if (p) {
          const fill = (ING[it.ing] || ING.honey).fill;
          FX.spawnBurst(p.x + (Math.random() - 0.5) * 16, p.y + (Math.random() - 0.5) * 10, 1, fill);
          FX.spawnSteam(p.x, p.y - 4, 1);
          if (Math.random() < 0.5) FX.spawnSparks(p.x + (Math.random() - 0.5) * 14, p.y, 1, '#ffcf5c');
        }
      }
    }
    // 5차(리얼리티): 겨울 포장마차 — 철판 위 모락모락 하얀 김 입자 강화 (굽는 동안 계속)
    if (it.cook > 5 && now >= (it.steam2At || 0)) {
      it.steam2At = now + 125 + (it.id % 5) * 18;
      if (ui.itemXY) {
        const p = ui.itemXY(it.id);
        if (p) FX.spawnSteam(p.x + (Math.random() - 0.5) * 14, p.y - 6, 2);
      }
    }
    // 3차+4차: 라운드별 굽기 + 황금 구간 감속 + 열 구역(가운데 강불/가장자리 약불·보온)
    const heat = heatOf(it);
    it.zone = heat.zone; it.heat = heat.mul;
    let rate = 100 / (ROUND_COOK_MS[it.round] || 4000); // % / ms
    rate *= cookRateMul(it.cook);
    rate *= heat.mul;
    if (fire) rate *= FIRE_SPEED;
    if (fever) rate *= FEVER_SPEED;
    if (oilLow) rate *= OIL_LOW_SPEED;   // 기름 부족 → 빨리 탐
    // 6차: 철판 화재 — 불길 반경 안의 호떡은 빨리 탄다
    it.fireHeat = false;
    if (S.fire && S.fire.active) {
      const gg = geom();
      const df = Math.hypot((it.x - S.fire.x) * gg.ar, it.y - S.fire.y);
      if (df <= FIRE_RADIUS + gg.rn * 0.5) { rate *= FIRE_SPREAD_HEAT; it.fireHeat = true; }
    }
    it.cook = Math.min(fever ? FEVER_CAP : 100, it.cook + rate * dt);
    drain += (dt / 1000) * OIL_DRAIN_PER_HOLE * (S.oilSave || 1);
    if (!it.readyChimed && it.cook >= GOLD_START) {
      it.readyChimed = true; it.flashT = now;
      if (it.round >= FLIP_TOTAL) SFX.sfxDoneReady(it.id);   // 마지막 면 → 건지기 '칭~'
      else SFX.sfxFlipReady(it.id);                          // 뒤집기 '띡띡!'
      if (ui.pulseHole) ui.pulseHole(it.id);
    }
    if (!fever && it.cook >= WARN_START && it.cook < BURN_AT && now >= it.warnNext) {
      SFX.sfxWarn(it.id);
      it.warnNext = now + 220;
    }
    if (!fever && it.cook >= BURN_AT) burnItem(it, now);
  }
  // 3차: 굽는 동안 기름이 조금씩 줄어든다 (고급 식용유 업그레이드: 소모 −40%)
  if (drain > 0) {
    S.oil = Math.max(0, S.oil - drain);
  }
  // 6차: 기름 부족 상태로 오래 방치하면 철판에 불이 붙는다
  if (S.oil < OIL_LOW) {
    S.oilLowMs = (S.oilLowMs || 0) + dt;
    if (!S.fire && now >= S.fireCooldownUntil && S.oilLowMs >= FIRE_OIL_LOW_MS) {
      let fx0 = 0.5, fy0 = 0.5;
      if (S.items.length) { const b = S.items.slice().sort((a, c) => (c.cook || 0) - (a.cook || 0))[0]; fx0 = b.x; fy0 = b.y; }
      startFire(fx0, fy0, now, 'oil');
    }
  } else {
    S.oilLowMs = 0;
  }
  if (S.oil < OIL_LOW && !S.oilWarned) {
    S.oilWarned = true;
    SFX.sfxOilLow();
    say('🛢️ 기름이 부족해요! 기름병을 탭해 부으세요 — 안 부으면 빨리 타요', 'warn');
  } else if (S.oil >= OIL_LOW && S.oilWarned) {
    S.oilWarned = false;
  }
}

// 3차: 기름병으로 트럭 통철판에 기름 붓기 (탭/드래그/키 O)
// 5차(리얼리티): 기름을 부으면 철판 기름 + 누르개 기름 코팅(S.pressOil)도 새로 젖는다.
//   철판이 이미 가득해도 누르개 코팅이 말랐으면 닦아 젖게 해 준다.
// ===== v29: 🤖 자동 기름 공급기 — 기름이 25% 이하가 되면 자동으로 보충 =====
export function autoOilPour(now) {
  const was = S.oil;
  S.oil = Math.min(OIL_MAX, S.oil + OIL_POUR);
  S.pressOil = PRESS_OIL_MAX; S.pressOilAt = now;
  if (S.oil >= OIL_LOW) { S.oilWarned = false; S.oilLowMs = 0; }
  const bonusMs = S.oilBonusMs || OIL_BONUS_MS;
  S.oilBonusUntil = now + bonusMs;
  S.stats.oilPours++; S.stats.autoOil = (S.stats.autoOil || 0) + 1;
  S.ledger.oilCost += OIL_COST;
  syncNet(); syncScore();
  S.oilLog.push({ t: Math.round(now), before: Math.round(was), after: Math.round(S.oil), bonusUntil: Math.round(S.oilBonusUntil), auto: true });
  if (S.oilLog.length > 60) S.oilLog.shift();
  S.autoOilLog.push({ before: Math.round(was), after: Math.round(S.oil), cost: OIL_COST, t: Math.round(now) });
  if (S.autoOilLog.length > 60) S.autoOilLog.shift();
  S.oilWave = { t0: now, x: 0, y: 0 };
  SFX.sfxOilPour();
  say(`🤖 자동 기름 공급기 가동! 기름 ${Math.round(was)}% → ${Math.round(S.oil)}% (원가 -${fmtWon(OIL_COST)}원 · ${bonusMs / 1000}초 바삭 보너스)`, 'ok');
  if (ui.onAutoOil) ui.onAutoOil();
  return true;
}
function updateAutoOil(now) {
  if (S.phase !== 'play' || !(S.upg && S.upg.autooil)) return;
  if (S.oil > AUTO_OIL_AT) return;
  if (now - (S.oilLastPourAt || -99999) < OIL_POUR_CD_MS) return;
  S.oilLastPourAt = now;
  autoOilPour(now);
}
// ===== v29: 🍢 어묵·음료 매대 — 일정 주기 자동 부수입 =====
function updateStand(now) {
  if (S.phase !== 'play' || !(S.upg && S.upg.stand)) return;
  if (!S.standNextAt) { S.standNextAt = now + STAND_INTERVAL_MS; return; }
  if (now < S.standNextAt) return;
  S.standNextAt = now + STAND_INTERVAL_MS;
  const amt = STAND_INCOME;
  S.ledger.gross += amt;
  addMoney(amt);
  syncNet(); syncScore();
  S.stats.standIncome = (S.stats.standIncome || 0) + amt;
  S.standLog.push({ amount: amt, t: Math.round(now) });
  if (S.standLog.length > 60) S.standLog.shift();
  SFX.sfxCoin && SFX.sfxCoin();
  say(`🍢 어묵·음료 매대 자동 판매! +${fmtWon(amt)}원 (부수입)`, 'money');
}

export function pourOil() {
  if (S.phase !== 'play') return false;
  const now = S.now;
  if (now - S.oilLastPourAt < OIL_POUR_CD_MS) return false;
  const wasFull = S.oil >= OIL_MAX - 1;
  const coatDry = S.pressOil < PRESS_OIL_MAX - 15;
  if (wasFull && !coatDry) {
    S.oilLastPourAt = now;
    SFX.sfxErr();
    say('🛢️ 철판에 기름이 이미 넉넉해요! (누르개 코팅도 촉촉해요)', 'info');
    return false;
  }
  S.oilLastPourAt = now;
  const before = S.oil;
  S.oil = Math.min(OIL_MAX, S.oil + OIL_POUR);
  S.pressOil = PRESS_OIL_MAX;
  S.pressOilAt = now;
  if (S.oil >= OIL_LOW) { S.oilWarned = false; S.oilLowMs = 0; }
  const bonusMs = S.oilBonusMs || OIL_BONUS_MS;
  S.oilBonusUntil = now + bonusMs;
  S.stats.oilPours++;
  // 6차: 기름 원가(장부) — 순수익에서 빠진다
  S.ledger.oilCost += OIL_COST;
  syncNet(); syncScore();
  S.oilLog.push({ t: Math.round(now), before: Math.round(before), after: Math.round(S.oil), bonusUntil: Math.round(S.oilBonusUntil) });
  if (S.oilLog.length > 60) S.oilLog.shift();
  const p = ui.oilXY ? ui.oilXY() : null;
  S.oilWave = { t0: now, x: p ? p.x : 0, y: p ? p.y : 0 };
  SFX.sfxOilPour();
  if (p) {
    FX.spawnText(p.x, p.y - 26, '치이익~', '#ffe08a', 15);
    FX.spawnSteam(p.x, p.y, 6);
    FX.spawnOilDrop(p.x, p.y + 10, 10);
    S.oilSparkCount = (S.oilSparkCount || 0) + 10;
  }
  say(wasFull
    ? '🧽 누르개에 기름을 듬뿍 묻혔어요! 이제 매끄럽게 떨어져요'
    : `🛢️ 치이익~ 기름을 부었어요! (기름 ${Math.round(S.oil)}% · ${bonusMs / 1000}초 바삭 보너스 · 원가 -${fmtWon(OIL_COST)}원)`);
  return true;
}

function burnItem(it, now) {
  const fromStage = it.stage;
  it.stage = 'burnt'; it.cook = 100; it.readyChimed = false;
  S.burnLog = S.burnLog || [];
  S.burnLog.push({ item: it.id, t: Math.round(now), from: fromStage, round: it.round, oil: Math.round(S.oil) });
  if (S.burnLog.length > 60) S.burnLog.shift();
  it.pressing = false; it.pressIdleAt = 0; it.pressDone = null; it.dragging = false;
  it.burntAt = now; it.ashAt = 0;
  S.stats.burnt++;
  S.combo = 0;
  S.perfectStreak = 0;
  // 6차: 탄 호떡의 재료 원가를 '폐기 손실'로 옮긴다 (순수익에 반영)
  const bc = COST[it.ing] || 0;
  if (bc) { S.ledger.ingCost = Math.max(0, S.ledger.ingCost - bc); S.ledger.waste += bc; }
  syncNet();
  SFX.sfxBurn(it.id);
  if (ui.itemXY) { const p = ui.itemXY(it.id); if (p) { FX.spawnSmoke(p.x, p.y, 12, true); FX.spawnAsh(p.x, p.y, 6); } }
  say('🔥 앗! 새까맣게 탔어요 — 탐! 버리기 배지를 탭하거나 쓰레기통에 버리세요 (폐기 손실 -' + fmtWon(bc) + '원)', 'bad');
  // v28: ❤️ 서바이벌 — 호떡을 태워 폐기하면 하트 −1 (같은 호떡을 버릴 때 중복 차감 없음)
  it.heartLost = true;
  loseHeart('burn');
}

// ===== v28: ❤️ 서바이벌 — 하트 감소 · 탈락 =====
export function loseHeart(reason) {
  if (S.mode !== 'multi' || S.multiRule !== 'survival' || S.phase !== 'play' || S.dead) return false;
  const r = reason || 'leave';
  S.hearts = Math.max(0, (S.hearts || 0) - 1);
  S.heartLog = S.heartLog || [];
  S.heartLog.push({ reason: r, hearts: S.hearts, t: Math.round(S.now) });
  if (S.heartLog.length > 60) S.heartLog.shift();
  if (net.publishScore) { try { net.publishScore(S.net || 0); } catch (e) {} }   // v28: 하트 감소를 상대 화면·방 상태로 동기화
  if (S.hearts > 0) {
    say(r === 'leave' ? `💔 손님이 기다리다 떠나서 하트 −1! (남은 하트 ${S.hearts}개)` : `💔 호떡을 태워 폐기해서 하트 −1! (남은 하트 ${S.hearts}개)`, 'bad');
    SFX.sfxErr();
    return true;
  }
  S.dead = true;
  say('💀 하트를 모두 잃었어요! 탈락…', 'bad');
  endGame('lose', { reason: 'dead', dead: true, rule: 'survival', hearts: 0, heartsMax: S.heartsMax, heartLog: S.heartLog.slice() });
  if (net.reportDead) { try { net.reportDead(); } catch (e) {} }
  return true;
}

// v36: 빈 슬롯에 행인이 관심을 보이고 걸어오는 자연 방문 파이프라인
//  · custNextAt[i] = 다음 손님이 슬롯에 도착할 예정 시각(하드 데드라인)
//  · CUST_WALKER_LEAD_MS 전에 ui.requestWalkIn(slot, remainMs) 로 화면 안 행인 1명을 방문객으로 지명
//    → 행인이 가게 앞에서 멈춰 고개를 돌려 관심(!)을 보이고 → 빈 슬롯까지 걸어와 arriveCustomer(slot) 를 부른다
//  · 행인이 늦거나 없으면(헤드리스 저프레임 등) 예정 시각에 그대로 spawnCustomer — 타이밍·기존 로직 보장
export function arriveCustomer(slot, via) {
  if (S.phase !== 'play') return false;
  if (slot < 0 || slot >= CUST_SLOTS) return false;
  if (S.customers[slot]) return false;
  S.custPending[slot] = 0;
  const c = spawnCustomer(slot, S.now);
  noteArrive({ type: 'arrive', slot, t: Math.round(S.now), via: via || 'walker', id: c && c.id, ctype: c && c.type });
  return true;
}

function updateCustomers(now) {
  for (let i = 0; i < CUST_SLOTS; i++) {
    const c = S.customers[i];
    if (!c) {
      const at = S.custNextAt[i];
      if (now >= at) {
        // 하드 데드라인 — 방문 예약이 남아 있었다면 취소하고 예정 시각에 바로 입장
        if (S.custPending && S.custPending[i]) {
          S.custPending[i] = 0;
          if (ui.cancelWalkIn) { try { ui.cancelWalkIn(i, 'deadline'); } catch (e) {} }
          noteArrive({ type: 'deadline', slot: i, t: Math.round(now), at: Math.round(at) });
        }
        spawnCustomer(i, now);
      } else if (S.custPending && !S.custPending[i] && now >= at - CUST_WALKER_LEAD_MS) {
        // 도착 예정 시각이 가까워졌다 → 화면 안 행인 1명에게 관심 표시→걸어오기 시작을 부탁한다
        S.custPending[i] = at;
        const remain = Math.max(260, Math.round(at - now));
        noteArrive({ type: 'request', slot: i, t: Math.round(now), at: Math.round(at), lead: remain });
        if (ui.requestWalkIn) { try { ui.requestWalkIn(i, remain); } catch (e) {} }
      }
      continue;
    }
    if (now >= c.until) {
      const bomb = c.type === 'bomb';
      S.stats.expired++;
      S.combo = 0;
      if (bomb) { S.tension = Math.max(0, S.tension - 20); say('📢 단체 손님 폭탄이 화났어요! 콤보 초기화', 'bad'); }
      else {
        const lab = Extras.custLabel(c), josa = hasBatchim(lab) ? '이' : '가';
        say(`${Extras.custEmoji(c)} ${lab}${josa} ${c.who ? '기다리다 돌아갔어요' : '화나서 떠났어요'}… 콤보 초기화`, 'bad');
      }
      SFX.sfxCustLeave(bomb);
      S.customers[i] = null;
      S.custPending[i] = 0;
      S.custLeave[i] = { reason: 'expired', id: c.id, at: Math.round(now) };   // v36: 퇴장 연출(골목으로 걸어 나감)
      const d = spawnDelay();
      S.custNextAt[i] = now + d;
      noteReentry('expired', i, d, now + d);
      loseHeart('leave');   // v28: ❤️ 서바이벌 — 손님이 기다리다 나가면 하트 −1
      if (S.phase !== 'play') return;
    }
  }
}

function updateFever(now) {
  const on = now < S.feverUntil;
  if (S.feverWasOn && !on) {
    S.feverWasOn = false;
    SFX.sfxFeverEnd();
    say('골든 피버 타임 종료! 다시 콤보를 쌓아 보세요', 'info');
  }
  if (on) S.feverWasOn = true;
}

function triggerFever(now) {
  S.feverUntil = now + FEVER_MS;
  S.feverCount++;
  S.nextFeverAt = S.combo + FEVER_COMBO_EVERY;
  S.feverWasOn = true;
  SFX.sfxFever();
  say('🔥 골든 피버 타임! 8초간 빠른 굽기 · 타지 않음 · 매출 2배!', 'fever');
  if (ui.onFever) ui.onFever();
  FX.spawnSparks(window.innerWidth / 2, window.innerHeight / 2, 26, '#ffcf5c');
}

function handleBotEvent(ev, now) {
  if (ev.type === 'attack') {
    receiveAttack(ev.kind, '🤖 AI 사장님');
  } else if (ev.type === 'rush_fail') {
    say('🤖 AI 사장님의 단체 손님 폭탄을 막아냈어요! (벌금 1,200원)', 'ok');
  } else if (ev.type === 'win') {
    if (S.phase === 'play') endGame('lose', { reason: 'opp', winner: '🤖 AI 사장님 (' + AI[S.diff].label + ')', oppMoney: S.opp.money, oppNet: S.opp.net ? S.opp.net() : 0 });
  }
}

// ---------- 2차: 도마 · 재료통에서 손으로 빚기 (4차: 빈 철판 위치 지정) ----------
function beginTask(req) {
  const now = S.now;
  if (S.items.length >= (S.maxItems || MAX_ITEMS)) return false;
  let spot = null;
  if (req && typeof req.x === 'number' && typeof req.y === 'number') spot = findSpotNear(req.x, req.y);
  else spot = autoSpot();
  if (!spot) return false;
  const hadDough = S.bench.dough;
  if (!hadDough) { S.bench.dough = true; S.bench.refillAt = 0; }
  const it = makeItem(req.ing, spot.x, spot.y);
  // v25: 도마에서 3단계로 빚은 반죽(shaped) · ✨ 속 듬뿍(extra)을 예약 반죽에 그대로 옮긴다
  it.extra = !!req.extra; it.shaped = !!req.shaped;
  // 도마에서 꿀을 더 넣은 반죽은 그대로 🍯 꿀+ 호떡 — 구운 뒤 꿀+ 를 따로 뿌릴 필요가 없다
  if (req.honey) {
    it.honeyPlus = true; it.honeyPlusAt = now; it.honeyPlusVia = 'board';
    S.stats.honeyTopped = (S.stats.honeyTopped || 0) + 1;
    S.honeyLog.push({ type: 'sprinkle', target: 'item', item: it.id, ing: it.ing, via: 'board', t: Math.round(now) });
    if (S.honeyLog.length > 80) S.honeyLog.shift();
  }
  S.items.push(it);
  // v34: 도마 스쿱 모션이 '붓기' 전에 반죽을 바로 들어 올린 경우(빠른 경로) — 들어 올리는 순간 '쏙' 소리를 마저 낸다
  { const shP = S.bench.shape; if (shP && shP.scoopT0 && !shP.scoopDone) { shP.scoopDone = true; SFX.sfxDrop(); } }
  S.bench.task = { id: ++S.bench.nextTaskId, ing: req.ing, itemId: it.id, t0: now, dur: CRAFT_MS, hadDough, shaped: !!req.shaped, extra: !!req.extra,
    snd: req.shaped ? { scoop: true, drop: true, fold: true } : {} };
  // 새 빚기를 시작하면 도마의 3단계 모양은 초기화(다음 생반죽은 다시 동그란 공)
  S.bench.shape = newBoardShape();
  if (req.shaped) S.boardLog.push({ type: 'toPlate', ing: req.ing, extra: !!req.extra, item: it.id, t: Math.round(now) });
  S.craftLog.push({ type: 'start', ing: req.ing, item: it.id, x: +spot.x.toFixed(3), y: +spot.y.toFixed(3), shaped: !!req.shaped, extra: !!req.extra, t: Math.round(now) });
  if (S.craftLog.length > 400) S.craftLog.shift();
  return true;
}

// 재료통 탭/드래그 → 손이 스푼으로 속을 퍼서 도마 반죽에 넣고 오므려 지정 위치(또는 빈 가운데)에 톡
// v25: opts.extra = ✨ 속 듬뿍, opts.shaped = 도마에서 직접 빚은 반죽
export function requestCraft(ing, target, opts) {
  if (S.phase !== 'play' || !ING[ing]) return false;
  const o = opts || {};
  const extra = !!o.extra, shaped = !!o.shaped, honey = !!o.honey;
  let tgt = null;
  if (target && typeof target === 'object' && typeof target.x === 'number' && typeof target.y === 'number') tgt = { x: target.x, y: target.y };
  if (S.items.length >= (S.maxItems || MAX_ITEMS) && !S.bench.task) {
    SFX.sfxErr(); say('철판이 가득 찼어요! 옆으로 밀어두거나 건져내세요', 'warn');
    return false;
  }
  if (!S.bench.task) {
    const ok = beginTask({ ing, x: tgt ? tgt.x : undefined, y: tgt ? tgt.y : undefined, extra, shaped, honey });
    if (!ok) { SFX.sfxErr(); say(S.items.length >= (S.maxItems || MAX_ITEMS) ? '철판이 가득 찼어요! 옆으로 밀어두거나 건져내세요' : '빈 자리가 없어요!', 'warn'); }
    return ok;
  }
  // 손이 이미 빚는 중 → 큐에 넣어 연속 탭도 매끄럽게
  if (!tgt) { // 빈 자리 자동 — 큐 시점에 자리 확인
    if (S.bench.queue.length < 2) { S.bench.queue.push({ ing, x: undefined, y: undefined, extra, shaped, honey }); return true; }
  } else if (S.bench.queue.length < 2) {
    S.bench.queue.push({ ing, x: tgt.x, y: tgt.y, extra, shaped, honey }); return true;
  }
  SFX.sfxErr(); say('손이 바빠요 — 잠시만요!', 'warn');
  return false;
}

export function tapTub(id) {
  if (S.phase !== 'play') return false;
  if (id === 'oil') return pourOil();
  if (id === 'dough') {
    if (S.bench.dough) { SFX.sfxSelect('dough'); if (!S.bench.task) say('도마에 생반죽이 준비돼 있어요 — 도마를 톡톡 탭하면 펴기 → 속 넣기 → 오므리기로 직접 빚어요', 'info'); return true; }
    S.bench.dough = true; S.bench.refillAt = 0; S.bench.shape = newBoardShape();
    SFX.sfxDoughRefill();
    if (ui.benchXY) { const p = ui.benchXY('board'); if (p) FX.spawnText(p.x, p.y - 14, '생반죽 올림!', '#ffe8b8', 12); }
    return true;
  }
  if (!ING[id]) return false;
  // 속 넣은 반죽이 도마에 있을 때 🍯 꿀 버튼 = 꿀 한 스푼 더
  if (id === 'honey' && boardHoneyReady()) return honeyFill();
  selectIng(id);
  return requestCraft(id, null);
}

export function boardHoneyReady() {
  const sh = S.bench.shape;
  return S.phase === 'play' && !!S.bench.dough && !S.bench.task && !!sh && sh.step >= 2;
}
// v34: 속재료 스쿱(그릇 → 스푼 → 반죽) 모션 시작 — 모든 속재료 투입 경로가 이 헬퍼를 탄다
function beginScoop(sh, ing, kind, via, now) {
  sh.scoopT0 = now; sh.scoopMs = FILL_SCOOP_MS; sh.scoopIng = ing; sh.scoopKind = kind; sh.scoopVia = via || 'button'; sh.scoopDone = false;
  S.scoopLog = S.scoopLog || [];
  S.scoopLog.push({ ing, kind, via: sh.scoopVia, t: Math.round(now) });
  if (S.scoopLog.length > 80) S.scoopLog.shift();
}
function honeyFill(via) {
  const sh = S.bench.shape, now = S.now;
  if (sh.honey) { SFX.sfxErr(); say('이미 🍯 꿀이 듬뿍이에요! 도마를 톡 해서 올려 주세요', 'info'); return false; }
  sh.honey = true; sh.changeT = now; sh.lastFoldTapAt = 0;
  beginScoop(sh, 'honey', 'honey', via || 'button', now);
  SFX.sfxScoop('honey');
  S.boardLog.push({ type: 'honey', ing: sh.ing, via: via || 'button', t: Math.round(now) });
  if (S.boardLog.length > 120) S.boardLog.shift();
  const p = ui.benchXY ? ui.benchXY('board') : null;
  if (p) FX.spawnText(p.x, p.y - 24, '🍯 꿀 듬뿍!', '#ffd45c', 15);
  say('🍯 꿀 듬뿍! 이대로 구우면 꿀+ 호떡이에요 — 꿀+ 손님에게 바로 서빙하면 +' + fmtWon(SPECIAL.extraHoney.tip) + '원', 'gold');
  return true;
}
// v34: 이미 속재료가 들어간 반죽을 다른 재료로 덮어쓰지 않는다(잠금) — 바꾸려면 쓰레기통에 버리기
function lockBoardFill(wantIng, via) {
  const sh = S.bench.shape || {};
  const cur = ING[sh.ing] || ING.honey;
  SFX.sfxErr();
  say((sh.step >= 3 ? `이미 ${cur.emoji} ${cur.name} 속재료를 넣고 오므린 반죽이에요` : `이미 ${cur.emoji} ${cur.name} 속재료가 들어 있어요`)
    + ' — 바꾸려면 도마의 반죽을 🗑 쓰레기통에 버려 주세요', 'warn');
  S.lockLog = S.lockLog || [];
  S.lockLog.push({ wanted: wantIng, cur: sh.ing || null, step: sh.step || 0, via: via || 'button', t: Math.round(S.now) });
  if (S.lockLog.length > 60) S.lockLog.shift();
  S.boardLog.push({ type: 'locked', ing: wantIng, cur: sh.ing || null, via: via || 'button', t: Math.round(S.now) });
  if (S.boardLog.length > 120) S.boardLog.shift();
  const p = ui.benchXY ? ui.benchXY('board') : null;
  if (p) FX.spawnText(p.x, p.y - 24, '잠금 — 이미 속이 들어 있어요', '#ffb0a0', 12);
  return false;
}

// ===== 재료 버튼 = 도마에 담기 (바로 철판으로 가지 않아 🍯 꿀 듬뿍을 넣을 틈이 있다) =====
//  · 버튼 → 도마에 담김 → (원하면 🍯 꿀 버튼) → 도마 톡 → 철판. 버튼을 철판으로 끌어다 놓으면 기존처럼 바로 올라간다.
export function pickFilling(id, via) {
  if (S.phase !== 'play' || !ING[id]) return false;
  via = via || 'button';
  const b = S.bench;
  if (b.task) {   // 손이 앞 반죽을 올리는 중 → 다음 반죽에 예약
    if (id === 'honey' && b.want) b.want.honey = true;
    else { selectIng(id); b.want = { ing: id, honey: false }; }
    return true;
  }
  if (boardHoneyReady()) {
    const sh = b.shape;
    if (id === 'honey' && !sh.honey) return honeyFill(via);
    if (id === sh.ing) { say(sh.fromBtn ? '이미 같은 재료가 들어 있어요 — 도마를 톡 하면 철판에 올라가요!' : '이미 같은 재료가 들어 있어요 — 도마를 톡 하면 다음 단계로 넘어가요!', 'info'); return false; }
    return lockBoardFill(id, via);   // v34: 다른 속재료로 덮어쓰기 금지
  }
  if (!b.dough) { b.dough = true; b.refillAt = 0; b.shape = newBoardShape(); }
  selectIng(id); loadBoard(id, false, via);
  return true;
}
function loadBoard(ing, honey, via) {
  const now = S.now;
  const sh = S.bench.shape || (S.bench.shape = newBoardShape());
  Object.assign(sh, { step: 2, ing, extra: false, honey: !!honey, fromBtn: true, t0: now, changeT: now, extraAt: 0, lastFoldTapAt: 0 });
  S.stats.boardShape = (S.stats.boardShape || 0) + 1;
  beginScoop(sh, ing, 'fill', via || 'button', now);
  SFX.sfxScoop(ing);
  S.boardLog.push({ type: 'fill', ing, via: via || 'button', t: Math.round(now) });
  if (S.boardLog.length > 120) S.boardLog.shift();
  const p = ui.benchXY ? ui.benchXY('board') : null;
  if (p) FX.spawnText(p.x, p.y - 22, `${ING[ing].emoji} 한 숟갈!`, '#ffe8b8', 13);
  const honeyHint = !sh.honey && S.customers.some((c) => c && c.extra === 'extraHoney');
  if (honeyHint) say('🍯 꿀+ 손님! 꿀 버튼을 한 번 더 → 도마를 톡', 'gold');
}
// v34: 도마 앞 3D 속재료 그릇을 톡(또는 끌어다 도마에 놓기) → 그릇의 선택 재료를 스푼으로 떠서 반죽에 넣는다
export function tapBowl(via) {
  if (S.phase !== 'play') return false;
  via = via || 'bowl';
  const b = S.bench;
  const ing = S.fill || 'honey';
  if (b.task) { SFX.sfxErr(); say('손이 바빠요 — 잠시만요!', 'info'); return false; }
  if (!b.dough) { SFX.sfxErr(); say(`도마에 반죽이 없어요 — 🥟 생반죽을 먼저 올려 주세요 (지금 통: ${ING[ing].emoji} ${ING[ing].name})`, 'info'); return false; }
  const sh = b.shape || (b.shape = newBoardShape());
  if (sh.step === 0) { SFX.sfxErr(); say('먼저 도마를 톡 쳐서 반죽을 넓게 펴 주세요 — 그다음 🥣 속재료 통을 톡 하면 숟가락으로 떠 넣어요!', 'info'); return false; }
  if (sh.step >= 2) {
    if (ing === sh.ing) { say('이미 ' + ING[ing].emoji + ' ' + ING[ing].name + ' 속재료가 들어 있어요 — 도마를 톡 하면 ' + (sh.fromBtn ? '철판에 올라가요!' : (sh.step === 2 ? '오므리기!' : '올리기!')), 'info'); return false; }
    if (ing === 'honey' && !sh.honey && sh.step === 2) return honeyFill(via);
    return lockBoardFill(ing, via);
  }
  // step 1 (반죽을 편 상태) — 그릇에서 직접 떠 넣는다: 오므리기→올리기까지 직접 하는 3단계 빚기
  selectIng(ing);
  loadBoard(ing, false, via);
  const s2 = S.bench.shape; if (s2) s2.fromBtn = false;
  return true;
}
// v34: 도마의 반죽(잘못 넣은 속 포함)을 쓰레기통에 버리기 — 도마 반죽을 쓰레기통으로 끌어다 놓으면 된다
export function discardBoard(via) {
  if (S.phase !== 'play') return false;
  const b = S.bench;
  if (!b.dough || b.task) { SFX.sfxErr(); say('도마에 버릴 반죽이 없어요', 'info'); return false; }
  const wasStep = (b.shape && b.shape.step) || 0, wasIng = b.shape && b.shape.ing;
  b.dough = false; b.refillAt = 0; b.shape = newBoardShape();
  SFX.sfxDiscard();
  S.stats.boardDiscard = (S.stats.boardDiscard || 0) + 1;
  S.boardLog.push({ type: 'discard', ing: wasIng || null, step: wasStep, via: via || 'board', t: Math.round(S.now) });
  if (S.boardLog.length > 120) S.boardLog.shift();
  const tp = ui.benchXY ? ui.benchXY('trash') : null;
  if (tp) FX.spawnText(tp.x, tp.y - 18, '🗑 도마 반죽 버림', '#ffd0c0', 12);
  say('🗑️ 도마의 반죽을 쓰레기통에 버렸어요 — 🥟 생반죽을 다시 올려 새로 빚어요', 'warn');
  return true;
}

// ===== v25: 도마 위 '속 넣고 오므리기' 직접 빚기 (펴기 → 속 넣기 → 오므리기 3단계) =====
//  · 도마를 한 번 톡: ① 반죽 펴기 → 다시 톡: ② 선택한 맛 소 넣기 → 다시 톡: ③ 동그랗게 오므리기 → 다시 톡: 철판 가운데에 바로 올리기
//  · 2단계(속 넣음)에서 도마를 빠르게 톡톡(더블탭)하거나 '✨ 속 듬뿍' 버튼 → 속을 한 스푼 더 (단가 +400원 · 과압 구간 78%)
//  · 도마 생반죽을 철판으로 바로 끌어다 놓는 빠른 경로(step 0)는 기존 그대로
export function tapBoard(opts) {
  if (S.phase !== 'play') return false;
  const now = S.now;
  if (!S.bench.dough) return tapTub('dough');
  if (S.bench.task && opts && opts.dbl) return false;   // 도마를 두 번 빠르게 친 것 — 조용히 무시
  if (S.bench.task) { SFX.sfxErr(); say('손이 반죽을 빚고 있어요 — 잠시만요!', 'info'); return false; }
  if (!S.bench.shape) S.bench.shape = newBoardShape();
  const sh = S.bench.shape;
  const dbl = !!(opts && opts.dbl);
  const p = ui.benchXY ? ui.benchXY('board') : null;
  // 버튼으로 담은 반죽은 한 번 톡이면 바로 철판으로
  if (sh.step === 2 && sh.fromBtn) return placeShapedBoard(null, null);
  // 2단계(속 넣음)에서 빠른 톡톡 → ✨ 속 듬뿍 한 스푼 더
  if (dbl && sh.step === 2 && !sh.extra) return extraFill();
  // 2단계에서 빠르게 톡톡 칠 때 첫 톡이 오므리기(step 3)로 넘어갔다면 → 한 스푼 더(속 듬뿍)로 바꿔 준다
  if (dbl && sh.step === 3 && !sh.extra && sh.lastFoldTapAt && (now - sh.lastFoldTapAt) <= 480) {
    sh.step = 2; sh.lastFoldTapAt = 0;
    return extraFill();
  }
  if (sh.step === 0) {
    sh.step = 1; sh.ing = S.fill || 'honey'; sh.extra = false; sh.t0 = now; sh.changeT = now; sh.extraAt = 0; sh.lastFoldTapAt = 0;
    S.stats.boardShape = (S.stats.boardShape || 0) + 1;
    SFX.sfxBoardFlat();
    S.boardLog.push({ type: 'flatten', ing: sh.ing, t: Math.round(now) });
    if (S.boardLog.length > 100) S.boardLog.shift();
    if (p) FX.spawnText(p.x, p.y - 22, '🫓 반죽 펴기!', '#ffe8b8', 13);
    say(`${ING[sh.ing].emoji} 반죽을 넓게 폈어요! 도마를 한 번 더 톡 → ${ING[sh.ing].emoji} ${ING[sh.ing].name} 소 넣기`, 'info');
    return true;
  }
  if (sh.step === 1) {
    sh.step = 2; sh.ing = S.fill || sh.ing || 'honey'; sh.t0 = now; sh.changeT = now; sh.fromBtn = false;
    S.stats.boardShape = (S.stats.boardShape || 0) + 1;
    beginScoop(sh, sh.ing, 'fill', 'board', now);
    SFX.sfxScoop(sh.ing);   // v34: '쏙' 소리·속 덩이는 스쿱 모션이 반죽에 닿는 순간(FILL_POUR_K)에
    S.boardLog.push({ type: 'fill', ing: sh.ing, via: 'board', t: Math.round(now) });
    if (S.boardLog.length > 100) S.boardLog.shift();
    if (p) FX.spawnText(p.x, p.y - 22, `${ING[sh.ing].emoji} ${ING[sh.ing].name} 한 숟갈!`, '#ffe8b8', 13);
    const honeyHint = S.customers.some((c) => c && c.extra === 'extraHoney');
    say(`${ING[sh.ing].emoji} ${ING[sh.ing].name} 소를 듬뿍 넣었어요! 도마를 한 번 더 톡 → 동그랗게 오므리기 · ✨ 속 듬뿍는 도마 톡톡(또는 ✨ 버튼)으로 한 스푼 더!`
      + (honeyHint ? ' 🍯 꿀+ 손님이 있어요 — 왼쪽 🍯 꿀 버튼을 톡 하면 꿀 듬뿍!' : ''), honeyHint ? 'gold' : 'info');
    return true;
  }
  if (sh.step === 2) {
    sh.step = 3; sh.t0 = now; sh.changeT = now; sh.lastFoldTapAt = now;
    S.stats.boardShape = (S.stats.boardShape || 0) + 1;
    SFX.sfxFold();
    S.boardLog.push({ type: 'fold', ing: sh.ing, extra: !!sh.extra, t: Math.round(now) });
    if (S.boardLog.length > 100) S.boardLog.shift();
    if (p) FX.spawnText(p.x, p.y - 22, '🙌 동그랗게 오므리기!', '#ffe8b8', 13);
    say((sh.extra ? '✨ 속 듬뿍 ' : '') + `${ING[sh.ing].emoji} ${ING[sh.ing].name} 호떡 반죽을 동그랗게 오므렸어요! 도마를 철판으로 끌어다 놓거나 도마를 톡 → 바로 올리기`, 'ok');
    return true;
  }
  // step 3 완료 — 도마를 한 번 더 톡하면 빈 가운데에 바로 올린다
  return placeShapedBoard(null, null);
}

// 2단계(속 넣은 반죽)에서 한 스푼 더 — '✨ 속 듬뿍 넣기'
export function extraFill(via) {
  if (S.phase !== 'play') return false;
  const now = S.now;
  const sh = S.bench.shape || newBoardShape();
  const p = ui.benchXY ? ui.benchXY('board') : null;
  if (!S.bench.dough || S.bench.task) { SFX.sfxErr(); say('도마에 빚는 반죽이 없어요 — 도마를 톡톡 탭해 먼저 반죽을 펴고 속을 넣으세요', 'warn'); return false; }
  if (sh.step < 2) { SFX.sfxErr(); say('먼저 도마를 탭해 반죽을 펴고 속을 넣어 주세요! 속을 넣은 뒤에 ✨ 속 듬뿍를 하나 더 넣을 수 있어요', 'warn'); return false; }
  if (sh.step >= 3 || sh.extra) { SFX.sfxErr(); say('이미 속이 듬뿍 들어 있어요! 이제 철판으로 올려 주세요', 'info'); return false; }
  sh.extra = true; sh.extraAt = now; sh.changeT = now; sh.t0 = now; sh.lastFoldTapAt = 0;
  if (sh.ing === 'honey') sh.honey = true;   // 꿀 호떡의 속 듬뿍 = 꿀 듬뿍
  beginScoop(sh, sh.ing || S.fill, 'extra', via || 'button', now);
  S.stats.extraFill = (S.stats.extraFill || 0) + 1;
  SFX.sfxExtraFill(sh.ing || S.fill);
  S.boardLog.push({ type: 'extra', ing: sh.ing, t: Math.round(now) });
  if (S.boardLog.length > 100) S.boardLog.shift();
  S.extraFillLog = S.extraFillLog || [];
  S.extraFillLog.push({ ing: sh.ing, bonus: EXTRA_FILL_PRICE, overZone: EXTRA_FILL_OVER, t: Math.round(now) });
  if (S.extraFillLog.length > 40) S.extraFillLog.shift();
  if (p) { FX.spawnText(p.x, p.y - 24, '✨ 속 듬뿍!', '#ffe066', 15); FX.spawnSparks(p.x, p.y, 10, '#ffe066'); }
  say(`✨ 속 듬뿍! ${ING[sh.ing] ? ING[sh.ing].emoji + ' ' + ING[sh.ing].name : ''} 소를 한 스푼 더 넣었어요 — 단가 +${fmtWon(EXTRA_FILL_PRICE)}원! 대신 누를 때 과압 구간이 ${Math.round(EXTRA_FILL_OVER * 100)}%부터라 더 민감해요 · 도마를 톡 → 오므리기`, 'gold');
  return true;
}

// 도마의 빚은 반죽을 철판의 원하는 위치(또는 빈 가운데)로 올리기 — 3단계 미만이면 남은 단계를 자동으로 마저 빚는다
export function placeShapedBoard(nx, ny) {
  if (S.phase !== 'play') return false;
  const sh = S.bench.shape || newBoardShape();
  if (sh.step <= 0) {
    // 아직 빚지 않은 생반죽 → 기존 빠른 경로 그대로 (선택 재료로 바로 빚기)
    const t = (typeof nx === 'number' && typeof ny === 'number') ? { x: nx, y: ny } : null;
    return requestCraft(S.fill || 'honey', t);
  }
  const now = S.now;
  const ing = ING[sh.ing] ? sh.ing : (S.fill || 'honey');
  // 중간 단계에서 끌어다 놨으면 남은 빚기 단계를 마저 진행
  if (sh.step === 1) {
    sh.step = 2; SFX.sfxScoop(ing); SFX.sfxDrop(); S.boardLog.push({ type: 'fill', ing, auto: true, t: Math.round(now) });
    S.stats.boardShape = (S.stats.boardShape || 0) + 1;
  }
  if (sh.step === 2) {
    sh.step = 3; SFX.sfxFold(); S.boardLog.push({ type: 'fold', ing, extra: !!sh.extra, auto: true, t: Math.round(now) });
    S.stats.boardShape = (S.stats.boardShape || 0) + 1;
  }
  const t = (typeof nx === 'number' && typeof ny === 'number') ? { x: nx, y: ny } : null;
  const ok = requestCraft(ing, t, { extra: !!sh.extra, shaped: true, honey: !!sh.honey });
  if (!ok) return false;
  return true;
}

// 빈 철판(임의 위치) 탭 → 선택한 재료로 그 자리에 손이 직접 빚어 올리기
export function tapPlate(nx, ny) {
  if (S.phase !== 'play') return false;
  if (boardHoneyReady()) return placeShapedBoard(nx, ny);   // 도마에 담아 둔 반죽이 있으면 그것을 올린다
  return requestCraft(S.fill, { x: nx, y: ny });
}

function updateBench(now) {
  const b = S.bench;
  // v29: 👔 매니저 승급 — 도마가 비어 있으면 자동으로 생반죽을 미리 올려 펴 둔다
  const stLv = (S.mode === 'sim' && S.staff) ? (S.staff.level || 0) : 0;
  if (stLv >= STAFF.maxLevel && S.phase === 'play' && !b.dough && !b.task) {
    b.dough = true; b.refillAt = 0;
    const ing = S.fill || 'honey';
    b.shape = { step: 1, ing, extra: false, t0: now, changeT: now, extraAt: 0, lastFoldTapAt: 0, auto: true };
    S.stats.managerPrep = (S.stats.managerPrep || 0) + 1;
    S.managerLog = S.managerLog || [];
    S.managerLog.push({ ing, t: Math.round(now) });
    if (S.managerLog.length > 60) S.managerLog.shift();
    SFX.sfxDoughRefill();
    if (ui.benchXY) { const p = ui.benchXY('board'); if (p) FX.spawnText(p.x, p.y - 16, '👔 매니저 반죽 준비!', '#ffe8b8', 12); }
  }
  // 생반죽 자동 보충
  if (!b.dough && b.refillAt && now >= b.refillAt) {
    b.dough = true; b.refillAt = 0;
    if (!b.shape || b.shape.step !== 0) b.shape = newBoardShape();
    SFX.sfxDoughRefill();
    if (ui.benchXY) { const p = ui.benchXY('board'); if (p) FX.spawnSteam(p.x, p.y - 6, 2); }
  }
  // v34: 도마 속재료 스쿱 모션 — '붓는 순간'에 '쏙' 소리 + 반짝 파티클
  const shb = b.shape;
  if (shb && shb.scoopT0 && !shb.scoopDone) {
    const ms = shb.scoopMs || FILL_SCOOP_MS;
    if (now - shb.scoopT0 >= ms * FILL_POUR_K) {
      shb.scoopDone = true;
      SFX.sfxDrop();
      const p = ui.benchXY ? ui.benchXY('board') : null;
      const col = (ING[shb.scoopIng] || ING.honey).fill;
      if (p) { FX.spawnText(p.x, p.y - 20, shb.scoopKind === 'extra' ? '✨ 한 스푼 더!' : '쏙—', '#ffe8b8', 13); FX.spawnSparks(p.x, p.y - 6, 8, col); }
      S.boardLog.push({ type: 'pour', ing: shb.scoopIng || shb.ing, kind: shb.scoopKind || 'fill', t: Math.round(now) });
      if (S.boardLog.length > 120) S.boardLog.shift();
    }
  }
  const t = b.task;
  if (!t) {
    if (b.want && !b.queue.length && S.phase === 'play' && !(b.shape && b.shape.step >= 2 && b.dough)) {
      const w = b.want; b.want = null;
      if (!b.dough) { b.dough = true; b.refillAt = 0; b.shape = newBoardShape(); }
      loadBoard(w.ing, w.honey, 'queued');
      return;
    }
    if (b.queue.length) { const q = b.queue.shift(); beginTask(q); }
    return;
  }
  const it = itemById(t.itemId);
  const k = clamp((now - t.t0) / t.dur, 0, 1);
  if (!t.snd.scoop && k >= 0.20) { t.snd.scoop = true; SFX.sfxScoop(t.ing); S.craftLog.push({ type: 'scoop', ing: t.ing, item: t.itemId, t: Math.round(now) }); }
  if (!t.snd.drop && k >= 0.54) { t.snd.drop = true; SFX.sfxDrop(); S.craftLog.push({ type: 'drop', ing: t.ing, item: t.itemId, t: Math.round(now) }); }
  if (!t.snd.fold && k >= 0.63) { t.snd.fold = true; SFX.sfxFold(); S.craftLog.push({ type: 'fold', ing: t.ing, item: t.itemId, t: Math.round(now) }); }
  if (!t.left && k >= 0.70) {
    t.left = true;
    b.dough = false; b.refillAt = now + DOUGH_REFILL_MS;
    S.craftLog.push({ type: 'lift', ing: t.ing, item: t.itemId, t: Math.round(now) });
  }
  if (k >= 1) {
    if (it && it.stage === 'reserved') placeDough(it, t.ing, now);
    else if (it) removeItem(it);
    b.task = null;
    if (b.queue.length) { const q = b.queue.shift(); beginTask(q); }
  }
}

function placeDough(it, ing, now) {
  it.ing = ing; it.stage = 'front'; it.cook = 0; it.perfF = false; it.perfB = false;
  it.readyChimed = false; it.warnNext = 0; it.placedAt = now; it.flashT = now; it.shakeT = 0;
  it.pressing = false; it.pressQ = 0; it.pressDone = null; it.perfPress = false; it.pressIdleAt = 0;
  it.pressOver = false; it.pressWarned = false; it.pressStuck = false; it.pressHoldMs = 0;
  it.burst = false; it.burstAt = 0; it.leakAt = 0; it.stickT = 0; it.glossT = 0; it.steam2At = 0;
  it.round = 0; it.frontBase = 0; it.backBase = 0; it.perfRounds = new Array(FLIP_TOTAL).fill(false);
  it.flipLog = []; it.flipAnimT = 0;
  it.crisp = now < S.oilBonusUntil;
  const h = heatOf(it); it.zone = h.zone; it.heat = h.mul;
  S.oil = Math.max(0, S.oil - OIL_PLACE_COST);
  S.stats.placed++; S.stats.crafted++;
  // 6차: 재료 원가(장부) — 순수익에서 빠진다
  S.ledger.ingCost += (COST[ing] || 0);
  syncNet(); syncScore();
  SFX.sfxPlace(it.id);
  S.craftLog.push({ type: 'place', ing, item: it.id, x: +it.x.toFixed(3), y: +it.y.toFixed(3), t: Math.round(now) });
  if (S.craftLog.length > 400) S.craftLog.shift();
  if (ui.itemXY) { const p = ui.itemXY(it.id); if (p) FX.spawnSteam(p.x, p.y, 3); }
}

// ---------- 2차: 누르개로 직접 꾹(Hold) ----------
export function pressDown(id) {
  const it = itemById(id);
  if (!it || S.phase !== 'play') return false;
  const now = S.now;
  if (it.stage !== 'press' || it.pressing) return false;
  if (it.frozenUntil > now || it.smokeUntil > now) return false;
  // v7: 55% 미만에서 일찍 뗀 '덜 눌림'은 그 압력(progress)에서 이어서 다시 누를 수 있다
  const resumeQ = clamp(it.pressQ || 0, 0, PRESS_ZONE_GOOD * 0.999);
  it.pressing = true; it.pressT0 = now - resumeQ * PRESS_FULL_MS; it.steamAt = 0;
  if (resumeQ <= 0) it.pressQ = 0;
  it.pressOver = false; it.pressWarned = false; it.pressHoldMs = resumeQ * PRESS_FULL_MS;
  it.pressIdleAt = 0;
  S.stats.pressed++;
  // v29: 🔧 더블 누르개 — 근처(반경 DOUBLE_PRESS_RADIUS)의 압착 대기 호떡 1개를 함께 압착한다
  if (S.upg && S.upg.double) {
    const g = geom();
    let pair = null, best = Infinity;
    for (const o of S.items) {
      if (o.id === it.id) continue;
      if (o.stage !== 'press' || o.pressing) continue;
      if (o.frozenUntil > now || o.smokeUntil > now) continue;
      const d = Math.hypot((o.x - it.x) * g.ar, o.y - it.y);
      if (d <= DOUBLE_PRESS_RADIUS && d < best) { best = d; pair = o; }
    }
    if (pair) {
      const rq = clamp(pair.pressQ || 0, 0, PRESS_ZONE_GOOD * 0.999);
      pair.pressing = true; pair.pressT0 = now - rq * PRESS_FULL_MS; pair.steamAt = 0;
      if (rq <= 0) pair.pressQ = 0;
      pair.pressOver = false; pair.pressWarned = false; pair.pressHoldMs = rq * PRESS_FULL_MS;
      pair.pressIdleAt = 0; pair.doublePair = it.id; pair.doublePairOf = it.id; pair.wasDouble = true;
      it.doublePair = pair.id; it.wasDouble = true;
      S.stats.doublePress = (S.stats.doublePress || 0) + 1;
      S.doubleLog = S.doubleLog || [];
      S.doubleLog.push({ a: it.id, b: pair.id, dist: +best.toFixed(3), t: Math.round(now) });
      if (S.doubleLog.length > 60) S.doubleLog.shift();
      say('🔧 더블 누르개! 근처 호떡 2개를 한 번에 압착해요', 'info');
    }
  }
  SFX.sfxPressHold(id, PRESS_OVER_MS);
  S.craftLog.push({ type: 'press_start', item: id, t: Math.round(now) });
  if (S.craftLog.length > 400) S.craftLog.shift();
  return true;
}

export function cancelPress(id) {
  const it = itemById(id);
  if (!it || it.stage !== 'press' || !it.pressing) return false;
  const pairId = it.doublePair; it.doublePair = null;
  it.pressing = false; it.pressQ = 0; it.pressT0 = 0; it.pressIdleAt = S.now; it.pressOver = false;
  if (pairId != null) {
    const pi = itemById(pairId);
    if (pi && pi.pressing && pi.stage === 'press') { pi.doublePair = null; pi.pressing = false; pi.pressQ = 0; pi.pressT0 = 0; pi.pressIdleAt = S.now; pi.pressOver = false; }
  }
  return true;
}

export function pressUp(id) {
  const it = itemById(id);
  if (!it || it.stage !== 'press' || !it.pressing) return false;
  return finishPress(it, S.now, false);
}
function finishDoublePair(it, pairId, now, auto) {
  if (pairId == null) return;
  const pi = itemById(pairId);
  if (pi && pi.pressing && pi.stage === 'press') { pi.doublePair = null; finishPress(pi, now, auto); }
}

// 5차(리얼리티): 누르개 압착 판정
//   - 350~780ms에 떼면 '완벽 압착'(perfect)
//   - 780ms 넘게 계속 누르면 경고(떨림·색 변화) → 900ms에 과압 '속 터짐'(burst, 가격 ×0.8)
//   - 780~900ms 사이에 떼면 '과압'(over, 완벽 아님 · 가격 ×0.95)
//   - 기름 부족(OIL_LOW 미만)·누르개 코팅 마름 → 떼는 순간 달라붙음(stuck, 품질 ×0.92)
//   - 기름이 충분하거나 방금 부은 직후(oilBonusUntil > now) → 매끄럽게 싹 떨어짐(glossy)
export function finishPress(it, now, auto) {
  if (!it || it.stage !== 'press' || !it.pressing) return false;
  const pairId = it.doublePair; it.doublePair = null;
  const held = Math.max(0, now - it.pressT0);
  it.pressing = false;
  it.pressOver = false;
  const q = clamp(held / PRESS_FULL_MS, 0, 1);
  it.pressQ = q;
  it.pressHoldMs = held;
  // v7 실시간 누름 압력 게이지 판정
  //   · 55~85%에서 떼면 '완벽 압착'(perfect) — 👌 딱 좋게 눌림!  (v25: ✨ 속 듬뿍 호떡은 55~78% — 과압 구간이 더 민감)
  //   · 85% 초과~100% 미만에서 떼면 '과압'(over, ×0.95) · 100% 도달 시 '속 터짐'(burst, ×0.8)
  //   · 55% 미만에서 떼면 '덜 눌림' → 압착을 마치지 않고 같은 단계에서 이어서 다시 누르기 가능
  //   v29: 황금 코팅 누르개(Lv.2) — 과압 구간이 +5%p 넓어진다(완벽 압착이 쉬워진다)
  let overZone = pressOverZoneOf(it);
  if ((S.goldCoat || 0) >= 2) overZone = Math.min(PRESS_ZONE_OVER + 0.09, overZone + GOLD_COAT_OVER_BONUS);
  const burst = !auto && held >= PRESS_OVER_MS;
  const over = !auto && !burst && q > overZone;
  const perfect = !!auto || (!burst && !over && q >= PRESS_ZONE_GOOD);
  const under = !auto && !burst && !over && !perfect;
  if (under) {
    it.pressDone = null; it.perfPress = false; it.goldCoat = false;
    it.pressIdleAt = now;
    it.pressHoldMs = held;
    S.pressLog.push({ item: it.id, quality: 'under', heldMs: Math.round(held), q: +q.toFixed(2), at: Math.round(now) });
    if (S.pressLog.length > 200) S.pressLog.shift();
    SFX.sfxPressDone('light');
    if (ui.itemXY) {
      const p = ui.itemXY(it.id);
      if (p) FX.spawnText(p.x, p.y - 16, '🤏 덜 눌림! 더 눌러요', '#ffd6a0', 13);
    }
    say('🤏 아직 덜 눌렸어요 (' + Math.round(q * 100) + '%) — 황금 구간 ' + Math.round(PRESS_ZONE_GOOD * 100) + '~' + Math.round(overZone * 100) + '%에서 떼면 👌 딱 좋아요', 'warn');
    finishDoublePair(it, pairId, now, auto);
    return true;
  }
  const quality = burst ? 'burst' : (perfect ? 'perfect' : (over ? 'over' : 'light'));
  it.pressDone = quality;
  it.perfPress = quality === 'perfect';
  // v29: 골드 코팅 누르개(Lv.3) — 완벽 압착 호떡에 '황금 코팅' 표식(단가 +10%)
  it.goldCoat = quality === 'perfect' && (S.goldCoat || 0) >= 3;
  it.burst = burst; it.burstAt = burst ? now : 0; it.leakAt = 0;
  // 누르개 기름 코팅·달라붙음 판정 (과압 터짐이 아닐 때만)
  const lowOil = S.oil < OIL_LOW;
  const dryCoat = S.pressOil <= 0;
  const bonus = now < S.oilBonusUntil;
  // 6차: '코팅 누르개' 업그레이드 → 기름이 부족해도 달라붙지 않는다
  const stick = !burst && !(S.upg && S.upg.press) && ((lowOil || dryCoat) && !bonus);
  const glossy = !burst && !stick;
  it.pressStuck = stick;
  it.stickT = stick ? now : 0;
  it.glossT = glossy ? now : 0;
  S.pressOil = Math.max(0, S.pressOil - PRESS_OIL_USE);
  if (burst) S.stats.pressBurst++;
  if (stick) S.stats.stuck++;
  // v18: 완벽 압착('딱 좋음' 구간 릴리즈) — 미션 카운트 + 짧은 햅틱 진동
  if (quality === 'perfect') { S.stats.pressPerfect = (S.stats.pressPerfect || 0) + 1; Haptic.vibrate('perfect'); }
  // 3차: 누르고 편 뒤 — 이제 뒷면(라운드 1)부터 여러 번 뒤집으며 굽는다
  it.round = 1;
  it.stage = ROUND_SIDE[1] || 'back';
  it.cook = 0; it.readyChimed = false; it.warnNext = 0; it.flashT = now; it.pressAnimT = now;
  it.pressIdleAt = 0;
  const h = heatOf(it); it.zone = h.zone; it.heat = h.mul;
  S.pressLog.push({ item: it.id, quality: it.pressDone, heldMs: Math.round(held), burst, over, stuck: stick, glossy, extra: !!it.extra, overZone: +overZone.toFixed(2), oilRich: S.oil >= OIL_WARN || bonus, sizzle: it.sizzleN || 0, goldCoat: !!it.goldCoat, double: !!it.wasDouble, at: Math.round(now), t: Math.round(now) });
  if (S.pressLog.length > 200) S.pressLog.shift();
  SFX.sfxPressDone(quality);
  if (burst) SFX.sfxPressBurst(it.ing);
  else if (stick) SFX.sfxPressStick();
  else if (glossy) SFX.sfxPressGloss();
  if (ui.itemXY) {
    const p = ui.itemXY(it.id);
    if (p) {
      FX.spawnSteam(p.x, p.y, perfect ? 9 : 3);
      if (burst) {
        const fill = (ING[it.ing] || ING.honey).fill;
        FX.spawnBurst(p.x, p.y, 14, fill);
        FX.spawnSparks(p.x, p.y, 8, '#ffcf5c');
        FX.spawnText(p.x, p.y - 18, '💥 속 터짐!', '#ff9b6a', 15);
      } else if (stick) {
        FX.spawnText(p.x, p.y - 16, '🧽 찌익! 달라붙음', '#ffd6a0', 13);
      } else if (over) {
        FX.spawnText(p.x, p.y - 16, '💥 과압! 살짝 퍼짐', '#ffb98a', 13);
      } else if (perfect) {
        FX.spawnText(p.x, p.y - 16, '👌 딱 좋게 눌림!', '#ffe066', 15);
      } else {
        FX.spawnText(p.x, p.y - 16, '두툼! 덜 눌림', '#ffd6a0', 13);
      }
    }
  }
  let msg, kind;
  if (burst) {
    msg = '💥 앗, 100%까지 눌러 속이 터졌어요! 가격이 20% 깎여요 — 황금 구간 55~85%에서 떼세요';
    kind = 'bad';
  } else if (stick) {
    msg = '🛢️ 기름이 부족해 누르개가 달라붙어요! 기름병을 탭해 부으면 매끄럽게 떨어져요';
    kind = 'warn';
  } else if (perfect) {
    msg = '👌 딱 좋게 눌림! 완벽 압착 (' + Math.round(q * 100) + '%)' + (glossy ? ' 반짝— 매끄럽게 떨어졌어요!' : '') + ' 이제 지지다가 황금빛이 되면 한 번 더 뒤집어요';
    kind = 'gold';
  } else if (over) {
    msg = '😵 과압! ' + Math.round(overZone * 100) + '%를 넘겨 눌러 살짝 퍼졌어요 — 완벽 보너스는 없어요' + (it.extra ? ' (✨ 속 듬뿍은 과압 구간이 ' + Math.round(overZone * 100) + '%부터라 민감해요)' : '');
    kind = 'warn';
  } else {
    msg = '😮 짧게 눌러서 두툼해요 — 완벽 보너스는 없어요';
    kind = 'warn';
  }
  say(msg, kind);
  // v29: 🔧 더블 누르개 — 짝지어진 근처 호떡도 같은 순간에 압착 완료
  finishDoublePair(it, pairId, now, auto);
  return true;
}

// ---------- 플레이어 조작 ----------
export function selectIng(id) {
  if (!ING[id]) return;
  if (S.fill === id) return;
  S.fill = id;
  SFX.sfxSelect(id);
}

function wipeSmoke(it) {
  it.smokeUntil = 0;
  SFX.sfxWipe();
  if (ui.itemXY) { const p = ui.itemXY(it.id); if (p) FX.spawnSmoke(p.x, p.y, 5, false); }
  say('💨 연기를 닦아냈어요!', 'info');
}

// 짧은 탭: 얼음 깨기 / 연기 닦기 / 뒤집기 / 건지기 / 누르개 시작 / 탄 호떡 버리기
export function tapItem(id) {
  const it = itemById(id);
  if (!it || S.phase !== 'play') return false;
  const now = S.now;

  // ① 얼음 — 3번 탭해서 깨기 (탭이 깨기에만 쓰인다)
  if (it.frozenUntil > now) {
    it.freezeHp--;
    SFX.sfxIceHit(it.freezeHp);
    if (ui.itemXY) { const p = ui.itemXY(id); if (p) FX.spawnIce(p.x, p.y, 4); }
    if (it.freezeHp <= 0) { it.frozenUntil = 0; SFX.sfxIceBreak(); say('❄️ 얼음을 깼어요!', 'ok'); }
    else say(`❄️ 얼음에 갇혔어요! ${it.freezeHp}번 더 탭!`, 'warn');
    return true;
  }
  // ② 연기 — 탭해서 닦기
  if (it.smokeUntil > now) { wipeSmoke(it); return true; }
  if (it.stage === 'reserved') { it.shakeT = now; SFX.sfxErr(); say('손이 반죽을 빚고 있어요 — 잠시만요!', 'info'); return false; }

  if (it.stage === 'front' || it.stage === 'back') {
    // 3차: 한 면이 황금 구간이 되면 탭 — 라운드 0·1은 뒤집기, 라운드 2(마지막 면)는 건지기
    if (it.cook < GOLD_START) {
      it.shakeT = now; SFX.sfxErr();
      say(it.round === 0 ? '아직 덜 익었어요! 게이지 황금 구간에서 뒤집어요' : '아직 이 면이 덜 익었어요! 게이지 황금 구간을 기다리세요', 'warn');
      return false;
    }
    const perfect = it.cook >= PERFECT_A && it.cook <= PERFECT_B;

    if (it.round < FLIP_TOTAL) {
      // ---- 뒤집기 (라운드 0: 누르개 단계로, 라운드 1·2: 반대 면으로 바로) ----
      if (it.round === 0) {
        it.perfF = perfect;
        it.frontBase = Math.min(2, it.frontBase + it.cook / 100);
        it.perfRounds[0] = perfect;
      } else {
        if (it.stage === 'front') it.frontBase = Math.min(2, it.frontBase + it.cook / 100);
        else it.backBase = Math.min(2, it.backBase + it.cook / 100);
        it.perfRounds[it.round] = perfect;
      }
      it.flipLog.push({ round: it.round, side: it.stage, cook: Math.round(it.cook), perfect });
      S.flipLog.push({ item: id, round: it.round, side: it.stage, cook: Math.round(it.cook), perfect, t: Math.round(now) });
      if (S.flipLog.length > 200) S.flipLog.shift();
      it.readyChimed = false; it.warnNext = 0; it.flashT = now; it.shakeT = 0; it.flipAnimT = now;
      if (it.round === 0) {
        it.stage = 'press'; it.cook = 0;
        it.pressQ = 0; it.pressDone = null; it.perfPress = false; it.pressing = false; it.pressIdleAt = now;
        SFX.sfxPressFlip(id);
        if (ui.itemXY) { const p = ui.itemXY(id); if (p) FX.spawnSteam(p.x, p.y, 6); }
        say(perfect ? '✨ 완벽한 뒤집기 1/' + FLIP_TOTAL + '! 이제 누르개로 꾹 눌러 주세요 (압력 게이지 황금 구간 55~85%에서 떼면 완벽 · 100%까지 누르면 터져요)' : '뒤집기 1/' + FLIP_TOTAL + '! 누르개로 꾹 눌러 주세요 (압력 게이지 황금 구간 55~85%에서 떼면 완벽 · 100%까지 누르면 터져요)', perfect ? 'gold' : 'info');
      } else {
        it.round += 1;
        it.stage = ROUND_SIDE[it.round] || 'back';
        it.cook = 0;
        SFX.sfxFlipMore(id, it.round);
        if (ui.itemXY) { const p = ui.itemXY(id); if (p) FX.spawnSteam(p.x, p.y, 4); }
        const last = it.round >= FLIP_TOTAL;
        say((perfect ? '✨ 완벽한 ' : '') + '뒤집기 ' + it.round + '/' + FLIP_TOTAL + (last ? '! 마지막 면 — 노릇해지면 건져서 쟁반으로! (옆으로 밀어두면 보온!)' : '! 한 번 더 뒤집어 가며 골고루 구우세요'), perfect ? 'gold' : 'info');
      }
      Haptic.vibrate('flip');   // v18: 뒤집기 손맛 — 짧은 진동
      return true;
    }

    // ---- 마지막 면: 건져서 보온 쟁반으로 ----
    if (S.tray.length >= S.trayCap) {
      it.shakeT = now; SFX.sfxErr();
      say('보온 쟁반이 가득 찼어요! 손님에게 먼저 서빙하세요', 'warn');
      return false;
    }
    it.backBase = Math.min(2, it.backBase + it.cook / 100);
    it.perfB = perfect;
    const thick = it.pressDone === 'light';
    const over = it.pressDone === 'over' || it.pressDone === 'burst';
    const allPerfect = it.perfRounds.every(Boolean) && perfect && it.pressDone === 'perfect';
    const dry = S.oil < OIL_LOW;
    const crisp = !!it.crisp || now < S.oilBonusUntil;
    // 5차(리얼리티): 마지막 라운드 cook >= 83 또는 기름 바삭 보너스가 적용된 호떡 = '바삭(crispy)'
    const cookPct = Math.round(it.cook);
    const crispy = cookPct >= CRISPY_COOK_MIN || crisp;
    const cup = { ing: it.ing, perfect: allPerfect, press: it.pressDone || 'perfect', thick, crisp, dry,
      burst: it.pressDone === 'burst', over, stuck: !!it.pressStuck, cookPct, crispy,
      flips: it.round, at: now, fid: ++S.traySeq, fresh: now,
      // v25: 도마에서 직접 빚은 흔적 · ✨ 속 듬뿍(단가 +400원 · 과압 민감)
      extra: !!it.extra, shaped: !!it.shaped,
      // v29: 골드 코팅 누르개(Lv.3) — 완벽 압착 황금 코팅 보너스
      goldCoat: !!it.goldCoat,
      // v31: 철판 호떡에 미리 뿌려 둔 ✨ 시나몬 토핑이 그대로 종이컵으로 넘어간다
      cinna: !!it.cinna,
      // v32: 🍯 꿀+ 즉시 토핑도 그대로 종이컵으로 넘어간다
      honeyPlus: !!it.honeyPlus };
    if (cup.cinna) { cup.topping = 'cinnamon'; cup.cinnaAt = it.cinnaAt || now; }
    if (cup.honeyPlus) { cup.honeyPlusAt = it.honeyPlusAt || now; cup.honeyPlusVia = it.honeyPlusVia || ''; if (!cup.cinna) cup.topping = 'extraHoney'; }
    if (it.extra) S.stats.extraServed = (S.stats.extraServed || 0) + 1;
    if (crisp) S.stats.crisp++;
    if (dry) S.stats.dry++;
    // v18: 올 퍼펙트(모든 뒤집기 3번 + 압착 완벽) 명품 황금 호떡 — 기록 + 황금빛 완성 연출
    if (cup.perfect) {
      S.stats.golden = (S.stats.golden || 0) + 1;
      S.goldenLog.push({ ing: cup.ing, fid: cup.fid, t: Math.round(now) });
      if (S.goldenLog.length > 40) S.goldenLog.shift();
    }
    S.tray.push(cup);
    SFX.sfxLift(id);
    if (ui.itemXY) {
      const p = ui.itemXY(id);
      if (p) {
        FX.spawnSteam(p.x, p.y, cup.perfect ? 8 : 4);
        if (cup.perfect) { FX.spawnSparks(p.x, p.y, 16, '#ffe066'); FX.spawnText(p.x, p.y - 26, '👑 명품 황금 호떡!', '#ffe066', 15); }
      }
    }
    say((cup.perfect ? '👑 명품 황금 ' : thick ? '🍞 두툼한 ' : cup.burst ? '💥 터진 ' : '') + ING[cup.ing].emoji + ' 호떡 완성!'
      + (cup.perfect ? ' ✨ 올 퍼펙트!' : '') + (cup.crispy ? ' 🔥바삭' : '') + (crisp ? ' 🛢️바삭' : '') + (dry ? ' 🥖덜 바삭' : '')
      + ' 보온 쟁반 ' + S.tray.length + '/' + S.trayCap, cup.perfect ? 'gold' : 'ok');
    if (ui.onTrayAdd) ui.onTrayAdd(cup);
    removeItem(it);
    return true;
  }
  if (it.stage === 'press') {
    return pressDown(id);
  }
  if (it.stage === 'burnt') {
    return discardItem(it, 'tap');
  }
  return false;
}

// v31/v32: 손님에게 줄 컵 고르기 — 특제 요청(cinnamon·extraHoney) 손님은 그 토핑이 얹힌 컵을 먼저, 그 외엔 일반 컵을 먼저 준다
function pickCupFor(c) {
  const tray = S.tray || [];
  let ti = -1;
  if (c.extra === 'cinnamon') {
    ti = tray.findIndex((t) => t.ing === c.ing && t.cinna && !t.honeyPlus);
    if (ti < 0) ti = tray.findIndex((t) => t.ing === c.ing && t.cinna);
  } else if (c.extra === 'extraHoney') {
    ti = tray.findIndex((t) => t.ing === c.ing && t.honeyPlus && !t.cinna);
    if (ti < 0) ti = tray.findIndex((t) => t.ing === c.ing && t.honeyPlus);
  }
  if (ti < 0) ti = tray.findIndex((t) => t.ing === c.ing && !t.cinna && !t.honeyPlus);
  if (ti < 0) ti = tray.findIndex((t) => t.ing === c.ing);
  return ti;
}

// 손님 말풍선 탭 → 보온 쟁반에서 주문에 맞는 호떡이 즉시 쏙!
export function tapCustomer(ci) {
  if (S.phase !== 'play') return false;
  const c = S.customers[ci];
  if (!c) { SFX.sfxErr(); return false; }
  const ti = pickCupFor(c);
  if (ti < 0) {
    c.shakeT = S.now; SFX.sfxErr();
    say(`보온 쟁반에 ${ING[c.ing].emoji} ${ING[c.ing].name} 호떡이 없어요!` + (c.greeted ? '' : ' 내 쪽 👋 인사 버튼으로 손님 전체를 붙잡아 둘 수 있어요'), 'warn');
    return false;
  }
  const cup = S.tray.splice(ti, 1)[0];
  serveCup(ci, cup);
  return true;
}

// v10: 3D 보온 쟁반(작업대 소품) 탭 → 대기 중인 손님 중 맞는 주문(가장 급한 순)에 서빙, 없으면 하단 🧺 쟁반 칸을 반짝 안내
export function tapTray() {
  if (S.phase !== 'play') return false;
  if (!S.tray || !S.tray.length) {
    SFX.sfxErr();
    say('🧺 보온 쟁반이 비었어요 — 다 익은 호떡을 건져 담아 보세요', 'info');
    if (ui.flashTray) ui.flashTray('miss');
    return false;
  }
  let bestCi = -1, bestRemain = Infinity;
  for (let i = 0; i < S.customers.length; i++) {
    const c = S.customers[i];
    if (!c) continue;
    if (pickCupFor(c) < 0) continue;
    const remain = c.until - S.now - (c.pref === PREF_WELL ? 4000 : 0);
    if (remain < bestRemain) { bestRemain = remain; bestCi = i; }
  }
  const ti = bestCi >= 0 ? pickCupFor(S.customers[bestCi]) : -1;
  if (bestCi < 0 || ti < 0) {
    SFX.sfxErr();
    say('🧺 쟁반에 담긴 호떡과 맞는 주문이 없어요 — 아래 🧺 보온 쟁반 칸을 확인하세요!', 'warn');
    S.trayTapLog.push({ type: 'miss', tray: S.tray.map((t) => t.ing), t: Math.round(S.now) });
    if (S.trayTapLog.length > 40) S.trayTapLog.shift();
    if (ui.flashTray) ui.flashTray('miss');
    return false;
  }
  const c = S.customers[bestCi];
  const cup = S.tray.splice(ti, 1)[0];
  S.trayTapLog.push({ type: 'serve', ci: bestCi, ing: c.ing, t: Math.round(S.now) });
  if (S.trayTapLog.length > 40) S.trayTapLog.shift();
  serveCup(bestCi, cup);
  if (ui.flashTray) ui.flashTray('serve');
  return true;
}

// v24: 보온 쟁반 칸 ↔ 손님 원터치 매칭 — 해당 칸의 호떡을 기다리는 손님(인내심이 가장 적게 남은)에게 즉시 서빙
//  · 일치하는 손님이 없으면 기존처럼 안내(쟁반 칸 반짝 + 토스트)만 하고 서빙하지 않는다
export function tapTraySlot(slot) {
  if (S.phase !== 'play') return false;
  const i = Math.round(Number(slot));
  const cup = S.tray && S.tray[i];
  if (!cup) {
    SFX.sfxErr();
    say('🧺 빈 보온 쟁반 칸이에요 — 다 익은 호떡을 건져 담아 보세요', 'info');
    S.trayTapLog.push({ type: 'empty', via: 'slot', slot: i, t: Math.round(S.now) });
    if (S.trayTapLog.length > 40) S.trayTapLog.shift();
    return false;
  }
  let bestCi = -1, bestRemain = Infinity;
  for (let k = 0; k < S.customers.length; k++) {
    const c = S.customers[k];
    if (!c || c.ing !== cup.ing) continue;
    const remain = c.until - S.now - (c.pref === PREF_WELL ? 4000 : 0);
    if (remain < bestRemain) { bestRemain = remain; bestCi = k; }
  }
  if (bestCi < 0) {
    SFX.sfxErr();
    say(`🧺 ${ING[cup.ing].emoji} ${ING[cup.ing].name} 호떡을 기다리는 손님이 없어요 — 주문을 확인하세요!`, 'warn');
    S.trayTapLog.push({ type: 'miss', via: 'slot', slot: i, ing: cup.ing, t: Math.round(S.now) });
    if (S.trayTapLog.length > 40) S.trayTapLog.shift();
    if (ui.flashTray) ui.flashTray('miss');
    return false;
  }
  // v30(유지): 이 칸의 컵은 바로 서빙
  S.tray.splice(i, 1);
  S.trayTapLog.push({ type: 'serve', via: 'slot', ci: bestCi, slot: i, ing: cup.ing, t: Math.round(S.now) });
  if (S.trayTapLog.length > 40) S.trayTapLog.shift();
  serveCup(bestCi, cup);
  if (ui.flashTray) ui.flashTray('serve');
  return true;
}

// v32: 원하는 손님 카드로 직접 드래그 서빙 — 쟁반 칸의 호떡을 그 손님에게 바로 서빙(주문 맛이 맞을 때만)
export function serveTraySlotTo(ci, slot) {
  if (S.phase !== 'play') return false;
  const i = Math.round(Number(slot));
  const k = Math.round(Number(ci));
  const cup = S.tray && S.tray[i];
  const c = S.customers && S.customers[k];
  if (!cup) {
    SFX.sfxErr();
    say('🧺 빈 보온 쟁반 칸이에요 — 다 익은 호떡을 건져 담아 보세요', 'info');
    S.trayTapLog.push({ type: 'empty', via: 'drag', ci: k, slot: i, t: Math.round(S.now) });
    if (S.trayTapLog.length > 40) S.trayTapLog.shift();
    return false;
  }
  if (!c) {
    SFX.sfxErr();
    say('빈 손님 자리예요 — 기다리는 손님 카드 위에 놓아 주세요!', 'warn');
    S.trayTapLog.push({ type: 'miss', via: 'drag', ci: k, slot: i, ing: cup.ing, why: 'empty-cust', t: Math.round(S.now) });
    if (S.trayTapLog.length > 40) S.trayTapLog.shift();
    return false;
  }
  if (cup.ing !== c.ing) {
    SFX.sfxErr();
    say(`이 손님은 ${ING[c.ing].emoji} ${ING[c.ing].name} 호떡을 주문했어요!`, 'warn');
    S.trayTapLog.push({ type: 'miss', via: 'drag', ci: k, slot: i, ing: cup.ing, want: c.ing, t: Math.round(S.now) });
    if (S.trayTapLog.length > 40) S.trayTapLog.shift();
    return false;
  }
  S.tray.splice(i, 1);
  S.trayTapLog.push({ type: 'serve', via: 'drag', ci: k, slot: i, ing: cup.ing, t: Math.round(S.now) });
  if (S.trayTapLog.length > 40) S.trayTapLog.shift();
  serveCup(k, cup);
  if (ui.flashTray) ui.flashTray('serve');
  return true;
}

// ===== v31: 🧂 시나몬 상시 병 도구 — 식용유 병처럼 조리대에 늘 놓인 3D 시나몬 병을 톡 누르거나 쟁반/철판 호떡 위로 끌어다 놓으면 바로 뿌려진다 =====
//  · 미리 켜기(armed)/대기 팝업 없음 · 꿀+ 는 기존 원터치 armed 방식 유지
//  · 원터치 톡: 지금 쟁반에 있는 일반 호떡 중 시나몬 요청 손님의 맛 우선 → 없으면 쟁반 맨 앞 일반 호떡
//  · 드래그-드롭: 쟁반 속 일반 호떡 또는 철판 위 다 구워진(마지막 면 · 건질 수 있는) 호떡 위에 떨어뜨리면 즉시 적용
export function cinnaPickTrayIndex() {
  const tray = S.tray || [];
  const plain = (t) => t && !t.cinna && !t.honeyPlus;
  for (const c of S.customers) {
    if (!c || c.extra !== 'cinnamon') continue;
    for (let i = 0; i < tray.length; i++) if (tray[i] && tray[i].ing === c.ing && plain(tray[i])) return i;
    for (let i = 0; i < tray.length; i++) if (tray[i] && tray[i].ing === c.ing && !tray[i].cinna) return i;
  }
  for (let i = 0; i < tray.length; i++) if (plain(tray[i])) return i;
  for (let i = 0; i < tray.length; i++) if (tray[i] && !tray[i].cinna) return i;
  return -1;
}
// 철판 위 '다 구워진(done)' 호떡 — 마지막 면(마지막 면)을 굽고 있어 바로 건질 수 있는 호떡
export function cinnaItemReady(it) {
  return !!it && (it.stage === 'front' || it.stage === 'back') && it.round >= FLIP_TOTAL;
}
function startCinnaMotion(now, st) {
  S.cinna = Object.assign({ active: true, via: '', targetKind: '', targetSlot: -1, cupFid: 0, itemId: 0, ing: '', startedAt: now, doneAt: 0, doneSfx: false, result: 'done', fxDone: false }, st);
  SFX.sfxCinnaShake(1, 1);
  Haptic.vibrate('flip');
  if (ui.onCinnaSprinkle) ui.onCinnaSprinkle(Object.assign({}, S.cinna));
  return S.cinna;
}
function cinnaApplyCup(cup, slot, via) {
  const now = S.now;
  const si = typeof slot === 'number' && slot >= 0 ? slot : S.tray.indexOf(cup);
  cup.cinna = true; cup.topping = 'cinnamon'; cup.cinnaAt = now; cup.cinnaVia = via || 'tap';
  S.stats.cinnaTopped = (S.stats.cinnaTopped || 0) + 1;
  S.stats.cinnaTaps = (S.stats.cinnaTaps || 0) + 1;
  S.cinnaLog.push({ type: 'sprinkle', target: 'cup', fid: cup.fid, slot: si, ing: cup.ing, via: via || 'tap', t: Math.round(now) });
  if (S.cinnaLog.length > 80) S.cinnaLog.shift();
  startCinnaMotion(now, { via: via || 'tap', targetKind: 'cup', targetSlot: si, cupFid: cup.fid, ing: cup.ing });
  say('✨ 시나몬 토핑 완료! 시나몬 요청 손님에게 주면 +' + fmtWon(SPECIAL.cinnamon.tip) + '원!', 'ok');
  return { done: true, target: 'cup', slot: si, fid: cup.fid, ing: cup.ing, via: via || 'tap' };
}
function cinnaApplyItem(it, via) {
  const now = S.now;
  it.cinna = true; it.cinnaAt = now; it.cinnaVia = via || 'drag';
  S.stats.cinnaTopped = (S.stats.cinnaTopped || 0) + 1;
  S.stats.cinnaTaps = (S.stats.cinnaTaps || 0) + 1;
  S.stats.cinnaItemTopped = (S.stats.cinnaItemTopped || 0) + 1;
  S.cinnaLog.push({ type: 'sprinkle', target: 'item', item: it.id, ing: it.ing, via: via || 'drag', t: Math.round(now) });
  if (S.cinnaLog.length > 80) S.cinnaLog.shift();
  startCinnaMotion(now, { via: via || 'drag', targetKind: 'item', itemId: it.id, ing: it.ing });
  say('✨ 시나몬 토핑 완료! 이제 건져서 담으면 ✨ 시나몬 호떡 — 시나몬 요청 손님이면 +' + fmtWon(SPECIAL.cinnamon.tip) + '원!', 'ok');
  return { done: true, target: 'item', item: it.id, ing: it.ing, via: via || 'drag' };
}
// ② 원터치 톡 뿌리기 — 3D 시나몬 병/✨ 시나몬 버튼을 한 번 톡 누르면 가장 알맞은 쟁반 호떡에 즉시 뿌려진다
export function cinnaTap(via) {
  if (S.phase !== 'play') return false;
  const i = cinnaPickTrayIndex();
  if (i < 0) {
    SFX.sfxErr();
    S.stats.cinnaMiss = (S.stats.cinnaMiss || 0) + 1;
    S.cinnaLog.push({ type: 'miss', via: via || 'tap', why: (S.tray && S.tray.length) ? 'all-cinna' : 'empty-tray', t: Math.round(S.now) });
    if (S.cinnaLog.length > 80) S.cinnaLog.shift();
    say(S.tray && S.tray.length ? '쟁반의 호떡은 이미 ✨ 시나몬 토핑이 완료됐어요!' : '먼저 호떡을 구워 쟁반에 담아 주세요!', 'warn');
    return false;
  }
  return cinnaApplyCup(S.tray[i], i, via || 'tap');
}
// ① 드래그-드롭 뿌리기 — 끌어다 놓은 대상: { kind:'cup', slot } | { kind:'tray' } | { kind:'item', id } | null
export function cinnaDrop(target) {
  if (S.phase !== 'play') return false;
  const t = target || {};
  const now = S.now;
  if (t.kind === 'cup' || t.kind === 'tray') {
    let i = -1;
    if (t.kind === 'cup') { const k = Math.round(Number(t.slot)); if (k >= 0 && k < S.tray.length) i = k; }
    else i = cinnaPickTrayIndex();
    if (i < 0) {
      SFX.sfxErr();
      S.stats.cinnaMiss = (S.stats.cinnaMiss || 0) + 1;
      S.cinnaLog.push({ type: 'miss', via: 'drag', target: t.kind, slot: t.slot == null ? -1 : t.slot, why: 'wrong-slot', t: Math.round(now) });
      if (S.cinnaLog.length > 80) S.cinnaLog.shift();
      say(t.kind === 'cup' ? '빈 보온 쟁반 칸이에요 — 호떡이 담긴 칸 위에 시나몬 병을 놓아 주세요!' : '먼저 호떡을 구워 쟁반에 담아 주세요!', 'warn');
      return false;
    }
    const cup = S.tray[i];
    if (cup.cinna) {
      SFX.sfxErr();
      S.stats.cinnaMiss = (S.stats.cinnaMiss || 0) + 1;
      S.cinnaLog.push({ type: 'miss', via: 'drag', target: 'cup', slot: i, why: 'already', t: Math.round(now) });
      if (S.cinnaLog.length > 80) S.cinnaLog.shift();
      say('이 칸은 이미 ✨ 시나몬 토핑이 완료됐어요!', 'info');
      return false;
    }
    return cinnaApplyCup(cup, i, 'drag');
  }
  if (t.kind === 'item') {
    const it = itemById(Math.round(Number(t.id)));
    if (!it) { SFX.sfxErr(); return false; }
    if (it.cinna) {
      SFX.sfxErr(); S.stats.cinnaMiss = (S.stats.cinnaMiss || 0) + 1;
      S.cinnaLog.push({ type: 'miss', via: 'drag', target: 'item', item: it.id, why: 'already', t: Math.round(now) });
      if (S.cinnaLog.length > 80) S.cinnaLog.shift();
      say('이미 ✨ 시나몬 토핑이 완료됐어요!', 'info'); return false;
    }
    if (!cinnaItemReady(it)) {
      SFX.sfxErr();
      S.stats.cinnaMiss = (S.stats.cinnaMiss || 0) + 1;
      S.cinnaLog.push({ type: 'miss', via: 'drag', target: 'item', item: it.id, why: 'not-done', t: Math.round(now) });
      if (S.cinnaLog.length > 80) S.cinnaLog.shift();
      say('아직 다 안 구워졌어요! 거의 다 구워진(건질 수 있는) 호떡이나 쟁반의 호떡 위에 놓아 주세요', 'warn');
      return false;
    }
    return cinnaApplyItem(it, 'drag');
  }
  SFX.sfxErr();
  S.stats.cinnaMiss = (S.stats.cinnaMiss || 0) + 1;
  S.cinnaLog.push({ type: 'miss', via: 'drag', target: 'none', t: Math.round(now) });
  if (S.cinnaLog.length > 80) S.cinnaLog.shift();
  say('쟁반의 호떡이나 철판 위 다 구워진 호떡 위에 시나몬 병을 놓아 주세요!', 'info');
  return false;
}
// 모션 진행 — update() 가 매 프레임 부른다: 220ms 에 완료음(cinna_done), CINNA_SHOWER_MS 뒤 제자리 복귀
export function updateCinnaMotion(now) {
  const cIn = S.cinna;
  if (!cIn || !cIn.active) return;
  const age = now - cIn.startedAt;
  if (!cIn.doneSfx && age >= 220) {
    cIn.doneSfx = true;
    SFX.sfxCinnaDone();
    if (ui.onCinnaDone) ui.onCinnaDone(Object.assign({}, cIn));
  }
  if (age >= CINNA_SHOWER_MS) {
    cIn.active = false; cIn.doneAt = now;
    S.cinnaLog.push({ type: 'done', target: cIn.targetKind, slot: cIn.targetSlot, fid: cIn.cupFid, item: cIn.itemId, via: cIn.via, t: Math.round(now) });
    if (S.cinnaLog.length > 80) S.cinnaLog.shift();
    if (ui.onCinnaForce) ui.onCinnaForce(Object.assign({}, cIn));
  }
}
export function cancelCinna(why) {
  if (S.cinna && S.cinna.active) { S.cinna.active = false; S.cinna.result = why || 'cancel'; S.cinna.doneAt = S.now; }
}

// ===== v32: 🍯 꿀+ 즉시 토핑 도구 — 미리 켜기(armed) 없이 버튼 탭/드래그로 바로 꿀+ 토핑 완료 =====
//  · 원터치 탭: 쟁반에서 꿀+ 요청 손님 맛 우선 → 없으면 가장 앞 일반 호떡
//  · 드래그-드롭: 쟁반 호떡 또는 철판 위 다 구워진(건질 수 있는) 호떡 위에 놓으면 즉시 적용
export const HONEY_SHOWER_MS = 700;
export function honeyPickTrayIndex() {
  const tray = S.tray || [];
  const plain = (t) => t && !t.honeyPlus && !t.cinna;
  for (const c of S.customers) {
    if (!c || c.extra !== 'extraHoney') continue;
    for (let i = 0; i < tray.length; i++) if (tray[i] && tray[i].ing === c.ing && plain(tray[i])) return i;
    for (let i = 0; i < tray.length; i++) if (tray[i] && tray[i].ing === c.ing && !tray[i].honeyPlus) return i;
  }
  for (let i = 0; i < tray.length; i++) if (plain(tray[i])) return i;
  for (let i = 0; i < tray.length; i++) if (tray[i] && !tray[i].honeyPlus) return i;
  return -1;
}
function startHoneyMotion(now, st) {
  S.honey = Object.assign({ active: true, via: '', targetKind: '', targetSlot: -1, cupFid: 0, itemId: 0, ing: '', startedAt: now, doneAt: 0, doneSfx: false, result: 'done' }, st);
  if (SFX.sfxHoneyShake) SFX.sfxHoneyShake();
  Haptic.vibrate('flip');
  if (ui.onHoneySprinkle) ui.onHoneySprinkle(Object.assign({}, S.honey));
  return S.honey;
}
function honeyApplyCup(cup, slot, via) {
  const now = S.now;
  const si = typeof slot === 'number' && slot >= 0 ? slot : S.tray.indexOf(cup);
  cup.honeyPlus = true; cup.honeyPlusAt = now; cup.honeyPlusVia = via || 'tap';
  if (!cup.cinna) cup.topping = 'extraHoney';
  S.stats.honeyTopped = (S.stats.honeyTopped || 0) + 1;
  S.honeyLog.push({ type: 'sprinkle', target: 'cup', fid: cup.fid, slot: si, ing: cup.ing, via: via || 'tap', t: Math.round(now) });
  if (S.honeyLog.length > 80) S.honeyLog.shift();
  startHoneyMotion(now, { via: via || 'tap', targetKind: 'cup', targetSlot: si, cupFid: cup.fid, ing: cup.ing });
  say('🍯 꿀+ 토핑 완료! 꿀+ 요청 손님에게 주면 +' + fmtWon(SPECIAL.extraHoney.tip) + '원!', 'ok');
  return { done: true, target: 'cup', slot: si, fid: cup.fid, ing: cup.ing, via: via || 'tap' };
}
function honeyApplyItem(it, via) {
  const now = S.now;
  it.honeyPlus = true; it.honeyPlusAt = now; it.honeyPlusVia = via || 'drag';
  S.stats.honeyTopped = (S.stats.honeyTopped || 0) + 1;
  S.stats.honeyItemTopped = (S.stats.honeyItemTopped || 0) + 1;
  S.honeyLog.push({ type: 'sprinkle', target: 'item', item: it.id, ing: it.ing, via: via || 'drag', t: Math.round(now) });
  if (S.honeyLog.length > 80) S.honeyLog.shift();
  startHoneyMotion(now, { via: via || 'drag', targetKind: 'item', itemId: it.id, ing: it.ing });
  say('🍯 꿀+ 토핑 완료! 이제 건져서 담으면 🍯 꿀+ 호떡 — 꿀+ 요청 손님이면 +' + fmtWon(SPECIAL.extraHoney.tip) + '원!', 'ok');
  return { done: true, target: 'item', item: it.id, ing: it.ing, via: via || 'drag' };
}
export function honeyTap(via) {
  if (S.phase !== 'play') return false;
  const i = honeyPickTrayIndex();
  if (i < 0) {
    SFX.sfxErr();
    S.stats.honeyMiss = (S.stats.honeyMiss || 0) + 1;
    S.honeyLog.push({ type: 'miss', via: via || 'tap', why: (S.tray && S.tray.length) ? 'all-honey' : 'empty-tray', t: Math.round(S.now) });
    if (S.honeyLog.length > 80) S.honeyLog.shift();
    say(S.tray && S.tray.length ? '쟁반의 호떡은 이미 🍯 꿀+ 토핑이 완료됐어요!' : '먼저 호떡을 구워 쟁반에 담아 주세요!', 'warn');
    return false;
  }
  return honeyApplyCup(S.tray[i], i, via || 'tap');
}
export function honeyDrop(target) {
  if (S.phase !== 'play') return false;
  const t = target || {};
  const now = S.now;
  if (t.kind === 'cup' || t.kind === 'tray') {
    let i = -1;
    if (t.kind === 'cup') { const k = Math.round(Number(t.slot)); if (k >= 0 && k < S.tray.length) i = k; }
    else i = honeyPickTrayIndex();
    if (i < 0) {
      SFX.sfxErr();
      S.stats.honeyMiss = (S.stats.honeyMiss || 0) + 1;
      S.honeyLog.push({ type: 'miss', via: 'drag', target: t.kind, slot: t.slot == null ? -1 : t.slot, why: 'wrong-slot', t: Math.round(now) });
      if (S.honeyLog.length > 80) S.honeyLog.shift();
      say(t.kind === 'cup' ? '빈 보온 쟁반 칸이에요 — 호떡이 담긴 칸 위에 🍯 꿀+ 버튼을 놓아 주세요!' : '먼저 호떡을 구워 쟁반에 담아 주세요!', 'warn');
      return false;
    }
    const cup = S.tray[i];
    if (cup.honeyPlus) {
      SFX.sfxErr();
      S.stats.honeyMiss = (S.stats.honeyMiss || 0) + 1;
      S.honeyLog.push({ type: 'miss', via: 'drag', target: 'cup', slot: i, why: 'already', t: Math.round(now) });
      if (S.honeyLog.length > 80) S.honeyLog.shift();
      say('이 칸은 이미 🍯 꿀+ 토핑이 완료됐어요!', 'info');
      return false;
    }
    return honeyApplyCup(cup, i, 'drag');
  }
  if (t.kind === 'item') {
    const it = itemById(Math.round(Number(t.id)));
    if (!it) { SFX.sfxErr(); return false; }
    if (it.honeyPlus) {
      SFX.sfxErr(); S.stats.honeyMiss = (S.stats.honeyMiss || 0) + 1;
      S.honeyLog.push({ type: 'miss', via: 'drag', target: 'item', item: it.id, why: 'already', t: Math.round(now) });
      if (S.honeyLog.length > 80) S.honeyLog.shift();
      say('이미 🍯 꿀+ 토핑이 완료됐어요!', 'info'); return false;
    }
    if (!cinnaItemReady(it)) {
      SFX.sfxErr();
      S.stats.honeyMiss = (S.stats.honeyMiss || 0) + 1;
      S.honeyLog.push({ type: 'miss', via: 'drag', target: 'item', item: it.id, why: 'not-done', t: Math.round(now) });
      if (S.honeyLog.length > 80) S.honeyLog.shift();
      say('아직 다 안 구워졌어요! 거의 다 구워진(건질 수 있는) 호떡이나 쟁반의 호떡 위에 놓아 주세요', 'warn');
      return false;
    }
    return honeyApplyItem(it, 'drag');
  }
  SFX.sfxErr();
  S.stats.honeyMiss = (S.stats.honeyMiss || 0) + 1;
  S.honeyLog.push({ type: 'miss', via: 'drag', target: 'none', t: Math.round(now) });
  if (S.honeyLog.length > 80) S.honeyLog.shift();
  say('쟁반의 호떡이나 철판 위 다 구워진 호떡 위에 🍯 꿀+ 버튼을 놓아 주세요!', 'info');
  return false;
}
export function updateHoneyMotion(now) {
  const h = S.honey;
  if (!h || !h.active) return;
  const age = now - h.startedAt;
  if (!h.doneSfx && age >= 200) {
    h.doneSfx = true;
    if (SFX.sfxHoneyDone) SFX.sfxHoneyDone();
    if (ui.onHoneyDone) ui.onHoneyDone(Object.assign({}, h));
  }
  if (age >= HONEY_SHOWER_MS) {
    h.active = false; h.doneAt = now;
    S.honeyLog.push({ type: 'done', target: h.targetKind, slot: h.targetSlot, fid: h.cupFid, item: h.itemId, via: h.via, t: Math.round(now) });
    if (S.honeyLog.length > 80) S.honeyLog.shift();
    if (ui.onHoneyForce) ui.onHoneyForce(Object.assign({}, h));
  }
}
export function cancelHoney(why) {
  if (S.honey && S.honey.active) { S.honey.active = false; S.honey.result = why || 'cancel'; S.honey.doneAt = S.now; }
}

// v24/v32: 특제 토핑 버튼 — ✨ 시나몬(상시 병)·🍯 꿀+ 모두 미리 켜기(armed) 없이 누르면 바로 가장 알맞은 쟁반 호떡에 뿌려진다 (다시 눌러 해제 없음)
export function toggleTopping(id) {
  if (!SPECIAL[id]) { S.topping = null; return null; }
  if (S.phase !== 'play') return S.topping;
  if (id === 'cinnamon') { cinnaTap('button'); return S.topping; }
  if (id === 'extraHoney') { honeyTap('button'); return S.topping; }
  return S.topping;
}

// v11: 알바생 자동 포장·서빙 대상 고르기
//  · 보온 쟁반에 완성 호떡이 있고, 대기 손님 중 그 호떡을 주문한 손님이 있으면 서빙
//  · 인내심(남은 시간)이 가장 적게 남은 손님 우선, 🔥 바삭 취향 주문은 crispy 호떡일 때 우선
function staffTarget(now) {
  let best = null;
  const tray = S.tray || [];
  if (!tray.length) return null;
  for (let i = 0; i < S.customers.length; i++) {
    const c = S.customers[i];
    if (!c) continue;
    let ti = -1;
    // v31: 알바는 손님 주문과 맞는 컵을 집는다 (시나몬 토핑 완료 컵은 이미 손님에게 맞는 맛으로 우선된다)
    if (c.pref === PREF_WELL) ti = tray.findIndex((t) => t.ing === c.ing && t.crispy);   // 취향 일치 우선
    if (ti < 0) ti = tray.findIndex((t) => t.ing === c.ing);
    if (ti < 0) continue;
    const cup = tray[ti];
    let score = c.until - now;
    if (c.pref === PREF_WELL && cup.crispy) score -= 5000;   // 취향 주문에 바삭 호떡 → 한 발 먼저
    if (!best || score < best.score) best = { ci: i, ti, score, cup };
  }
  return best;
}

function updateStaff(now) {
  const st = S.staff;
  if (!st || !(st.level > 0)) return;
  if (S.mode !== 'sim' || S.phase !== 'play') return;
  if (st.nextAt && now < st.nextAt) return;
  const info = staffInfo(st.level);
  if (!info) return;
  const iv = info.intervalMs * (S.staffSpeedMul || 1);
  // ① 보온 쟁반 → 주문 손님 자동 포장·서빙
  const tgt = staffTarget(now);
  if (tgt) {
    const c = S.customers[tgt.ci];
    if (c) {
      const cup = S.tray.splice(tgt.ti, 1)[0];
      const quote = pick(STAFF_QUOTES.serve);
      st.lastAt = now; st.busyUntil = now + 620; st.nextAt = now + iv;
      st.lastType = 'serve'; st.lastQuote = quote; st.lastCi = tgt.ci; st.lastIng = c.ing;
      st.served++;
      serveCup(tgt.ci, cup, { staff: true, quote });
      return;
    }
  }
  // ② 숙련 알바(2단계): 쟁반에 바로 줄 호떡이 없는 손님에게 자동 인사(대기 +8초)
  if (info.greet) {
    let ci = -1, worst = Infinity;
    for (let i = 0; i < S.customers.length; i++) {
      const c = S.customers[i];
      if (!c || c.greeted) continue;
      if (S.tray.some((t) => t.ing === c.ing)) continue;   // 바로 서빙 가능한 손님은 빼고
      const remain = c.until - now;
      if (remain < worst) { worst = remain; ci = i; }
    }
    if (ci >= 0) {
      const c = S.customers[ci];
      const quote = pick(STAFF_QUOTES.greet);
      c.greeted = true; c.greetAt = now;
      c.patience = (c.patience || CUST[c.type].patience) + GREET_EXT_MS;
      c.until += GREET_EXT_MS;
      S.stats.greets = (S.stats.greets || 0) + 1;
      S.stats.staffGreets = (S.stats.staffGreets || 0) + 1;
      st.greeted++;
      S.greetLog.push({ ci, type: c.type, text: quote, ext: GREET_EXT_MS, until: Math.round(c.until), t: Math.round(now), staff: true });
      if (S.greetLog.length > 60) S.greetLog.shift();
      S.lastGreet = { ci, text: quote, ext: GREET_EXT_MS, at: Math.round(now), staff: true };
      S.staffLog.push({ type: 'greet', ci, quote, level: st.level, t: Math.round(now) });
      if (S.staffLog.length > 60) S.staffLog.shift();
      st.lastAt = now; st.busyUntil = now + 520; st.nextAt = now + Math.min(900, iv * 0.5);
      st.lastType = 'greet'; st.lastQuote = quote; st.lastCi = ci; st.lastIng = null;
      SFX.sfxGreet();
      say('🧑‍🍳 알바 인사: "' + quote + '" — 손님이 웃으며 기다려요 (대기시간 +' + (GREET_EXT_MS / 1000) + '초)', 'ok');
      if (ui.onGreet) ui.onGreet(ci);
      return;
    }
  }
}

function serveCup(ci, cup, opts) {
  const c = S.customers[ci];
  const now = S.now;
  const ing = ING[c.ing], cu = CUST[c.type];
  const staffSrv = !!(opts && opts.staff);
  const staffQuote = (opts && opts.quote) || '';
  // v25: ✨ 속 듬뿍 호떡은 단가 +400원 (기본 레시피 가격에 더한다)
  const extraFill = !!cup.extra;
  const base = ing.price + (extraFill ? EXTRA_FILL_PRICE : 0);
  const perfect = !!cup.perfect;
  let quality = (perfect ? 1.3 : 1.0) * (cup.dry ? OIL_LOW_QUALITY : 1) * (cup.crisp ? OIL_BONUS_MUL : 1);
  if (cup.burst) quality *= PRESS_BURST_PRICE_MUL;      // 과압 '속 터짐' ×0.8
  else if (cup.over) quality *= PRESS_OVER_PRICE_MUL;   // 과압(안 터짐) ×0.95
  if (cup.stuck) quality *= PRESS_STICK_PRICE_MUL;      // 누르개 달라붙음 미세 패널티
  // v29: 골드 코팅 누르개(Lv.3) — 완벽 압착 호떡은 황금 코팅 보너스 단가 +10%
  const goldCoat = !!(cup.goldCoat && cup.press === 'perfect' && !cup.burst);
  if (goldCoat) quality *= GOLD_COAT_PERFECT_MUL;
  // 6차: 찬바람 돌풍을 놓쳐 식은(cold) 쟁반 호떡은 품질 ×0.9
  if (cup.cold) { quality *= GUST_COLD_MUL; S.stats.coldServed = (S.stats.coldServed || 0) + 1; }
  S.combo++;
  S.maxCombo = Math.max(S.maxCombo, S.combo);
  const comboMul = 1 + Math.min(COMBO_MAX_STEPS, S.combo - 1) * COMBO_STEP;
  const remainRatio = Math.max(0, (c.until - now) / c.patience);
  const fast = remainRatio >= FAST_TIP_REMAIN;
  const ev = S.simEvent || null;                        // v10: 시뮬레이터 일차별 이벤트
  const tip = fast ? Math.round(base * cu.tipRate * (cu.tipMul || 1) * (ev && ev.tipMul ? ev.tipMul : 1)) : 0;
  const gourmetBonus = (cu.perfectBonus && perfect) ? Math.round(base * cu.perfectBonus * (ev && ev.gourmetBonusMul ? ev.gourmetBonusMul : 1)) : 0;
  // 5차(리얼리티): '🔥 바삭하게' 취향 손님에게 crispy 호떡을 서빙하면 추가 팁 +300원 + 칭찬 리액션
  const prefMatch = c.pref === PREF_WELL && !!cup.crispy;
  const prefTip = prefMatch ? CRISPY_TIP : 0;
  const fever = now < S.feverUntil;
  const feverMul = fever ? FEVER_REV : 1;
  const evSaleMul = ev && ev.saleMul ? ev.saleMul : 1;
  // v30/v31/v32: ✨ 시나몬(cup.cinna) · 🍯 꿀+(cup.honeyPlus) 모두 종이컵 토핑으로 얹혀 나간다 — 미리 켜기(armed) 없음
  const cupCinna = !!cup.cinna;
  const cupHoney = !!cup.honeyPlus;
  let topId = null, specialMatch = false;
  if (cupCinna && c.extra === 'cinnamon') { topId = 'cinnamon'; specialMatch = true; }
  else if (cupHoney && c.extra === 'extraHoney') { topId = 'extraHoney'; specialMatch = true; }
  else if (cupCinna) topId = 'cinnamon';
  else if (cupHoney) topId = 'extraHoney';
  const specialTip = specialMatch ? (SPECIAL[topId].tip || SPECIAL_TIP) : 0;
  // v24: VIP 단골 — 팁 2배(높은 팁률) + 항상 VIP 팁(40%) · 서빙 시 평판 추가 보너스
  const vip = !!cu.vip;
  const vipTip = vip ? Math.round(base * (cu.vipTipRate || 0.20) * (cu.tipMul || 1)) : 0;
  const vipRep = vip ? (cu.vipRepBonus || 3) : 0;
  const saleRaw = base * quality * comboMul * feverMul * evSaleMul;
  // v29: ✨ 황금 네온 간판 업그레이드 — 팁 +15%
  const spot = S.spot;
  const spotFlat = spot ? spot.tipFlat : 0;
  // 이름 손님 — 마지막 1개를 건네면 특별 보너스(달리아 큰 팁 · 단골 특별 주문)
  const visit = (c.who && c.need <= 1) ? Extras.finishVisit(c) : null;
  const whoBonus = visit ? visit.bonus : 0;
  const tipRaw = (tip + gourmetBonus + prefTip + specialTip + vipTip + spotFlat) * comboMul * feverMul * (S.tipMul || 1) * (spot ? spot.tipMul : 1) + whoBonus;
  let raw = saleRaw + tipRaw;
  const amount = Math.round(raw / 10) * 10;
  // 6차: 장부 분개 — 매출(판매액)과 단골 팁(빠른 서빙·미식가·바삭 취향)을 나눠 기록
  const tipAmt = raw > 0 ? Math.round((tipRaw / raw) * amount) : 0;
  const saleAmt = amount - tipAmt;
  S.ledger.gross += saleAmt; S.ledger.tips += tipAmt;
  syncNet(); syncScore();
  // 6차: 시식 게이지·평판 — 잘 구워 팔수록 시식 게이지가 차고 평판이 오른다
  S.sample = Math.min(SAMPLE_MAX, (S.sample || 0) + (perfect ? SAMPLE_GAIN_PERFECT : SAMPLE_GAIN_NORMAL) + (fast ? SAMPLE_GAIN_FAST : 0));
  S.rep = (S.rep || 0) + (perfect ? 2 : 1) + (prefMatch ? 2 : 0) + vipRep + (visit ? visit.rep : 0);
  if (visit && c.who === 'dalia') S.stats.daliaServed = (S.stats.daliaServed || 0) + 1;
  else if (visit) S.stats.regularsServed = (S.stats.regularsServed || 0) + 1;

  // v24: 맛별 판매 개수/매출 집계 (일일 정산서 '오늘의 효자 메뉴') — 매출은 팁을 뺀 판매액
  if (S.stats.byIng) {
    const bi = S.stats.byIng[c.ing] || (S.stats.byIng[c.ing] = { sold: 0, revenue: 0 });
    bi.sold += 1; bi.revenue += saleAmt;
  }
  if (vip) {
    S.stats.vipServed = (S.stats.vipServed || 0) + 1;
    S.vipLog = S.vipLog || [];
    S.vipLog.push({ type: 'serve', ci, ing: c.ing, tip: vipTip, rep: vipRep, amount, t: Math.round(now) });
    if (S.vipLog.length > 40) S.vipLog.shift();
  }
  if (topId) {
    S.stats.topped = (S.stats.topped || 0) + 1;
    if (specialMatch) S.stats.specialMatched = (S.stats.specialMatched || 0) + 1;
    S.toppingLog = S.toppingLog || [];
    S.toppingLog.push({ topping: topId, ci, ing: c.ing, matched: specialMatch, tip: specialTip, from: 'cup', t: Math.round(now) });
    if (S.toppingLog.length > 40) S.toppingLog.shift();
  }

  S.stats.served++;
  if (staffSrv) {
    S.stats.staffServed = (S.stats.staffServed || 0) + 1;
    S.staffLog.push({ type: 'serve', ci, ing: c.ing, quote: staffQuote, amount, perfect, fast, prefMatch, crispy: !!cup.crispy, byStaff: true, t: Math.round(now) });
    if (S.staffLog.length > 60) S.staffLog.shift();
  }
  if (perfect) S.stats.perfect++;
  if (prefMatch) S.stats.prefMatched++;
  // v10: 연속 완벽 서빙 스트 => 단골(⭐) 보너스 피드백
  if (perfect) S.perfectStreak = (S.perfectStreak || 0) + 1; else S.perfectStreak = 0;
  const streakBonus = (S.perfectStreak || 0) >= REGULAR_STREAK;
  const regularKind = prefMatch ? 'pref' : (streakBonus ? 'streak' : '');
  if (regularKind) {
    S.stats.regular = (S.stats.regular || 0) + 1;
    S.regularLog.push({ ci, kind: regularKind, streak: S.perfectStreak || 0, tip: prefTip, ing: c.ing, t: Math.round(now) });
    if (S.regularLog.length > 60) S.regularLog.shift();
  }
  if (fast) { S.stats.tips++; S.stats.fastServes++; }
  if (fever) S.stats.feverServes++;
  if (amount > S.stats.bestServe) S.stats.bestServe = amount;
  S.tension = Math.min(TENSION_MAX, S.tension + (perfect ? TENSION_PERFECT : TENSION_GOLDEN) + (fast ? TENSION_FAST : 0));

  SFX.sfxServe({ ing: c.ing, amount, perfect, fast, fever, combo: S.combo, prefMatch, crispy: !!cup.crispy });
  Haptic.vibrate('serve');   // v18: 서빙 순간 짧은 진동
  if (tip) SFX.sfxTip();
  if (perfect) SFX.sfxGolden();
  if (prefMatch) SFX.sfxPrefMatch();

  // v18: 손님 리액션 말풍선 — 특제 토핑 요청 매칭 > VIP > 취향 맞춤 > 호떡 맛별 한마디
  const specialReact = specialMatch ? SPECIAL[topId].react : '';
  const whoReact = c.who === 'dalia' ? '구독 각이에요!' : '';
  const reactText = whoReact || (specialMatch ? specialReact : (vip ? VIP_REACT : (prefMatch ? PREF_REACT : pick((CUST_REACT_BY_ING && CUST_REACT_BY_ING[c.ing]) || CUST_REACT))));
  const reactKind = specialMatch ? 'special' : (prefMatch ? 'pref' : (vip ? 'vip' : 'warm'));
  S.reactLog.push({ ci, text: reactText, kind: reactKind, ing: c.ing, t: Math.round(now) });
  if (S.reactLog.length > 60) S.reactLog.shift();
  S.lastReact = { ci, text: reactText, kind: reactKind, ing: c.ing, at: Math.round(now) };

  c.need--;
  const tag = (perfect ? ' ✨완벽' : (cup.thick ? ' 🍞두툼' : '')) + (cup.crispy ? ' 🔥바삭' : '') + (cup.crisp ? ' 🛢️바삭' : '') + (cup.cold ? ' 🥶식음' : '') + (cup.dry ? ' 🥖덜 바삭' : '')
    + (extraFill ? ' ✨속듬뿍+' + fmtWon(EXTRA_FILL_PRICE) : '')
    + (goldCoat ? ' 👑황금코팅+' + Math.round((GOLD_COAT_PERFECT_MUL - 1) * 100) + '%' : '')
    + (cup.burst ? ' 💥속터짐' : '') + (cup.stuck ? ' 🧽달라붙음' : '') + (fast ? ' ⚡빠른 서빙' : '') + (fever ? ' 🔥피버×2' : '')
    + (gourmetBonus ? ' 🧐미식가+' + fmtWon(gourmetBonus) : '') + (prefMatch ? ' 🔥바삭취향+' + fmtWon(prefTip) : '')
    + (vip ? ' 👑VIP+' + fmtWon(vipTip) + '·평판+' + vipRep : '') + (specialMatch ? ' ' + SPECIAL[topId].emoji + '특제+' + fmtWon(specialTip) : (topId ? ' ' + SPECIAL[topId].emoji + '토핑' : ''))
    + (whoBonus ? (c.who === 'dalia' ? ' 🐻달리아 큰 팁+' : ' 📝특별 주문+') + fmtWon(whoBonus) : '');
  const who = { label: Extras.custLabel(c), emoji: Extras.custEmoji(c) };
  if (c.need <= 0) {
    say(staffSrv ? `🧑‍🍳 "${staffQuote}" ${who.emoji} ${who.label} 완료! +${fmtWon(amount)}원${tag} (알바 서빙)` : `${who.emoji} ${who.label} 완료! +${fmtWon(amount)}원${tag}`, 'money');
    S.customers[ci] = null;
    S.custPending[ci] = 0;
    S.custLeave[ci] = { reason: 'served', id: c.id, at: Math.round(now) };   // v36: 서빙 후 골목으로 걸어 나가는 퇴장 연출
    const d = spawnDelay();
    S.custNextAt[ci] = now + d;
    noteReentry('served', ci, d, now + d);
  } else {
    say(staffSrv ? `🧑‍🍳 "${staffQuote}" 서빙! ${ING[c.ing].emoji} ${c.need}개 남음 +${fmtWon(amount)}원${tag} (알바 서빙)` : `서빙! ${ING[c.ing].emoji} ${c.need}개 남음 +${fmtWon(amount)}원${tag}`, 'money');
  }
  if (ui.onServe) ui.onServe(ci, cup, amount, perfect, { fast, tip, gourmetBonus, fever, combo: S.combo, ing: c.ing, thick: !!cup.thick, crisp: !!cup.crisp, dry: !!cup.dry,
    crispy: !!cup.crispy, burst: !!cup.burst, stuck: !!cup.stuck, cold: !!cup.cold, cookPct: cup.cookPct || 0, prefMatch, prefTip, reactText, reactKind,
    regularKind, regularStreak: S.perfectStreak || 0, streakBonus, event: ev ? ev.id : null, staff: staffSrv, staffQuote,
    vip, vipTip, vipRep, topping: topId, specialMatch, specialTip, extra: c.extra || null, who: c.who || '', whoBonus,
    cupExtra: extraFill, extraPrice: extraFill ? EXTRA_FILL_PRICE : 0, shaped: !!cup.shaped, goldCoat, cuType: c.type, customerName: who.label });

  // v25: 집게로 집어 · 반 접어 · 종이컵(종이 봉투)에 쏙 끼워 손님에게 건네는 포장 마무리 — 바스락 종이/집게 소리 + 기록
  SFX.sfxTongs();
  SFX.sfxPaperRustle(c.ing);
  S.packLog = S.packLog || [];
  S.packLog.push({ ci, ing: c.ing, amount, perfect, extra: extraFill, shaped: !!cup.shaped, fast, staff: staffSrv, t: Math.round(now) });
  if (S.packLog.length > 60) S.packLog.shift();
  S.stats.packs = (S.stats.packs || 0) + 1;
  if (ui.onPack) ui.onPack(ci, cup, amount, { ing: c.ing, perfect, extra: extraFill, fast, staff: staffSrv });

  if (visit && visit.levelUp) say(`❤️ ${who.label}${hasBatchim(who.label) ? '과' : '와'} 더 친해졌어요! "${visit.line}"` + (visit.levelUp >= 2 ? ' — 이제 특별 주문이 열려요' : ''), 'gold');
  // 오늘의 미션 — 완료 보상은 장사 시뮬 누적 순수익으로 적립
  for (const m of Extras.dailyServe({ ing: c.ing, perfect, special: specialMatch, who: c.who && c.who !== 'dalia' ? c.who : '' })) {
    S.sim.bank = Math.round((S.sim.bank || 0) + m.reward);
    saveSim();
    S.dailyDone = (S.dailyDone || []).concat(m.id);
    say(`📅 오늘의 미션 달성! ${m.emoji} ${m.text} — 보상 ${fmtWon(m.reward)}원 (누적 순수익)`, 'gold');
  }

  addMoney(amount);

  if (S.combo >= S.nextFeverAt) triggerFever(now);
  else if (S.combo >= 2) SFX.sfxCombo(S.combo);
}

// ===== v18: 장사 미션 · 달성 칭호 =====
//  · 한 판 기준 진행도(stats·maxCombo)로 계산 — '폐기 0회'는 폐기가 한 번이라도 나면 실패(그 판에선 다시 성공 불가)
//  · 달성 즉시 checkMissions() 가 칭호를 수여하고 토스트로 알린다 — 정산/결과 화면(overUi)은 missionState() 로 목록을 그린다
function missionProg(id) {
  const st = S.stats || {};
  const waste = (st.burnt || 0) + (st.discarded || 0);
  if (id === 'press5') return { progress: st.pressPerfect || 0, failed: false };
  if (id === 'noWaste') return { progress: waste === 0 ? (st.served || 0) : 0, failed: waste > 0 };
  if (id === 'golden1') return { progress: st.golden || 0, failed: false };
  if (id === 'combo5') return { progress: S.maxCombo || 0, failed: false };
  if (id === 'fast3') return { progress: st.fastServes || 0, failed: false };
  return { progress: 0, failed: false };
}
export function missionState() {
  S.titles = Array.isArray(S.titles) ? S.titles : [];
  const list = MISSIONS.map((m) => {
    const p = missionProg(m.id);
    const progress = Math.min(m.goal, p.progress);
    const done = !p.failed && p.progress >= m.goal;
    return { id: m.id, emoji: m.emoji, name: m.name, desc: m.desc, goal: m.goal, title: m.title,
      progress, done, failed: !!p.failed, hadTitle: S.titles.includes(m.id), awarded: !!(S.missionAwarded && S.missionAwarded[m.id]) };
  });
  const doneCount = list.filter((x) => x.done).length;
  return { list, doneCount, total: list.length, titles: S.titles.slice(), earned: list.filter((x) => x.done).map((x) => x.id),
    awarded: Object.keys(S.missionAwarded || {}), log: (S.missionLog || []).slice(-10) };
}
export function checkMissions() {
  if (!S.stats || S.screen !== 'game') return [];
  S.missionAwarded = S.missionAwarded || {};
  S.missionLog = S.missionLog || [];
  const out = [];
  for (const m of missionState().list) {
    if (!m.done || S.missionAwarded[m.id]) continue;
    S.missionAwarded[m.id] = true;
    const isNew = !(S.titles || []).includes(m.id);
    if (isNew) { S.titles = S.titles || []; S.titles.push(m.id); saveTitles(); }
    S.missionLog.push({ id: m.id, title: m.title, name: m.name, newTitle: isNew, t: Math.round(S.now) });
    if (S.missionLog.length > 40) S.missionLog.shift();
    say((isNew ? '🏅 장사 칭호 획득! ' : '🏅 미션 달성! ') + m.emoji + ' ' + m.name + ' — ' + m.title + (isNew ? ' 칭호를 얻었어요!' : ''), 'gold');
    out.push(m.id);
  }
  return out;
}

// 매출 입금 (승리/목표 판정 포함)
export function addMoney(n) {
  if (n <= 0) return S.money;
  S.money += n;
  const duel = (S.mode === 'ai' || S.mode === 'multi');
  const score = duel ? syncNet() : S.money;
  if (net.publishScore) net.publishScore(score);
  if (S.mode === 'solo') {
    if (!S.endless && S.money >= S.target) soloGoal();
  } else if (duel) {
    // 6차: AI·멀티 골목 대결은 '순수익' 목표 선착순
    // v28: duel(기본) · race(목표 30,000원 선착순)만 순수익 달성 시 즉시 우승 — coop·survival 은 별도 판정
    const rule = S.mode === 'multi' ? (S.multiRule || 'duel') : 'duel';
    if ((rule === 'duel' || rule === 'race') && S.phase === 'play' && S.netTarget && score >= S.netTarget) {
      // 멀티는 먼저 도착한 한 명만 우승: 방장의 판정을 기다린다(응답이 없으면 승리 처리)
      if (S.mode === 'multi' && net.hostAlive && net.hostAlive()) {
        startJudging('🎯 목표 달성! 결과 확인 중…', () => endGame('win', { net: score, netTarget: S.netTarget, rule, raceTarget: rule === 'race' ? S.netTarget : 0 }));
        net.reportWin(score);
        return S.money;
      }
      endGame('win', { net: score, netTarget: S.netTarget, rule, raceTarget: rule === 'race' ? S.netTarget : 0 });
      if (net.reportWin) net.reportWin(score);
    }
  }
  return S.money;
}

function soloGoal() {
  const timeMs = S.elapsed;
  const prevBest = S.best.bestTime;
  S.bestNew = !prevBest || timeMs < prevBest;
  if (S.bestNew) S.best.bestTime = Math.round(timeMs);
  if (S.money > (S.best.bestRevenue || 0)) { S.best.bestRevenue = S.money; S.bestNewRevenue = true; }
  S.best.soloClears = (S.best.soloClears || 0) + 1;
  if (ui.saveBest) ui.saveBest();
  endGame('solo', { timeMs, bestTime: S.best.bestTime, newRecord: S.bestNew });
}

function endGame(outcome, extra) {
  if (S.phase === 'over') return;
  S.phase = 'over';
  S.running = false;
  S.countdown = null;
  // 진행 중인 누르개/빚기/드래그 정리
  for (const it of S.items) { it.pressing = false; it.dragging = false; }
  S.bench.task = null; S.bench.queue = [];
  if (S.cinna && S.cinna.active) cancelCinna('end');
  if (S.honey && S.honey.active) cancelHoney('end');
  if (S.fire) S.fire.active = false;
  S.ext.down = false;
  SFX.stopSizzle();
  S.result = Object.assign({ outcome, mode: S.mode, diff: S.diff, money: S.money, elapsed: Math.round(S.elapsed),
    combo: S.maxCombo, stats: S.stats, best: S.best, net: netProfit(), ledger: Object.assign({}, S.ledger),
    netTarget: S.netTarget, rep: S.rep, tipsTotal: S.ledger.tips,
    rule: S.multiRule || '', hearts: S.hearts, heartsMax: S.heartsMax, heartLog: (S.heartLog || []).slice(),
    coopTarget: S.coopTarget, teamNet: S.teamNet }, extra || {});
  if (outcome === 'win' || outcome === 'solo') SFX.sfxWin();
  else if (outcome === 'lose') SFX.sfxLose();
  checkMissions();   // v18: 마지막 서빙으로 달성한 미션도 결과 화면 전에 반영
  if (ui.showOver) ui.showOver(S.result);
}

// 멀티: 손은 멈추고 방장의 판정을 기다린다
let judgeT = 0;
function startJudging(msg, fallback) {
  S.phase = 'judging'; S.running = false;
  for (const it of S.items) { it.pressing = false; it.dragging = false; }
  SFX.stopSizzle();
  say(msg, 'gold');
  clearTimeout(judgeT);
  judgeT = setTimeout(() => { if (S.phase === 'judging' && S.mode === 'multi') fallback(); }, 6000);
}
const live = () => S.phase === 'play' || S.phase === 'judging';

// 방장이 보낸 최종 순위 적용
export function applyResult(msg, myId) {
  if (S.mode !== 'multi' || !live()) return false;
  const rank = msg.rank || [], winners = msg.winners || [];
  const me = rank.find((p) => p.id === myId) || { m: netProfit() };
  const other = rank.find((p) => p.id !== myId) || { m: 0, n: '친구' };
  const won = winners.includes(myId);
  const base = { rule: msg.rule, rank, net: me.m, myId, timeUp: true, oppNet: other.m, hearts: S.hearts, heartsMax: S.heartsMax, heartLog: (S.heartLog || []).slice() };
  if (msg.rule === 'coop') {
    const info = { coop: true, teamNet: msg.team, oppNet: msg.team, coopTarget: msg.target, reason: won ? 'coop' : 'coopTime' };
    endGame(won ? 'win' : 'lose', Object.assign(base, info));
  } else if (won && winners.length > 1) {
    endGame('draw', Object.assign(base, { reason: 'draw' }));
  } else if (won) endGame('win', base);
  else {
    const top = rank.find((p) => winners.includes(p.id)) || other;
    endGame('lose', Object.assign(base, { reason: 'time', winner: top.n, oppNet: top.m }));
  }
  return true;
}

// 방에서 나가면 게임을 완전히 멈춘다(결과창 없이)
export function abortGame() {
  clearTimeout(judgeT);
  S.phase = 'idle'; S.running = false; S.countdown = null;
  for (const it of S.items) { it.pressing = false; it.dragging = false; }
  if (S.bench) { S.bench.task = null; S.bench.queue = []; }
  if (S.fire) S.fire.active = false;
  SFX.stopSizzle();
}

// 멀티: 다른 사람이 먼저 목표 순수익 달성 → 패배 처리 (v28: 서바이벌 막차 탈락·전원 탈락 등 extra 로 사유 전달)
export function opponentWon(name, money, extra) {
  if (!live()) return;
  endGame('lose', Object.assign({ reason: 'opp', winner: name, oppMoney: money, oppNet: money }, extra || {}));
}
// v28: 멀티 — 내가 승자(최후의 생존자 등)로 선언됨 → 승리 결과 화면
//   (기존 duel·race 는 내가 먼저 endGame('win') 한 뒤라 phase 가 이미 over → 무시)
export function youWon(info) {
  if (!live()) return false;
  endGame('win', Object.assign({ rule: S.multiRule || '', net: netProfit(), reason: 'survival', hearts: S.hearts, heartsMax: S.heartsMax, heartLog: (S.heartLog || []).slice() }, info || {}));
  return true;
}

// 혼자 연습: 목표 달성 뒤 계속 굽기(최고 매출 도전)
export function continueEndless() {
  if (S.mode !== 'solo') return;
  S.endless = true;
  S.phase = 'play';
  S.running = true;
  S.t0 = performance.now() - S.elapsed;
  S.result = null;
  if (S.bench) { S.bench.task = null; S.bench.queue = []; S.bench.dough = true; S.bench.refillAt = 0; }
  for (const it of S.items) { it.pressing = false; it.dragging = false; }
  SFX.startSizzle();
  if (ui.showOver) ui.hideOver();
  if (ui.onPlayStart) ui.onPlayStart();
  say('계속 굽기! 최고 매출에 도전하세요', 'info');
}

export function quitGame() {
  if (S.phase === 'over') return;
  // 6차: 혼자 장사 시뮬은 그만 굽기해도 그날의 정산서를 낸다
  if (S.mode === 'sim') { endDay('quit'); return; }
  if (S.mode === 'solo' && S.money > (S.best.bestRevenue || 0)) { S.best.bestRevenue = S.money; if (ui.saveBest) ui.saveBest(); }
  endGame('quit', {});
}

// ---------- 방해 공격 ----------
export function fireAttack(kind) {
  if (!ATTACKS[kind] || S.phase !== 'play') return false;
  if (S.mode === 'solo') { SFX.sfxErr(); say('혼자 연습에서는 견제 공격이 없어요', 'warn'); return false; }
  if (S.mode === 'multi' && S.multiRule === 'coop') { SFX.sfxErr(); say('🤝 협동전에서는 견제 공격이 없어요', 'info'); return false; }
  const now = S.now;
  // v28: 개인 공격 쿨타임 — 한 번 발사하면 15초 동안은 견제 게이지가 100%여도 재발사 불가
  const cdLeft = (S.attackCooldownUntil || 0) - now;
  if (cdLeft > 0) { SFX.sfxErr(); say('⏳ 견제 쿨타임! ' + Math.ceil(cdLeft / 1000) + '초 후 다시 발사할 수 있어요', 'warn'); return false; }
  if (S.tension < TENSION_MAX) { SFX.sfxErr(); say('견제 게이지가 아직 부족해요! (' + Math.floor(S.tension) + '%)', 'warn'); return false; }
  S.lastAttackAt = now;
  S.attackCooldownUntil = now + ATTACK_COOLDOWN_MS;
  S.tension = 0;
  S.stats.attacksOut++;
  S.attackLog.push({ dir: 'out', kind, at: Math.round(now) });
  SFX.sfxAttackLaunch(kind);
  if (ui.fxAttackOut) ui.fxAttackOut(kind);
  const a = ATTACKS[kind];
  if (S.mode === 'ai' && S.opp) {
    S.opp.receiveAttack(kind, now);
    say(`${a.emoji} ${a.name} 발사!`, 'atk');
  } else if (S.mode === 'multi' && net.sendAttack) {
    net.sendAttack(kind);
    say(`${a.emoji} ${a.name} 발사!`, 'atk');
  }
  return true;
}

export function receiveAttack(kind, fromName) {
  if (!ATTACKS[kind] || S.phase !== 'play') return false;
  if (S.mode === 'multi' && S.multiRule === 'coop') return false;
  const now = S.now;
  const from = fromName || '상대';
  // v28: 피격 보호 시간 — 한 번 공격받은 트럭은 10초 동안 연속 피격 면제
  const shieldLeft = (S.attackShieldUntil || 0) - now;
  if (shieldLeft > 0) {
    S.stats.attackBlocked = (S.stats.attackBlocked || 0) + 1;
    S.attackLog.push({ dir: 'blocked', kind, from, at: Math.round(now) });
    if (S.attackLog.length > 100) S.attackLog.shift();
    SFX.sfxErr();
    say(`🛡️ ${from}의 공격을 피격 보호 중이라 막아냈어요! (보호 ${Math.ceil(shieldLeft / 1000)}초 남음)`, 'ok');
    return false;
  }
  S.stats.attacksIn++;
  S.attackLog.push({ dir: 'in', kind, from, at: Math.round(now) });
  const a = ATTACKS[kind];
  if (kind === 'fire') {
    S.effects.fireUntil = now + a.dur;
    SFX.sfxAttackHit('fire');
    say(`🔥 ${from}의 강불 테러! 8초간 급속으로 익어요!`, 'bad');
  } else if (kind === 'smoke') {
    const order = S.items.map((it) => ({ it, w: (it.stage !== 'burnt' && it.stage !== 'reserved' ? 2 : 0) + Math.random() }))
      .sort((x, y) => y.w - x.w).slice(0, SMOKE_HOLES);
    for (const o of order) o.it.smokeUntil = now + a.dur;
    SFX.sfxAttackHit('smoke');
    say(`💨 ${from}의 기름 연기! 연기 낀 호떡을 탭해서 닦아내세요`, 'bad');
  } else if (kind === 'freeze') {
    const order = S.items.map((it) => ({ it, w: ((it.stage === 'front' || it.stage === 'back' || it.stage === 'press') ? 2 : 0) + Math.random() }))
      .sort((x, y) => y.w - x.w).slice(0, FREEZE_HOLES);
    for (const o of order) { o.it.frozenUntil = now + a.dur; o.it.freezeHp = FREEZE_HP; if (o.it.pressing) cancelPress(o.it.id); }
    SFX.sfxAttackHit('freeze');
    say(`❄️ ${from}의 반죽 얼리기! 얼은 호떡을 3번 탭해서 깨세요`, 'bad');
  } else if (kind === 'rush') {
    let ci = S.customers.findIndex((c) => c && c.type !== 'bomb');
    if (ci < 0) ci = 0;
    S.customers[ci] = makeCustomer('bomb', randIng(), now);
    S.custPending[ci] = 0;
    if (ui.cancelWalkIn) { try { ui.cancelWalkIn(ci, 'rush'); } catch (e) {} }
    SFX.sfxAttackHit('rush');
    say(`📢 ${from}의 단체 손님 폭탄! ${ING[S.customers[ci].ing].emoji} 3개를 빨리 서빙하세요!`, 'bad');
  }
  if (ui.flashAtk) ui.flashAtk(kind);
  S.attackShieldUntil = now + ATTACK_SHIELD_MS;   // v28: 이제부터 10초간 연속 피격 면제
  return true;
}

// =========================================================
// 6차: 현장 소동 — 화재·미니 소화기 / 탄 호떡 쓰레기통 / 손님 인사 / 방해요소 퇴치 / 시식 / 시뮬 일일 정산·업그레이드
// =========================================================
function fireCanvasPos() {
  if (!S.fire) return null;
  if (ui.normPx) return ui.normPx(S.fire.x, S.fire.y);
  return null;
}
export function firePx() { return fireCanvasPos(); }

// ---- 철판 화재 & 빨간 미니 소화기 ----
export function startFire(nx, ny, now, cause, srcItem) {
  if (S.fire && S.fire.active) return S.fire;
  if (!S.fireLog) S.fireLog = [];
  const t = now || S.now;
  S.fire = {
    active: true, cause: cause || 'oil', x: clamp(nx, 0.12, 0.88), y: clamp(ny, 0.14, 0.86),
    t0: t, hp: 100, sprayMs: 0, outAt: 0, warnAt: t + 1500, smokeAt: t, powderAt: 0, lastSpraySfx: 0,
    srcItem: srcItem ? srcItem.id : null,
  };
  S.stats.fires = (S.stats.fires || 0) + 1;
  S.fireLog.push({ type: 'ignite', cause: S.fire.cause, x: +S.fire.x.toFixed(3), y: +S.fire.y.toFixed(3), t: Math.round(t) });
  if (S.fireLog.length > 40) S.fireLog.shift();
  SFX.sfxFireAlarm();
  say(cause === 'burnt' ? '🔥 앗! 탄 호떡에 불이 붙었어요! 빨간 소화기를 불에 대고 꾹 눌러 끄세요!' : '🔥 기름이 부족해 철판에 불이 붙었어요! 빨간 소화기를 불 위에 대고 꾹 눌러 끄세요!', 'bad');
  return S.fire;
}
export function extinguisherDown() { S.ext.down = true; S.ext.auto = false; S.ext.sprayMs = 0; return true; }
export function extinguisherAutoDown() {
  // v10: #extBtn 홀드/탭 → 소화기 모드 통일 — 불이 있는 곳으로 자동 조준하며 분사
  S.ext.down = true; S.ext.auto = true; S.ext.sprayMs = 0;
  const fp = fireCanvasPos();
  if (fp) { S.ext.x = fp.x; S.ext.y = fp.y; }
  return true;
}
export function extinguisherMove(x, y) { S.ext.x = x; S.ext.y = y; return true; }
export function extinguisherUp() { S.ext.down = false; S.ext.auto = false; return true; }
export function extinguishFire(now) {
  if (!S.fire || !S.fire.active) return false;
  const t = now || S.now;
  S.fire.active = false; S.fire.hp = 0; S.fire.outAt = t;
  S.fireCooldownUntil = t + FIRE_COOL_MS; S.oilLowMs = 0;
  for (const it of S.items) if (it.stage === 'burnt') it.burntAt = t;   // 다시 불이 붙기까지 여유
  S.stats.firesOut = (S.stats.firesOut || 0) + 1;
  S.fireLog.push({ type: 'out', cause: S.fire.cause, sprayMs: Math.round(S.ext.sprayMs || 0), t: Math.round(t) });
  S.ext.down = false; S.ext.sprayMs = 0;
  SFX.sfxFireOut();
  const p = fireCanvasPos();
  if (p) FX.spawnText(p.x, p.y - 26, '💨 불 꺼짐!', '#dff3ff', 15);
  say('🧯 치이익— 하얀 분말로 불을 껐어요! (진화 ' + S.stats.firesOut + '회)', 'ok');
  return true;
}

// ---- 방해요소: 길고양이·비둘기(비활성화) / 찬바람 돌풍 ----
export function spawnPest(now, kind) {
  if (!PEST_ENABLED) { S.pest = null; return null; }   // v11: 사용자 요청으로 방해 동물(길고양이·비둘기) 제거
  const t = now || S.now;
  const k = kind || (Math.random() < 0.55 ? 'cat' : 'dove');
  S.pest = { kind: k, t0: t, until: t + PEST_APPROACH_MS, caught: false, done: false, doneAt: 0 };
  if (!S.pestLog) S.pestLog = [];
  S.pestLog.push({ type: 'appear', kind: k, t: Math.round(t) });
  if (S.pestLog.length > 40) S.pestLog.shift();
  SFX.sfxPest(k);
  say(k === 'dove' ? '🕊️ 비둘기가 보온 쟁반을 노려요! 톡 탭해 쫓아내세요!' : '🐱 길고양이가 보온 쟁반을 노려요! 톡 탭해 쫓아내세요!', 'warn');
  return S.pest;
}
export function tapPest() {
  if (!PEST_ENABLED) return false;
  if (!S.pest || S.pest.caught || S.pest.done) return false;
  S.pest.caught = true; S.pest.done = true; S.pest.doneAt = S.now;
  S.stats.pestsCaught = (S.stats.pestsCaught || 0) + 1;
  S.pestLog.push({ type: 'shoo', kind: S.pest.kind, t: Math.round(S.now) });
  if (S.pestLog.length > 40) S.pestLog.shift();
  SFX.sfxPestShoo();
  say(S.pest.kind === 'dove' ? '🕊️ 퍼드덕! 비둘기를 쫓아냈어요 — 쟁반 호떡을 지켰어요!' : '🐱 야옹! 길고양이를 쫓아냈어요 — 쟁반 호떡을 지켰어요!', 'ok');
  return true;
}
export function spawnGust(now) {
  const t = now || S.now;
  S.gust = { t0: t, until: t + GUST_MS, closed: false, missed: false, doneAt: 0 };
  if (!S.gustLog) S.gustLog = [];
  S.gustLog.push({ type: 'gust', t: Math.round(t) });
  SFX.sfxGust();
  say('🌬️ 찬바람 돌풍! 비닐 천막이 들려요 — 천막 배너를 톡 눌러 닫아주세요!', 'warn');
  return S.gust;
}
export function closeGust() {
  if (!S.gust || S.gust.closed) return false;
  S.gust.closed = true; S.gust.missed = false; S.gust.doneAt = S.now;
  S.stats.gustsClosed = (S.stats.gustsClosed || 0) + 1;
  S.gustLog.push({ type: 'close', t: Math.round(S.now) });
  if (S.gustLog.length > 40) S.gustLog.shift();
  SFX.sfxGustClose();
  say('🌬️ 찰칵! 비닐 천막을 닫았어요 — 쟁반 호떡 보온 유지!', 'ok');
  return true;
}
function updateHazards(dt, now) {
  // ---- 화재 진행 ----
  const f = S.fire;
  if (f && f.active) {
    if (now >= (f.smokeAt || 0)) {
      f.smokeAt = now + FIRE_SPREAD_SMOKE;
      const p = fireCanvasPos();
      if (p) { FX.spawnSmoke(p.x, p.y - 6, 2, true); FX.spawnEmber(p.x, p.y, 2); FX.spawnSparks(p.x, p.y, 3, '#ffb545'); }
    }
    if (now >= f.warnAt) { f.warnAt = now + 1500; SFX.sfxFireWarn(); }
    if (S.ext.down) {
      const p = fireCanvasPos();
      if (p) {
        if (S.ext.auto) { S.ext.x = p.x; S.ext.y = p.y; }   // v10: #extBtn 자동 조준
        const d = Math.hypot(S.ext.x - p.x, S.ext.y - p.y);
        const range = Math.max(EXT_RANGE_PX, (ui.itemRPx ? ui.itemRPx() : 30) * 2.2);
        if (d <= range) {
          f.hp = Math.max(0, f.hp - (dt / EXT_SPRAY_MS) * 100);
          S.ext.sprayMs = (S.ext.sprayMs || 0) + dt;
          if (now - (f.lastSpraySfx || 0) > 300) { f.lastSpraySfx = now; SFX.sfxFireSpray(); }
          if (now >= (f.powderAt || 0)) { f.powderAt = now + 60; FX.spawnPowder(S.ext.x, S.ext.y, 4); }
          if (f.hp <= 0) extinguishFire(now);
        }
      }
    }
  } else if (S.fire && !S.fire.active && S.fire.outAt && now - S.fire.outAt > 6000) {
    S.fire = null;
  }
  // ---- 길고양이 / 비둘기 (v11: PEST_ENABLED=false — 스폰·도둑 이벤트 제거) ----
  if (!PEST_ENABLED) { S.pest = null; }
  else {
    if (!S.pest && now >= (S.pestNextAt || 0)) {
      if (S.tray.length > 0) spawnPest(now);
      S.pestNextAt = now + rnd(PEST_MIN_MS, PEST_MAX_MS);
    }
    if (S.pest) {
      const pst = S.pest;
      if (!pst.caught && !pst.done && now >= pst.until) {
        pst.done = true; pst.doneAt = now;
        if (S.tray.length > 0) {
          const cup = S.tray.pop();
          S.stats.pestsStolen = (S.stats.pestsStolen || 0) + 1;
          S.pestLog.push({ type: 'steal', kind: pst.kind, ing: cup.ing, t: Math.round(now) });
          if (S.pestLog.length > 40) S.pestLog.shift();
          SFX.sfxPestSteal();
          say(pst.kind === 'dove' ? '🕊️ 앗! 비둘기가 호떡을 물고 날아갔어요! (쟁반 -1)' : '😿 앗! 길고양이가 호떡을 물고 도망갔어요! (쟁반 -1)', 'bad');
        }
        S.pestNextAt = now + rnd(PEST_MIN_MS, PEST_MAX_MS);
      }
      if (pst.done && now - pst.doneAt > 700) S.pest = null;
    }
  }
  // ---- 찬바람 돌풍 ----
  if (!S.gust && now >= (S.gustNextAt || 0)) { spawnGust(now); S.gustNextAt = now + rnd(GUST_MIN_MS, GUST_MAX_MS); }
  if (S.gust && !S.gust.closed && now >= S.gust.until) {
    S.gust.closed = true; S.gust.missed = true; S.gust.doneAt = now;
    S.stats.gustsMissed = (S.stats.gustsMissed || 0) + 1;
    let n = 0;
    for (const c of S.tray) if (!c.cold) { c.cold = true; n++; }
    S.gustLog.push({ type: 'miss', n, t: Math.round(now) });
    if (S.gustLog.length > 40) S.gustLog.shift();
    SFX.sfxGustMiss();
    say(n > 0 ? '🥶 찬바람에 비닐 천막이 들렸어요 — 쟁반 호떡이 식었습니다! (품질 ×0.9)' : '🥶 찬바람 돌풍이 지나갔어요 — 천막을 닫아야 보온 유지!', 'warn');
  }
  if (S.gust && S.gust.closed && S.gust.doneAt && now - S.gust.doneAt > 900) S.gust = null;
}

// ---- 탄 호떡 폐기(탭 또는 쓰레기통) ----
export function discardItem(it, via) {
  if (!it) return false;
  const idx = S.items.indexOf(it);
  if (idx < 0) return false;
  const p = ui.itemXY ? ui.itemXY(it.id) : null;
  S.items.splice(idx, 1);
  S.stats.discarded = (S.stats.discarded || 0) + 1;
  // v28: ❤️ 서바이벌 — 호떡 폐기 시 하트 −1 (이미 탄 호떡은 burnItem 에서 차감했으면 중복 제외)
  if (!it.heartLost) { it.heartLost = true; loseHeart(it.stage === 'burnt' ? 'burn' : 'discard'); }
  SFX.sfxDiscard(); SFX.sfxTrash();
  S.discardLog = S.discardLog || [];
  S.discardLog.push({ item: it.id, ing: it.ing, stage: it.stage, via: via || 'tap', cost: COST[it.ing] || 0, t: Math.round(S.now) });
  if (S.discardLog.length > 40) S.discardLog.shift();
  if (p) FX.spawnSmoke(p.x, p.y, 5, false);
  say((via === 'trash' ? '🗑️ 탄 호떡을 쓰레기통에 버렸어요' : '🗑️ 탄 호떡을 버렸어요') + ' (폐기 손실 -' + fmtWon(COST[it.ing] || 0) + '원)', 'warn');
  return true;
}

// ---- 손님 인사하기: "어서오세요! 금방 구워드릴게요~" (대기시간 +5.5초 · 손님당 1회) ----
export function greetCustomer(ci) {
  if (S.phase !== 'play') return false;
  const c = S.customers[ci];
  if (!c) return false;
  if (S.tray.some((t) => t.ing === c.ing)) { SFX.sfxErr(); say('쟁반에 맞는 호떡이 있어요 — 손님 카드를 탭해 바로 서빙하세요!', 'info'); return false; }
  if (c.greeted) { SFX.sfxErr(); say('이미 인사했어요 — 손님당 한 번만 가능해요', 'info'); return false; }
  const now = S.now;
  c.greeted = true; c.greetAt = now;
  c.patience = (c.patience || CUST[c.type].patience) + GREET_EXT_MS;
  c.until += GREET_EXT_MS;
  S.stats.greets = (S.stats.greets || 0) + 1;
  S.greetLog.push({ ci, type: c.type, text: GREET_TEXT, ext: GREET_EXT_MS, until: Math.round(c.until), t: Math.round(now) });
  if (S.greetLog.length > 60) S.greetLog.shift();
  S.lastGreet = { ci, text: GREET_TEXT, ext: GREET_EXT_MS, at: Math.round(now) };
  SFX.sfxGreet();
  say('😊 "' + GREET_TEXT + '" — 손님이 웃으며 기다려요 (대기시간 +' + (GREET_EXT_MS / 1000) + '초)', 'ok');
  if (ui.onGreet) ui.onGreet(ci);
  return true;
}

// ---- v27: 내 쪽 일괄 '👋 인사' 버튼 — 지금 앞에 있는 손님 중 아직 인사하지 않은 손님 전부에게 한 번에 인사 ----
//  · 손님마다 대기시간 +8.0초(손님당 1회) · 손님 카드의 개별 인사 버튼을 없애 서빙 탭과 겹치지 않는다
//  · 인사할 손님이 하나도 없으면 아무것도 하지 않고 0을 돌려준다(버튼은 UI에서 비활성)
export function greetAllCustomers() {
  if (S.phase !== 'play') return 0;
  const now = S.now;
  let greeted = 0;
  for (let i = 0; i < S.customers.length; i++) {
    const c = S.customers[i];
    if (!c || c.greeted) continue;
    c.greeted = true; c.greetAt = now;
    c.patience = (c.patience || CUST[c.type].patience) + GREET_EXT_MS;
    c.until += GREET_EXT_MS;
    S.stats.greets = (S.stats.greets || 0) + 1;
    S.greetLog.push({ ci: i, type: c.type, text: GREET_TEXT, ext: GREET_EXT_MS, until: Math.round(c.until), t: Math.round(now), all: true });
    if (S.greetLog.length > 60) S.greetLog.shift();
    S.lastGreet = { ci: i, text: GREET_TEXT, ext: GREET_EXT_MS, at: Math.round(now), all: true };
    if (ui.onGreet) ui.onGreet(i);
    greeted++;
  }
  if (!greeted) {
    SFX.sfxErr();
    say('지금 인사할 손님이 없어요 — 모든 손님이 이미 인사를 받았어요', 'info');
    return 0;
  }
  SFX.sfxGreet();
  say('😊 "' + GREET_TEXT + '" — 앞에 있는 손님 ' + greeted + '명에게 한 번에 인사! (대기시간 +' + (GREET_EXT_MS / 1000) + '초)', 'ok');
  if (ui.onGreetAll) ui.onGreetAll(greeted);
  return greeted;
}

// ---- 🥨 호떡 시식 돌리기 (손님 뺏기) ----
export function giveSample() {
  if (S.phase !== 'play') return false;
  if (!(S.mode === 'ai' || S.mode === 'multi')) { SFX.sfxErr(); say('시식은 AI·친구 골목 대결에서 쓸 수 있어요', 'warn'); return false; }
  if ((S.sample || 0) < SAMPLE_MAX) { SFX.sfxErr(); say('🥨 시식 게이지가 아직 부족해요! (' + Math.floor(S.sample || 0) + '%) — 호떡을 팔면 차요', 'warn'); return false; }
  if (!S.tray.length) { SFX.sfxErr(); say('🥨 쟁반에 시식으로 돌릴 호떡이 필요해요! 잘 구운 호떡을 건져 두세요', 'warn'); return false; }
  let pickIdx = 0, best = -99;
  for (let i = 0; i < S.tray.length; i++) {
    const c = S.tray[i]; const sc = (c.perfect ? 4 : 0) + (c.crispy ? 2 : 0) + (c.burst ? -3 : 0);
    if (sc > best) { best = sc; pickIdx = i; }
  }
  const cup = S.tray.splice(pickIdx, 1)[0];
  const now = S.now;
  S.sample = 0;
  S.stats.samples = (S.stats.samples || 0) + 1;
  S.rep = (S.rep || 0) + SAMPLE_REP;
  let lured = 0;
  const mkLured = () => {
    const c = makeCustomer(randCustType(), randIng(), now);
    c.patience = Math.round(c.patience * SAMPLE_LURE_PATIENCE);
    c.until = now + c.patience;
    c.lured = true; c.sampled = true;
    return c;
  };
  // 1) 빈 자리가 있으면 그 자리로 골목 손님을 끌어온다
  for (let i = 0; i < CUST_SLOTS && lured < SAMPLE_LURE; i++) {
    if (!S.customers[i]) {
      S.customers[i] = mkLured(); lured++;
      S.custPending[i] = 0;
      if (ui.cancelWalkIn) { try { ui.cancelWalkIn(i, 'lured'); } catch (e) {} }
    }
  }
  // 2) 자리가 다 찾으면 — 가장 급하게 떠날 것 같은(남은 시간이 짧은) 손님이 새 '골목 손님'으로 바뀌어 몰려온다
  while (lured < SAMPLE_LURE) {
    let worst = -1, worstRemain = Infinity;
    for (let i = 0; i < CUST_SLOTS; i++) {
      const c = S.customers[i];
      if (!c || c.bomb || c.lured) continue;
      const remain = c.until - now;
      if (remain < worstRemain) { worstRemain = remain; worst = i; }
    }
    if (worst < 0) break;
    S.customers[worst] = mkLured(); lured++;
    S.custPending[worst] = 0;
    if (ui.cancelWalkIn) { try { ui.cancelWalkIn(worst, 'lured'); } catch (e) {} }
  }
  let oppHit = false;
  if (S.mode === 'ai' && S.opp && S.opp.receiveSample) oppHit = S.opp.receiveSample(now, cup);
  if (S.mode === 'multi' && net.sendSample) { try { net.sendSample(cup.ing); oppHit = true; } catch (e) {} }
  S.sampleLog.push({ t: Math.round(now), cup: { ing: cup.ing, perfect: !!cup.perfect, crispy: !!cup.crispy }, lured, repGain: SAMPLE_REP, oppHit });
  if (S.sampleLog.length > 40) S.sampleLog.shift();
  SFX.sfxSample();
  say('🥨 호떡 시식 돌리기! ' + ING[cup.ing].emoji + ' 시식에 골목 손님 ' + lured + '명이 우리 트럭으로 몰려와요 — 평판 +' + SAMPLE_REP + (oppHit ? ' · 맞은편 트럭 손님 뺏기!' : ''), 'atk');
  if (ui.onSample) ui.onSample(cup);
  return true;
}
// 멀티: 맞은편 트럭이 시식을 돌려 내 대기 손님을 뺏아갔다
export function receiveSample(ingId, fromName) {
  if (S.phase !== 'play' || S.mode !== 'multi') return false;
  let ci = -1;
  for (let i = 0; i < S.customers.length; i++) if (S.customers[i] && !S.customers[i].bomb) { ci = i; break; }
  S.sampleHit = (S.sampleHit || 0) + 1;
  if (ci >= 0) {
    S.custLeave[ci] = { reason: 'stolen', id: S.customers[ci] && S.customers[ci].id, at: Math.round(S.now) };
    S.customers[ci] = null;
    S.custPending[ci] = 0;
    S.custNextAt[ci] = S.now + 2200;
    noteReentry('stolen', ci, 2200, S.now + 2200);
  }
  S.sampleLog.push({ t: Math.round(S.now), hit: true, from: fromName || '맞은편 트럭', ing: ingId || null });
  if (S.sampleLog.length > 40) S.sampleLog.shift();
  SFX.sfxPestSteal();
  say('🥨 ' + (fromName || '맞은편 트럭') + '의 호떡 시식에 손님을 뺏겼어요!', 'bad');
  return true;
}

// ---- 혼자 장사 시뮬: 하루 영업 종료 → 일일 정산서 & 업그레이드 상점 ----
export function endDay(reason) {
  if (S.phase === 'over' || S.mode !== 'sim') return false;
  S.phase = 'over'; S.running = false; S.countdown = null;
  for (const it of S.items) { it.pressing = false; it.dragging = false; }
  S.bench.task = null; S.bench.queue = [];
  if (S.fire) S.fire.active = false;
  S.ext.down = false;
  SFX.stopSizzle();
  // v11: 알바 일당(하루치)을 장부에 올려 순수익에서 정확히 차감한다
  const staffLv = S.staff ? (S.staff.level || 0) : 0;
  const staffInfoCur = staffInfo(staffLv);
  const l = S.ledger, st = S.stats;
  l.wage = staffWage(staffLv);
  syncNet();
  const baseNet = netProfit();
  // v24: 일일 목표 순수익 — 달성 시 보너스 팁 + 평판 보너스
  const dayNo = S.sim.day || 1;
  const goal = S.simGoal || simDailyGoal(dayNo);
  const goalMet = goal > 0 && baseNet >= goal;
  const goalBonus = goalMet ? SIM_GOAL_BONUS : 0;
  const goalRepBonus = goalMet ? SIM_GOAL_REP_BONUS : 0;
  if (goalBonus) l.tips = Math.round((l.tips || 0) + goalBonus);
  syncNet();
  const net = netProfit();
  const repGain = Math.max(0, Math.round(st.served * 1 + (st.perfect || 0) * 1 + (st.prefMatched || 0) * 2 + (st.firesOut || 0) * 2 + (st.pestsCaught || 0) * 1 + (st.gustsClosed || 0) * 1 + (st.vipServed || 0) * 3 + (st.specialMatched || 0) * 2 - (st.burnt || 0) * 1.5 - (st.expired || 0) * 1 - (st.pestsStolen || 0) * 1 - (st.gustsMissed || 0) * 1)) + goalRepBonus;
  const sim = S.sim;
  const day = sim.day || 1;
  sim.bank = Math.round((sim.bank || 0) + net);
  sim.rep = Math.max(0, Math.round((sim.rep || 0) + repGain));
  sim.bestDay = Math.max(sim.bestDay || 0, net);
  const settle = {
    day, net, gross: Math.round(l.gross), tips: Math.round(l.tips), ingCost: Math.round(l.ingCost), oilCost: Math.round(l.oilCost), waste: Math.round(l.waste), wage: Math.round(l.wage || 0),
    bank: sim.bank, rep: sim.rep, repGain, stars: +starsOf(sim.rep).toFixed(2),
    served: st.served, perfect: st.perfect || 0, burnt: st.burnt, discarded: st.discarded, expired: st.expired || 0,
    fires: st.fires || 0, firesOut: st.firesOut || 0, pestsCaught: st.pestsCaught || 0, pestsStolen: st.pestsStolen || 0,
    gustsClosed: st.gustsClosed || 0, gustsMissed: st.gustsMissed || 0, greets: st.greets || 0, samples: st.samples || 0,
    staffLevel: staffLv, staffName: staffInfoCur ? staffInfoCur.name : '', staffServed: st.staffServed || 0, staffGreets: st.staffGreets || 0,
    regular: st.regular || 0, event: S.simEvent ? S.simEvent.id : null, eventName: S.simEvent ? S.simEvent.name : '',
    // v24: 일일 목표·효자 메뉴·VIP·특제 토핑
    goal, goalMet, goalBonus, goalRepBonus, baseNet, bestIng: bestMenuOf(st.byIng), byIng: JSON.parse(JSON.stringify(st.byIng || {})),
    vipServed: st.vipServed || 0, specialMatched: st.specialMatched || 0, topped: st.topped || 0,
    spot: S.spot ? S.spot.id : 'alley', regularsServed: st.regularsServed || 0, daliaServed: st.daliaServed || 0,
    upg: Object.assign({}, sim.upg), reason: reason || 'day',
  };
  sim.lastSettle = settle;
  S.simDaySettle = settle;
  if (ui.resetOverFx) ui.resetOverFx();   // 6차: 정산서 위에 서빙 연출이 남지 않게
  // v29: 🏢 2호점 오픈! — 누적 순수익 50,000원 이상 또는 전체 업그레이드 완료
  checkFranchise();
  settle.franchise = !!sim.franchise; settle.franchiseNew = !!S.franchiseNew; settle.franchiseTitle = FRANCHISE_TITLE;
  settle.franchiseBank = FRANCHISE_BANK;
  saveSim();
  S.result = { outcome: 'sim', mode: 'sim', day, money: S.money, elapsed: Math.round(S.elapsed), combo: S.maxCombo,
    stats: S.stats, net, ledger: Object.assign({}, S.ledger), settle, best: S.best };
  checkMissions();   // v18: 정산 화면 전에 미션·칭호 반영
  SFX.sfxSettle();
  if (ui.showOver) ui.showOver(S.result);
  return true;
}
export function buyUpgrade(id) {
  const u = UPGRADES[id];
  if (!u) return false;
  if (S.mode === 'sim' && S.phase !== 'over') { SFX.sfxErr(); say('업그레이드는 영업이 끝난 뒤 정산서에서 구매해요', 'info'); return false; }
  // v11: 알바생은 레벨제(0 → 1 고용 → 2 승급) · v29: 3 매니저 승급
  if (id === 'staff') {
    const cur = Math.max(0, Math.min(STAFF.maxLevel, Math.round(Number(S.sim.staff) || 0)));
    const next = staffNext(cur);
    if (!next) { SFX.sfxErr(); say('이미 ' + (STAFF.levels[STAFF.maxLevel] ? STAFF.levels[STAFF.maxLevel].name : '매니저') + '(' + STAFF.maxLevel + '단계)까지 최고 단계예요', 'info'); return false; }
    if ((S.sim.bank || 0) < next.cost) { SFX.sfxErr(); say('누적 순수익이 부족해요! (' + fmtWon(S.sim.bank || 0) + ' / ' + fmtWon(next.cost) + '원)', 'warn'); return false; }
    S.sim.bank -= next.cost;
    S.sim.staff = next.level;
    S.upgradeLog = S.upgradeLog || [];
    S.upgradeLog.push({ id: 'staff', level: next.level, cost: next.cost, day: S.sim.day, t: Math.round(S.now) });
    saveSim();
    SFX.sfxBuy();
    const msg3 = next.level === 1 ? '🧑‍🍳 서빙 알바를 고용했어요!' : next.level === 2 ? '⚡ 숙련 알바로 승급!' : '👔 매니저로 승급! 도마 생반죽은 매니저가 미리 펴 두고, 1초마다 서빙해요!';
    say(msg3 + ' (' + next.short + ') — 다음 영업일부터 적용', 'gold');
    checkFranchise();
    if (ui.onUpgrade) ui.onUpgrade(id);
    return true;
  }
  // v29: 다단계(plate·press·tray Lv.1~3) · 단일 단계(불리언 true)
  const curLv = upgLv(S.sim.upg, id);
  const next = upgNext(id, curLv);
  if (!next) {
    SFX.sfxErr();
    say('🔧 ' + u.emoji + ' ' + u.name + '은 이미 최고 단계(' + upgMaxLevel(id) + '단계)예요', 'info');
    return false;
  }
  const cost = next.cost;
  if ((S.sim.bank || 0) < cost) { SFX.sfxErr(); say('누적 순수익이 부족해요! (' + fmtWon(S.sim.bank || 0) + ' / ' + fmtWon(cost) + '원)', 'warn'); return false; }
  S.sim.bank -= cost;
  const multi = (u.maxLevel || 1) > 1;
  S.sim.upg[id] = multi ? next.level : true;
  S.upgradeLog = S.upgradeLog || [];
  S.upgradeLog.push({ id, level: next.level, cost, day: S.sim.day, t: Math.round(S.now) });
  saveSim();
  SFX.sfxBuy();
  const nm = next.name || u.name, ds = next.desc || u.desc;
  say('🔧 ' + (next.emoji || u.emoji) + ' ' + nm + (multi && next.level > 1 ? ' Lv.' + next.level : '') + ' 업그레이드 구매! (' + ds + ') — 다음 영업일부터 적용', 'gold');
  if (checkFranchise()) { /* 전체 업그레이드 완료 → 2호점 오픈 */ }
  if (ui.onUpgrade) ui.onUpgrade(id);
  return true;
}
// v29: 🏢 2호점 오픈! 판정 — 누적 순수익 FRANCHISE_BANK 이상 또는 모든 업그레이드 최고 단계
export function checkFranchise() {
  const sim = S.sim || {};
  if (!sim.upg) return false;
  if (sim.franchise) return false;
  const ok = (sim.bank || 0) >= FRANCHISE_BANK || upgAllMaxed(sim.upg, sim.staff || 0);
  if (!ok) return false;
  sim.franchise = true; sim.franchiseAt = Date.now();
  S.franchiseNew = true;
  if (S.stats) S.stats.franchise = (S.stats.franchise || 0) + 1;
  S.titles = Array.isArray(S.titles) ? S.titles : [];
  if (!S.titles.includes(FRANCHISE_ID)) { S.titles.push(FRANCHISE_ID); saveTitles(); }
  S.missionLog = S.missionLog || [];
  S.missionLog.push({ id: FRANCHISE_ID, title: FRANCHISE_TITLE, name: '🏢 2호점 오픈!', newTitle: true, t: Math.round(S.now || 0) });
  if (S.missionLog.length > 40) S.missionLog.shift();
  saveSim();
  say('🏢 2호점 오픈! ' + FRANCHISE_TITLE + ' 칭호를 얻었어요 — 다음은 프랜차이즈 3호점?!', 'gold');
  if (ui.onFranchise) ui.onFranchise();
  return true;
}
function sim0x() {}
export function advanceSimDay() {
  S.sim.day = Math.max(1, (S.sim.day || 1) + 1);
  saveSim();
  return S.sim.day;
}

function judgeLocal(rule, others, my) {
  if (rule === 'coop') {
    const team = others.reduce((t, o) => t + (o.m || 0), my);
    endGame('lose', { rule, reason: 'coopTime', net: my, oppNet: team, teamNet: team, coopTarget: S.coopTarget });
    return;
  }
  let best = null;
  for (const o of others) {
    if (rule === 'survival' && o.alive === false) continue;   // 탈락한 상대는 제외
    if (!best || (o.m || 0) > (best.m || 0)) best = o;
  }
  const oppScore = best ? (best.m || 0) : 0; const who = best ? best.n : '친구';
  const common = { rule, net: my, timeUp: true, oppNet: oppScore, hearts: S.hearts, heartsMax: S.heartsMax, heartLog: (S.heartLog || []).slice() };
  if (best && my === oppScore) endGame('draw', Object.assign({ reason: 'draw' }, common));
  else if (my > oppScore || !best) endGame('win', common);
  else endGame('lose', Object.assign({ reason: 'time', winner: who }, common));
}

function checkTimers(now) {
  if (S.phase !== 'play') return;
  if (S.mode === 'sim' && S.simDay && S.simDay.endsAt && now >= S.simDay.endsAt) { endDay('day'); return; }
  if (S.mode === 'multi') {
    const rule = S.multiRule || 'duel';
    const others = S.others || [];
    const my = syncNet();
    // 시간 종료: 방장이 모두의 최종 점수로 판정한다(연결이 없으면 아래의 내 화면 판정)
    if (S.timeLimit && S.elapsed >= S.timeLimit && net.hostAlive && net.hostAlive()) {
      startJudging('⏱ 시간 종료! 결과 확인 중…', () => judgeLocal(rule, others, my));
      net.timeUp(my);
      return;
    }
    if (rule === 'coop') {
      // 🤝 우리 팀 협동전 — 내 순수익 + 팀원 전원 순수익 = 팀 합산 순수익
      let team = my;
      for (const o of others) team += (o.m || 0);
      S.teamNet = team;
      if (!S.coopWon && S.coopTarget && team >= S.coopTarget) {
        S.coopWon = true;
        endGame('win', { rule, reason: 'coop', coop: true, net: my, oppNet: team, teamNet: team, coopTarget: S.coopTarget });
        if (net.coopDone) net.coopDone();
        return;
      }
      if (S.timeLimit && S.elapsed >= S.timeLimit) {
        endGame('lose', { rule, reason: 'coopTime', net: my, oppNet: team, teamNet: team, coopTarget: S.coopTarget });
      }
      return;
    }
    if (rule === 'race') return;   // 🏁 선착순 레이스 — 시간 제한 없음 (목표 달성 시 addMoney 에서 즉시 우승)
    if (S.timeLimit && S.elapsed >= S.timeLimit) judgeLocal(rule, others, my);
    return;
  }
  if (S.mode === 'ai' && S.timeLimit && S.elapsed >= S.timeLimit) {
    const my = syncNet();
    const oppScore = S.opp ? (S.opp.net ? S.opp.net() : S.opp.money) : 0;
    const who = '🤖 AI 사장님 (' + AI[S.diff].label + ')';
    if (my >= oppScore) endGame('win', { net: my, timeUp: true, oppNet: oppScore });
    else endGame('lose', { reason: 'time', winner: who, net: my, oppNet: oppScore });
  }
}

// ---------- 디버그/테스트 훅에서 쓰는 도우미 ----------
export function debugSetCook(id, v) {
  const it = itemById(id);
  if (!it || (it.stage !== 'front' && it.stage !== 'back')) return false;
  it.cook = clamp(v, 0, 120);
  if (v < GOLD_START) it.readyChimed = false;
  it.warnNext = 0;
  return true;
}
export function debugAddTension(v) { S.tension = clamp(S.tension + v, 0, TENSION_MAX); return S.tension; }
export function debugAward(n) { return addMoney(n); }
export function debugAttackOnOpp(kind) { if (S.opp) { S.opp.receiveAttack(kind, S.now); return true; } return false; }
export function debugFever() { triggerFever(S.now); }
export function debugServe(ci) { return tapCustomer(ci); }
export function debugSetCustomer(slot, type, ing, need, pref, special) {
  // pref: undefined → 기본 없음(테스트 결정론), 'crispy' 또는 null 로 지정 가능
  // v24: special — undefined → 특제 토핑 없음(결정론), 'cinnamon'|'extraHoney'|null 로 지정
  const c = makeCustomer(type || 'normal', ing || 'honey', S.now, pref === undefined ? null : pref, special === undefined ? null : special);
  if (need) { c.need = need; c.qty = need; }
  S.customers[slot] = c;
  S.custPending[slot] = 0;
  if (ui.cancelWalkIn) { try { ui.cancelWalkIn(slot, 'debug'); } catch (e) {} }
  return c;
}
export function debugTapTraySlot(slot) { return tapTraySlot(slot); }
export function debugToggleTopping(id) { return toggleTopping(id); }
// v30: 시나몬 톡톡 디버그 훅
export function debugCinnaTap(via) { return cinnaTap(via || 'debug'); }
export function debugCinnaDrop(target) { return cinnaDrop(target); }
export function debugCinnaState() { return { cinna: Object.assign({}, S.cinna), log: (S.cinnaLog || []).slice(-12) }; }
// v32: 🍯 꿀+ 즉시 토핑 · 쟁반→손님 드래그 서빙 테스트 훅
export function debugHoneyTap(via) { return honeyTap(via || 'debug'); }
export function debugHoneyDrop(target) { return honeyDrop(target); }
export function debugHoneyState() { return { honey: Object.assign({}, S.honey), log: (S.honeyLog || []).slice(-12) }; }
export function debugServeTraySlotTo(ci, slot) { return serveTraySlotTo(ci, slot); }
export function debugSetMoney(n) { S.money = Math.max(0, Math.round(n)); if (net.publishScore) net.publishScore((S.mode === 'ai' || S.mode === 'multi') ? netProfit() : S.money); return S.money; }
// 6차: 테스트 준비용 — 장부를 조정해 실시간 순수익을 n원으로 맞춘다
export function debugSetNet(n) {
  const want = Math.round(Number(n) || 0);
  S.ledger = { gross: 0, tips: 0, ingCost: 0, oilCost: 0, waste: 0, wage: 0 };
  S.ledger.gross = want;
  syncNet(); syncScore();
  return S.net;
}
export function debugLedger() { return { ledger: Object.assign({}, S.ledger), net: netProfit(), money: S.money, sample: S.sample, rep: S.rep }; }
export function debugIgniteFire(nx, ny, cause) { const f = startFire(typeof nx === 'number' ? nx : 0.5, typeof ny === 'number' ? ny : 0.5, S.now, cause || 'oil'); return !!f; }
export function debugSetOilLowMs(v) { S.oilLowMs = Math.max(0, Number(v) || 0); return S.oilLowMs; }
export function debugExtDown(x, y) { S.ext.down = true; S.ext.sprayMs = 0; if (typeof x === 'number') { S.ext.x = x; S.ext.y = y || 0; } return true; }
export function debugExtMove(x, y) { S.ext.x = x; S.ext.y = y; return true; }
export function debugExtUp() { S.ext.down = false; return true; }
export function debugFireInfo() {
  // v7: fireCanvasPos() 는 클라이언트 px — 테스트용 캔버스 로컬 px(px)와 클라이언트(client) 둘 다 돌려준다
  const cl = fireCanvasPos();
  const p = cl && ui.clientToCanvas ? ui.clientToCanvas(cl.x, cl.y) : cl;
  return { active: !!(S.fire && S.fire.active), hp: S.fire ? Math.round(S.fire.hp) : 0, x: S.fire ? S.fire.x : null, y: S.fire ? S.fire.y : null, px: p, client: cl, cause: S.fire ? S.fire.cause : null, sprayMs: Math.round(S.ext.sprayMs || 0), extDown: !!S.ext.down };
}
function canvasClientOf(x, y) {
  if (ui.canvasToClient) return ui.canvasToClient(x, y);
  return null;
}
export function debugSpawnPest(kind) { return !!spawnPest(S.now, kind); }
export function debugPestUntil(ms) { if (S.pest) S.pest.until = S.now + Math.max(0, Number(ms) || 0); return S.pest ? S.pest.until : 0; }
export function debugSpawnGust() { return !!spawnGust(S.now); }
export function debugGustUntil(ms) { if (S.gust) S.gust.until = S.now + Math.max(0, Number(ms) || 0); return S.gust ? S.gust.until : 0; }
export function debugGreet(ci) { return greetCustomer(ci); }
export function debugGreetAll() { return greetAllCustomers(); }
export function debugGiveSample() { return giveSample(); }
export function debugSetSample(v) { S.sample = clamp(Number(v) || 0, 0, SAMPLE_MAX); return S.sample; }
export function debugEndDay(reason) { return endDay(reason || 'debug'); }
export function debugBuyUpgrade(id) { return buyUpgrade(id); }
export function debugAddBank(n) { S.sim.bank = Math.round((S.sim.bank || 0) + (Number(n) || 0)); saveSim(); return S.sim.bank; }
export function debugSetDayRemaining(ms) { if (S.simDay) { S.simDay.endsAt = S.now + Math.max(0, Number(ms) || 0); } return S.simDay ? S.simDay.endsAt : 0; }
export function debugSimReset() { return resetSim(); }
// 혼자 장사 시뮬을 1일차부터 다시 (칭호·자유 연습 기록·이름은 남는다)
export function resetSim() {
  try { localStorage.removeItem('ht-sim-v1'); } catch (e) {}
  S.sim = { day: 1, bank: 0, rep: 0, upg: { plate: false, press: false, oil: false, tray: false, sweet: false, choco: false, icecream: false, stove: false, neon: false, stand: false, double: false, autooil: false }, staff: 0, bestDay: 0, lastSettle: null, franchise: false, franchiseAt: 0 };
  S.franchiseNew = false;
  return true;
}
// ===== v29: 후반 업그레이드 · 6종 메뉴 · 2호점 테스트 훅 =====
export function debugUpgState() {
  const u = S.sim.upg || {};
  return { upg: Object.assign({}, u), lv: { plate: upgLv(u, 'plate'), press: upgLv(u, 'press'), tray: upgLv(u, 'tray') },
    staff: S.sim.staff || 0, bank: S.sim.bank || 0, maxItems: S.maxItems, trayCap: S.trayCap, goldCoat: S.goldCoat || 0,
    patienceMul: S.patienceMul || 1, tipMul: S.tipMul || 1, franchise: !!S.sim.franchise, franchiseNew: !!S.franchiseNew };
}
export function debugSetStaff(v) { S.sim.staff = Math.max(0, Math.min(STAFF.maxLevel, Math.round(Number(v) || 0))); saveSim(); return S.sim.staff; }
export function debugApplyUpgrades() { applyUpgrades(); return { maxItems: S.maxItems, trayCap: S.trayCap, goldCoat: S.goldCoat }; }
export function debugSetBank(n) { S.sim.bank = Math.round(Number(n) || 0); saveSim(); return S.sim.bank; }
export function debugFranchise() { return checkFranchise(); }
export function debugStandNext(ms) { S.standNextAt = S.now + Math.max(0, Number(ms) || 0); return S.standNextAt; }
export function debugDoubleLog() { return (S.doubleLog || []).slice(-6); }
export function debugStandLog() { return (S.standLog || []).slice(-6); }
export function debugAutoOilLog() { return (S.autoOilLog || []).slice(-6); }
export function debugManagerLog() { return (S.managerLog || []).slice(-6); }
export function debugClearItems() {
  S.items = [];
  S.bench.task = null; S.bench.queue = []; S.bench.dough = true; S.bench.refillAt = 0;
  S.bench.shape = newBoardShape();
  return true;
}
export function debugRequestCraft(ing, hole, opts) { return requestCraft(ing || S.fill, hole, opts); }
export function debugTapTub(id) { return tapTub(id); }
export function debugTapBoard(opts) { return tapBoard(opts); }
export function debugExtraFill() { return extraFill(); }
// v34: 속재료 그릇 톡/드래그 · 도마 반죽 버리기 · 스쿱 상태 훅
export function debugTapBowl(via) { return tapBowl(via || 'bowl'); }
export function debugDiscardBoard(via) { return discardBoard(via || 'debug'); }
export function debugScoopState() { const s = S.bench.shape || {}; return { scoopT0: s.scoopT0 || 0, scoopMs: s.scoopMs || 0, scoopIng: s.scoopIng || null, scoopKind: s.scoopKind || null, scoopVia: s.scoopVia || null, scoopDone: !!s.scoopDone, fromBtn: !!s.fromBtn, log: (S.scoopLog || []).slice(-6), lockLog: (S.lockLog || []).slice(-6) }; }
// v34: E2E 하네스용 — 초기 손님 3명을 즉시 채워 예전 테스트 흐름(시작 직후 3명)을 그대로 유지한다(실제 등장 템포는 custInitial 로 검증)
export function debugFillInitialCustomers() {
  if (S.phase !== 'play') return 0;
  let n = 0;
  if (!S.customers[0]) { S.customers[0] = makeCustomer('normal', 'honey', S.now); n++; }
  for (let i = 1; i < CUST_SLOTS; i++) if (!S.customers[i]) { S.customers[i] = makeCustomer(randCustType(), randIng(), S.now); n++; }
  for (let i = 0; i < CUST_SLOTS; i++) {
    S.custPending[i] = 0;
    if (ui.cancelWalkIn) { try { ui.cancelWalkIn(i, 'fill'); } catch (e) {} }
    S.custNextAt[i] = S.now + spawnDelay();
  }
  return n;
}
export function debugSpawnTempo() {
  return { initial: S.custInitial ? Object.assign({}, S.custInitial) : null, custNextAt: (S.custNextAt || []).map((t) => Math.round(t)), now: Math.round(S.now),
    customers: (S.customers || []).map((c) => c ? { type: c.type, ing: c.ing } : null),
    pending: (S.custPending || []).map((t) => Math.round(t)), reentry: reentryPlan(), reentryLast: S.custReentryLast || 0,
    reentryLog: (S.custReentryLog || []).slice(-8), arriveLog: (S.custArriveLog || []).slice(-14) };
}
// v36: 재입장 간격 샘플(디버그) — dev rng 로 실제 spawnDelay() 를 뽑는다
export function debugSpawnDelay() { return spawnDelay(); }
export function debugBoardState() { const s = S.bench.shape || {}; return { step: s.step || 0, ing: s.ing || null, extra: !!s.extra, dough: !!S.bench.dough, task: !!S.bench.task }; }
export function debugPlaceShaped(ing, nx, ny, extra) {
  if (S.phase !== 'play' && S.phase !== 'count') return -1;
  if (S.items.length >= (S.maxItems || MAX_ITEMS)) return -1;
  const spot = (typeof nx === 'number' && typeof ny === 'number') ? findSpotNear(nx, ny) : autoSpot();
  if (!spot) return -1;
  const it = makeItem(ING[ing] ? ing : 'honey', spot.x, spot.y);
  it.shaped = true; it.extra = !!extra;
  S.items.push(it);
  placeDough(it, it.ing, S.now);
  return it.id;
}
export function debugPressDown(id) { return pressDown(id); }
export function debugPressUp(id) { return pressUp(id); }
export function debugSetDough(v) { S.bench.dough = !!v; S.bench.refillAt = 0; S.bench.shape = newBoardShape(); return S.bench.dough; }
export function debugFinishCraft() {
  const t = S.bench.task;
  if (!t) return false;
  updateBench(t.t0 + t.dur + 20);
  return true;
}
export function debugFinishPress(id) {
  const it = itemById(id);
  if (!it || it.stage !== 'press') return false;
  if (!it.pressing) { it.pressing = true; it.pressT0 = S.now - PRESS_AUTO_MS; }
  return finishPress(it, S.now, true);
}
export function debugSetOil(v) {
  S.oil = clamp(v, 0, OIL_MAX);
  if (S.oil >= OIL_LOW) S.oilWarned = false;
  return S.oil;
}
export function debugSetPressOil(v) {
  S.pressOil = clamp(v, 0, PRESS_OIL_MAX);
  return S.pressOil;
}
export function debugPourOil() { return pourOil(); }
// 테스트 준비용: 빚기 연출 없이 원하는 위치(정규화)에 반죽을 바로 올린다
export function debugPlace(ing, nx, ny) {
  if (S.phase !== 'play' && S.phase !== 'count') return -1;
  if (S.items.length >= (S.maxItems || MAX_ITEMS)) return -1;
  const spot = (typeof nx === 'number' && typeof ny === 'number') ? findSpotNear(nx, ny) : autoSpot();
  if (!spot) return -1;
  const it = makeItem(ING[ing] ? ing : 'honey', spot.x, spot.y);
  S.items.push(it);
  placeDough(it, it.ing, S.now);
  return it.id;
}
export function debugSetPos(id, nx, ny) {
  const it = itemById(id);
  if (!it) return false;
  const p = clampPos(nx, ny);
  it.x = p.x; it.y = p.y; it.vx = 0; it.vy = 0;
  return true;
}
export function debugDragTo(id, nx, ny) {
  const it = itemById(id);
  if (!it) return false;
  const from = { x: it.x, y: it.y };
  dragStart(id);
  const steps = 6;
  for (let k = 1; k <= steps; k++) {
    dragMove(id, from.x + (nx - from.x) * k / steps, from.y + (ny - from.y) * k / steps);
    updatePhysics(16);
  }
  dragEnd(id);
  return true;
}
export function debugTapItem(id) { return tapItem(id); }
export function debugTapTray() { return tapTray(); }
export function debugSimEventOfDay(day) { const e = simEventOfDay(day); return e ? { id: e.id, name: e.name, spawnMul: e.spawnMul, saleMul: e.saleMul, tipMul: e.tipMul, gourmetBonusMul: e.gourmetBonusMul, typeW: e.typeW } : null; }
export function debugMenuWeights() { return menuWeights(); }
export function debugTapPlate(nx, ny) { return tapPlate(nx, ny); }
export function debugSetHeatTargets() { return true; }
// v11: 알바생 테스트 훅 — 현재 알바 상태·설정·최근 기록
//  · nextAt 을 당기고 싶으면 debugStaffNow() 로 쿨타임을 지금으로 맞춘다
//  · setSpeed(f) 로 intervalMs 배율을 낮춰 테스트 시간을 줄일 수 있다(기본 1)
export function debugStaffInfo() {
  const st = S.staff || null;
  const info = st ? staffInfo(st.level) : null;
  return {
    level: st ? st.level : 0, name: info ? info.name : '', wage: staffWage(st ? st.level : 0),
    intervalMs: info ? info.intervalMs * (S.staffSpeedMul || 1) : 0, greet: info ? !!info.greet : false,
    served: st ? st.served : 0, greeted: st ? st.greeted : 0, nextAt: st ? Math.round(st.nextAt || 0) : 0,
    lastAt: st ? Math.round(st.lastAt || 0) : 0, busyUntil: st ? Math.round(st.busyUntil || 0) : 0, lastType: st ? st.lastType : '', lastQuote: st ? st.lastQuote : '',
    lastCi: st ? st.lastCi : -1, lastIng: st ? st.lastIng : null, speedMul: S.staffSpeedMul || 1,
    stats: { staffServed: S.stats ? (S.stats.staffServed || 0) : 0, staffGreets: S.stats ? (S.stats.staffGreets || 0) : 0 },
    log: (S.staffLog || []).slice(-8),
  };
}
export function debugStaffReady() { if (S.staff) { S.staff.nextAt = 0; return true; } return false; }
export function debugStaffSpeed(mul) { S.staffSpeedMul = Math.max(0.02, Number(mul) || 1); return S.staffSpeedMul; }
