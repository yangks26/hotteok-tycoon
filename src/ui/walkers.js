// v36: 창밖 골목 행인(3D Walkers) + 관심 → 자연스러운 방문 시뮬레이션
//  · 카운터 뒤 눈 내리는 골목(z≈-2.96~-3.28)을 배경 행인 3~5명이 좌우로 지나다닌다(걷기 바운스·팔다리 스윙·진행 방향 회전).
//  · 가게 앞을 지날 때 일부는 잠깐 멈춰 고개를 돌리며 힐끗(👀 호떡?) 보고 그냥 계속 걷는다.
//  · 엔진이 빈 슬롯의 도착 예정 시각(CUST_WALKER_LEAD_MS 전)을 알려오면(request) 화면 안 행인 1명이
//    가게 앞에 멈춰 관심(! 호떡!)을 보인 뒤 → 빈 슬롯까지 걸어가 arriveCustomer(slot) 로 주문 손님이 된다.
//  · 배경 행인 수·관심 확률은 장사 자리(spawnMul)·이벤트(spawnMul)·피버·시뮬 일차에 따라 달라진다.
import {
  CUST_SLOTS, WALKER_MAX, WALKER_Z_MIN, WALKER_Z_MAX, WALKER_SPEED_MIN, WALKER_SPEED_MAX,
  WALKER_INTEREST_Z, WALKER_MIN_DWELL_MS, WALKER_MAX_DWELL_MS, clamp, rnd,
} from '../config.js';
import { S, ui } from '../state.js';
import { LAYOUT } from './world3d.js';

const WALK_YAW = Math.PI / 2;          // 모델은 +z 를 바라본다 → +x(오른쪽)로 걸으려면 yaw = +π/2
const GLANCE_X = 0.55;                  // 가게 앞(중앙)을 지날 때 힐끗 확률 판정
const GLANCE_MS = [420, 680];
const HINT_VISIT = '❗ 호떡!';
const HINT_GLANCE = '👀 호떡?';

let pool = [];            // THREE.Group 풀 (world3d.makeWalker)
let walkers = [];         // 상태 객체
let ready = false;
let initDone = false;
let view = null;          // { W, H, project(x,y,z), world }
let screenHalf = 1.9;     // 화면(스테이지) 안 보이는 반폭(m) — z 기준
let density = { dens: 1, target: 3, glanceRate: 0.16, speedK: 1, fever: false };
let counts = { spawned: 0, glances: 0, visits: 0, completed: 0, arrivals: 0, cancels: 0 };
let interestLog = [];
let arrivalLog = [];
let cancelLog = [];
let lastInterest = null;
let nextStrollAt = 0;
let nextDir = 1;

function pushLog(arr, rec, max) { arr.push(rec); if (arr.length > (max || 40)) arr.shift(); }

function initPool(world) {
  pool = (world && world.walkers) || [];
  walkers = [];
  for (let i = 0; i < pool.length && i < WALKER_MAX; i++) {
    const g = pool[i];
    const ud = g.userData || {};
    const parts = ud.parts || {};
    walkers.push({
      i, g, parts, height: ud.height || 1.56, scaleK: (g.scale && g.scale.x) || 1,
      active: false, role: 'stroll', state: 'off', slot: -1,
      x: 0, z: -3.1, lane: -3.1, dir: 1, speed: 0.8, baseSpeed: 0.8, phase: Math.random() * 6.28,
      yaw: WALK_YAW, headYaw: 0, headPitch: 0,
      stateT0: 0, stateDur: 0, x0: 0, z0: 0, x1: 0, z1: 0,
      deadlineAt: 0, dwellMs: 0, slotMs: 0, travelMs: 0, speedTravel: 0, speedSlot: 0,
      interestPoint: null, slotPoint: null, hint: '', hintKind: '',
      glanceChecked: false, glanceCount: 0, seed: Math.random() * 10,
      legSwing: 0, armSwing: 0, bob: 0, respawnAt: 0, stateLog: [],
    });
    g.visible = false;
  }
  ready = walkers.length > 0;
}

// 화면 밖(창틀·스테이지 경계)까지 포함한 보이는 반폭(m)
function screenHalfAt(z) {
  if (!view || !view.project) return 1.9;
  const p0 = view.project(0, 0.9, z), p1 = view.project(1, 0.9, z);
  const pxPerM = Math.abs(p1.x - p0.x);
  return pxPerM > 2 ? (view.W / 2) / pxPerM : 1.9;
}
// 트럭 창문 열린 폭(±1.32, z=-1.02)을 통과해 z 깊이에서 보이는 반폭(m)
function winHalfAt(z) {
  const camZ = LAYOUT.camPos[2], winZ = -1.02, winHalf = 1.32;
  return winHalf * (camZ - z) / (camZ - winZ);
}
function halfAt(z) {
  // 화면 반폭은 깊이 z 마다(가까우면 좁고 멀면 넓다) 직접 투영해 구한다 — 깊이 다른 행인이 화면 밖으로 걸어 나가는 것 방지
  const sh = screenHalfAt(z);
  return Math.max(0.9, Math.min(sh, winHalfAt(z)) - 0.08);
}

function computeDensity(now) {
  const fever = S.phase === 'play' && now < (S.feverUntil || 0);
  const ev = (S.simEvent && S.simEvent.spawnMul) ? S.simEvent.spawnMul : 1;
  const sp = (S.spot && S.spot.spawnMul) ? S.spot.spawnMul : 1;
  let dens = 1 / clamp(ev * sp, 0.45, 2.0);
  if (fever) dens += 0.35;
  if (S.mode === 'sim' && S.sim) dens *= 1 + Math.min(0.18, 0.03 * ((S.sim.day || 1) - 1));
  const target = clamp(Math.round(3 + (dens - 1) * 3), 3, 5);
  const glanceRate = clamp(0.16 * dens, 0.08, 0.55);
  const speedK = clamp(0.88 + 0.14 * dens, 0.85, 1.2);
  return { dens: +dens.toFixed(3), target, glanceRate: +glanceRate.toFixed(3), speedK: +speedK.toFixed(3), fever };
}

function resetWalker(w, now) {
  w.active = false; w.role = 'stroll'; w.state = 'off'; w.slot = -1;
  w.hint = ''; w.hintKind = ''; w.stateDur = 0; w.deadlineAt = 0;
  w.glanceChecked = false; w.legSwing = 0; w.armSwing = 0; w.bob = 0;
  w.stateLog = [];
  if (w.g) w.g.visible = false;
}

// 게임 시작 시 호출 — 배경 행인을 현재 화면 폭에 맞춰 자연스럽게 배치한다
export function reset(now) {
  counts = { spawned: 0, glances: 0, visits: 0, completed: 0, arrivals: 0, cancels: 0 };
  interestLog = []; arrivalLog = []; cancelLog = []; lastInterest = null;
  nextStrollAt = now || 0; nextDir = 1; initDone = false;
  for (const w of walkers) resetWalker(w, now || 0);
  if (ready) spawnInitial(now || 0);
}

function spawnInitial(now) {
  const n = density.target;
  const half = halfAt(-3.12);
  for (let j = 0; j < n && j < walkers.length; j++) {
    const w = walkers[j];
    const u = n <= 1 ? 0 : (j / (n - 1)) * 2 - 1;           // -1 .. +1
    const x = u * half * 0.72 + rnd(-0.10, 0.10) * half;
    const dir = (j % 2 === 0) ? 1 : -1;                      // 0번은 가게 중앙을 향해 오른쪽으로
    activateStroller(w, now, { dir, x });
  }
  initDone = true;
  nextStrollAt = now + rnd(500, 1200);
}

function pickInactive() {
  for (const w of walkers) if (!w.active) return w;
  return null;
}

function activateStroller(w, now, opts) {
  opts = opts || {};
  let dir = opts.dir;
  if (!dir) { nextDir = -nextDir; dir = nextDir; }
  const lane = clamp(rnd(WALKER_Z_MIN, WALKER_Z_MAX), WALKER_Z_MIN, WALKER_Z_MAX);
  w.active = true; w.role = 'stroll'; w.state = 'walk'; w.slot = -1;
  w.dir = dir; w.lane = lane; w.z = lane;
  w.baseSpeed = rnd(WALKER_SPEED_MIN, WALKER_SPEED_MAX);
  w.speed = w.baseSpeed * density.speedK;
  w.phase = Math.random() * Math.PI * 2;
  w.glanceChecked = false; w.hint = ''; w.hintKind = '';
  w.stateT0 = now; w.stateDur = 0; w.deadlineAt = 0;
  w.stateLog = [{ s: 'walk', t: Math.round(now) }];
  if (typeof opts.x === 'number') w.x = opts.x;
  else {
    const half = halfAt(lane);
    w.x = -dir * (half + 0.26);   // 화면 밖에서 걸어 들어온다
  }
  w.yaw = dir > 0 ? WALK_YAW : -WALK_YAW; w.headYaw = 0; w.headPitch = 0;
  counts.spawned++;
  w.g.visible = true;
}

function setState(w, state, now) {
  w.state = state; w.stateT0 = now;
  w.stateLog.push({ s: state, t: Math.round(now) });
  if (w.stateLog.length > 12) w.stateLog.shift();
}

function beginGlance(w, now, ms) {
  w.glanceChecked = true; w.glanceCount++;
  setState(w, 'glance', now);
  w.stateDur = Math.round(Number(ms) || rnd(GLANCE_MS[0], GLANCE_MS[1]));
  w.hint = HINT_GLANCE; w.hintKind = 'glance';
  w.glanceFromX = w.x;
  counts.glances++;
  lastInterest = { kind: 'glance', i: w.i, slot: -1, t: Math.round(now), durMs: w.stateDur, x: +w.x.toFixed(2), z: +w.z.toFixed(2) };
  pushLog(interestLog, lastInterest, 40);
}

// 엔진(ui.requestWalkIn) 이 빈 슬롯의 도착 예정을 알려온다 — 화면 안 행인 1명을 관심→방문객으로 지명
//  opts.dwellMs: 관심 표시 정지 시간 수동 지정(스크린샷·프로브용 촬영 여유)
export function request(slot, remainMs, now, opts) {
  if (!ready || !view) return false;
  if (S.phase !== 'play') return false;
  if (!(slot >= 0 && slot < CUST_SLOTS)) return false;
  const remain = clamp(Math.round(Number(remainMs) || 1500), 350, 6000);
  const slotX = (LAYOUT.custX && typeof LAYOUT.custX[slot] === 'number') ? LAYOUT.custX[slot] : 0;
  const ipt = { x: slotX * 0.9, z: WALKER_INTEREST_Z };
  const slotPt = { x: slotX, z: LAYOUT.custZ };

  // 후보 — 화면 안을 걷고 있는 산책 행인 중 관심 지점까지 가깝고 가게 쪽으로 걷는 사람 우선
  let best = null, bestScore = Infinity;
  for (const w of walkers) {
    if (!w.active || w.role !== 'stroll') continue;
    if (w.state !== 'walk' && w.state !== 'glance') continue;
    if (w.slot >= 0) continue;
    const half = halfAt(w.z);
    if (Math.abs(w.x) > half - 0.04) continue;
    const d = Math.hypot(w.x - ipt.x, w.z - ipt.z);
    const toward = (w.dir * (ipt.x - w.x) >= 0) ? 0 : 0.22;     // 반대 방향이면 살짝 감점
    const score = d + toward + (w.state === 'glance' ? 0.25 : 0);
    if (score < bestScore) { bestScore = score; best = w; }
  }
  if (!best) {
    // 화면 안 후보가 없으면 — 슬롯 쪽 가장자리에서 새 행인을 불러들인다(방문객)
    const cand = pickInactive();
    if (!cand) return false;
    const half = Math.min(screenHalf || 1.9, winHalfAt(-3.05));
    const side = slotX >= 0 ? 1 : -1;
    if (!cand.active) activateStroller(cand, now, { dir: side >= 0 ? -1 : 1, x: side * (half + 0.20) });
    best = cand;
  }

  // 타이밍 배분: remainMs 안에 [걸어가기 → 관심 표시(멈춤) → 슬롯까지] 가 끝나도록 자동 압축
  //  · 헤드리스 저프레임에서도 예정 시각 전에 도착하도록 safety 여유를 두고, 단계 전환 오버슈트를 흡수한다
  const dTravel = Math.hypot(best.x - ipt.x, best.z - ipt.z);
  const dSlot = Math.hypot(slotPt.x - ipt.x, slotPt.z - ipt.z);
  const safety = clamp(Math.round(remain * 0.24), 180, 380);
  const budget = Math.max(300, remain - safety);
  let dwellMs = clamp(Math.round(budget * 0.28), 200, WALKER_MAX_DWELL_MS);
  if (opts && opts.dwellMs) dwellMs = clamp(Math.round(opts.dwellMs), 200, Math.max(200, budget - 520));
  const slotMs = clamp(Math.round(budget * 0.22), 180, 420);
  const travelMs = Math.max(100, budget - dwellMs - slotMs);
  const speedTravel = clamp(dTravel / Math.max(0.10, travelMs / 1000), 0.55, 3.8);
  const speedSlot = clamp(dSlot / Math.max(0.10, slotMs / 1000), 0.6, 3.2);

  best.role = 'visitor'; best.slot = slot; best.deadlineAt = now + remain;
  best.interestPoint = ipt; best.slotPoint = slotPt;
  best.x0 = best.x; best.z0 = best.z; best.x1 = ipt.x; best.z1 = ipt.z;
  best.dwellMs = dwellMs; best.slotMs = slotMs; best.travelMs = travelMs;
  best.travelT0 = now; best.speedTravel = +speedTravel.toFixed(2); best.speedSlot = +speedSlot.toFixed(2);
  best.hint = ''; best.hintKind = ''; best.glanceChecked = true;
  best.requestedAt = now;
  setState(best, 'to_interest', now);
  best.stateDur = travelMs;
  counts.visits++;
  return true;
}

// 도착 예정 시각이 다 되어 엔진이 직접 입장시킬 때 — 방문 예약을 거둬들이고 그 행인은 다시 산책으로
export function cancel(slot, why, now) {
  let n = 0;
  for (const w of walkers) {
    if (!w.active || w.role !== 'visitor' || w.slot !== slot) continue;
    revertToStroll(w, now, why || 'cancel');
    n++;
  }
  if (n) counts.cancels++;
  return n > 0;
}

function revertToStroll(w, now, why) {
  pushLog(cancelLog, { i: w.i, slot: w.slot, why: why || '', t: Math.round(now), state: w.state }, 24);
  w.role = 'stroll'; w.slot = -1; w.deadlineAt = 0; w.hint = ''; w.hintKind = '';
  w.stateDur = 0;
  w.z = w.lane;   // 방문객이 슬롯 앞(손님 줄)에 있다면 다시 골목 통행 깊이로 복귀
  setState(w, 'walk', now);
  // 방향은 화면 중앙에서 먼 쪽으로 — 화면 밖으로 이어 걸어간다
  if (Math.abs(w.x) > halfAt(w.z) - 0.1) w.dir = w.x >= 0 ? 1 : -1;
}

function updateWalker(w, now, dt, dtSec) {
  const P = w.parts;
  let moving = false, stride = 1, yawT = w.dir > 0 ? WALK_YAW : -WALK_YAW;
  let headYawT = Math.sin(now / 900 + w.seed) * 0.08, headPitchT = 0;

  if (w.state === 'walk') {
    w.x += w.dir * w.speed * dtSec;
    moving = true; stride = clamp(w.speed / 0.8, 0.6, 1.8);
    // 가게 앞을 지날 때 한 번 힐끗(👀) — 관심 확률은 밀도(장사 자리·이벤트·피버)에 따라 달라진다
    if (w.role === 'stroll' && !w.glanceChecked && Math.abs(w.x) <= GLANCE_X && S.phase === 'play') {
      w.glanceChecked = true;
      if (Math.random() < density.glanceRate) beginGlance(w, now);
    }
    // 화면(창문) 밖으로 나가면 같은 프레임에 반대판에서 새 산책 행인으로 교대(배경 인원 3~5명 유지)
    if (w.dir * w.x > halfAt(w.z) + 0.30) {
      resetWalker(w, now);
      const nw = pickInactive();
      if (nw) activateStroller(nw, now);
      nextStrollAt = now;
      return;
    }
  } else if (w.state === 'glance') {
    const k = clamp((now - w.stateT0) / Math.max(1, w.stateDur), 0, 1);
    w.x = (w.glanceFromX !== undefined ? w.glanceFromX : w.x) + w.dir * 0.04 * k;   // 거의 제자리
    yawT = clamp(-w.x * 0.40, -0.55, 0.55);
    headYawT = Math.sin((now - w.stateT0) / 115) * 0.34;
    headPitchT = -0.10;
    if (k >= 1) {
      w.hint = ''; w.hintKind = '';
      setState(w, 'walk', now);
    }
  } else if (w.state === 'to_interest') {
    const k = clamp((now - w.stateT0) / Math.max(1, w.stateDur), 0, 1);
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    w.x = w.x0 + (w.x1 - w.x0) * e;
    w.z = w.z0 + (w.z1 - w.z0) * e;
    moving = true; stride = clamp(w.speedTravel / 0.9, 1.0, 2.6);
    const dx = w.x1 - w.x0, dz = w.z1 - w.z0;
    if (Math.hypot(dx, dz) > 0.02) yawT = Math.atan2(dx, dz);
    if (k >= 1) {
      // 가게 앞 도착 → 잠깐 멈춰 고개를 돌리며 관심 표시
      //  · 프레임이 느린 환경(라이브 헤드리스)에서도 단계 전환이 밀리지 않게 초과 시간을 다음 단계로 넘긴다
      const over = Math.max(0, now - (w.stateT0 + w.stateDur));
      w.x = w.x1; w.z = w.z1;
      w.state = 'interest'; w.stateT0 = now - over;
      w.stateLog.push({ s: 'interest', t: Math.round(w.stateT0) });
      if (w.stateLog.length > 12) w.stateLog.shift();
      w.stateDur = w.dwellMs || 380;
      w.hint = HINT_VISIT; w.hintKind = 'visit';
      lastInterest = { kind: 'visit', i: w.i, slot: w.slot, t: Math.round(w.stateT0), durMs: Math.round(w.stateDur), x: +w.x.toFixed(2), z: +w.z.toFixed(2) };
      pushLog(interestLog, lastInterest, 40);
    }
  } else if (w.state === 'interest') {
    const k = clamp((now - w.stateT0) / Math.max(1, w.stateDur), 0, 1);
    const sp = w.slotPoint || { x: w.x, z: -2.15 };
    yawT = clamp(Math.atan2(sp.x - w.x, sp.z - w.z), -0.75, 0.75);
    headYawT = Math.sin((now - w.stateT0) / 130) * 0.44;
    headPitchT = -0.06 + Math.sin(now / 210) * 0.05;
    if (k >= 1) {
      // 빈 슬롯까지 걸어간다
      const over = Math.max(0, now - (w.stateT0 + w.stateDur));
      w.x0 = w.x; w.z0 = w.z; w.x1 = sp.x; w.z1 = sp.z;
      w.hint = ''; w.hintKind = '';
      w.state = 'to_slot'; w.stateT0 = now - over;
      w.stateLog.push({ s: 'to_slot', t: Math.round(w.stateT0) });
      if (w.stateLog.length > 12) w.stateLog.shift();
      w.stateDur = w.slotMs || 300;
    }
  } else if (w.state === 'to_slot') {
    const k = clamp((now - w.stateT0) / Math.max(1, w.stateDur), 0, 1);
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    w.x = w.x0 + (w.x1 - w.x0) * e;
    w.z = w.z0 + (w.z1 - w.z0) * e;
    moving = true; stride = clamp(w.speedSlot / 0.9, 1.0, 2.4);
    const dx = w.x1 - w.x0, dz = w.z1 - w.z0;
    if (Math.hypot(dx, dz) > 0.02) yawT = Math.atan2(dx, dz);
    if (k >= 1) {
      w.x = w.x1; w.z = w.z1;
      const slot = w.slot;
      const leadMs = Math.round(now - (w.requestedAt || now));
      let ok = false;
      if (ui.arriveCustomer) { try { ok = !!ui.arriveCustomer(slot, 'walker'); } catch (e) { ok = false; } }
      const rec = { type: 'arrive', i: w.i, slot, t: Math.round(now), ok, leadMs, dwellMs: Math.round(w.dwellMs || 0), slotMs: Math.round(w.slotMs || 0), travelMs: Math.round(w.travelMs || 0), speedTravel: w.speedTravel, speedSlot: w.speedSlot };
      pushLog(arrivalLog, rec, 24);
      if (ok) {
        counts.completed++; counts.arrivals++;
        resetWalker(w, now);          // 손님으로 넘어갔으므로 행인은 슬롯에서 사라진다
        return;
      }
      revertToStroll(w, now, 'slot-taken');
    }
  }

  // ---- 변환·자세 ----
  if (moving) {
    w.phase += dtSec * Math.PI * 2 * (0.82 + w.speed * 0.85) * (0.65 + 0.35 * stride);
    const s = Math.sin(w.phase);
    const amp = clamp(0.50 * stride, 0.35, 0.80);
    if (P.legs && P.legs[0]) P.legs[0].pivot.rotation.x = s * amp;
    if (P.legs && P.legs[1]) P.legs[1].pivot.rotation.x = -s * amp;
    if (P.arms && P.arms[0]) P.arms[0].pivot.rotation.x = -s * amp * 0.72;
    if (P.arms && P.arms[1]) P.arms[1].pivot.rotation.x = s * amp * 0.72;
    w.legSwing = +(s * amp).toFixed(3); w.armSwing = +(-s * amp * 0.72).toFixed(3);
    w.bob = +(Math.abs(Math.sin(w.phase)) * 0.034).toFixed(3);
  } else {
    const kk = Math.min(1, dt / 110);
    if (P.legs) for (const l of P.legs) l.pivot.rotation.x += (0 - l.pivot.rotation.x) * kk;
    if (P.arms) for (const a of P.arms) a.pivot.rotation.x += (0 - a.pivot.rotation.x) * kk;
    w.legSwing = +(w.legSwing * (1 - kk)).toFixed(3); w.armSwing = +(w.armSwing * (1 - kk)).toFixed(3);
    w.bob = +(Math.sin(now / 640 + w.seed) * 0.008).toFixed(3);
  }
  // 몸 돌리기(걸음 방향 ↔ 가게 쪽) · 고개 돌리기
  const kt = Math.min(1, dt / 115);
  let dyaw = yawT - w.yaw;
  while (dyaw > Math.PI) dyaw -= Math.PI * 2;
  while (dyaw < -Math.PI) dyaw += Math.PI * 2;
  w.yaw += dyaw * Math.min(1, kt * (w.state === 'walk' ? 1.6 : 1.15));
  w.headYaw += (headYawT - w.headYaw) * Math.min(1, dt / 95);
  w.headPitch += (headPitchT - w.headPitch) * Math.min(1, dt / 130);

  w.g.position.set(w.x, LAYOUT.groundY + w.bob, w.z);
  w.g.rotation.y = w.yaw;
  w.g.rotation.z = moving ? Math.sin(w.phase) * 0.022 : 0;
  if (P.head) { P.head.rotation.y = w.headYaw; P.head.rotation.x = w.headPitch; }
}

export function update(now, dt, env) {
  if (!env || !env.world) { ready = false; return; }
  if (!initDone || walkers.length === 0) {
    if (!walkers.length) initPool(env.world);
    if (!ready) return;
  }
  view = env;
  screenHalf = screenHalfAt(-3.12);
  density = computeDensity(now);
  if (!initDone) { spawnInitial(now); }
  if (S.phase !== 'play' && S.phase !== 'count') {
    for (const w of walkers) if (w.active && w.role === 'visitor') revertToStroll(w, now, 'phase');
  }

  // 배경 산책 인원 유지(목표 3~5명) — 화면 밖으로 나간 행인은 잠시 뒤 반대편에서 다시 들어온다
  let strolling = 0;
  for (const w of walkers) if (w.active && w.role === 'stroll') strolling++;
  const dtMs = Math.min(120, Math.max(0, dt || 0));
  if (strolling < density.target && now >= nextStrollAt) {
    const w = pickInactive();
    if (w) { activateStroller(w, now); nextStrollAt = now + rnd(280, 820) / Math.max(0.8, density.speedK); }
  } else if (strolling >= density.target) {
    nextStrollAt = Math.max(nextStrollAt, now + 120);
  }
  for (const w of walkers) {
    if (!w.active) continue;
    updateWalker(w, now, dtMs, Math.min(0.05, dtMs / 1000));
  }
}

// 2D 오버레이용 관심 표시 목록 — render.drawOverlay 가 머리 위에 말풍선 칩으로 그린다
export function hints(now) {
  const out = [];
  for (const w of walkers) {
    if (!w.active || !w.hint || !w.hintKind) continue;
    if (w.state !== 'interest' && w.state !== 'glance') continue;
    const t = now - w.stateT0, dur = Math.max(1, w.stateDur);
    const a = clamp(Math.min(t / 110, (dur - t) / 110), 0, 1);
    out.push({ i: w.i, kind: w.hintKind, text: w.hint, wx: w.x, wy: LAYOUT.groundY + w.height + 0.12 + w.bob, wz: w.z, alpha: +a.toFixed(2), t: Math.round(t), durMs: Math.round(dur), slot: w.slot });
  }
  return out;
}

export function readyState() { return ready && initDone; }
export function viewerHalf() { return screenHalf; }

// ---- 디버그/테스트 훅 ----
export function forceGlance(idx, now, ms) {
  if (!ready) return false;
  let w = walkers.find((x) => x.i === idx && x.active && x.role === 'stroll');
  if (!w) {
    w = walkers.find((x) => x.active && x.role === 'stroll' && Math.abs(x.x) < halfAt(x.z));
    if (!w) { w = pickInactive(); if (w) activateStroller(w, now, { dir: 1, x: 0 }); }
  }
  if (!w) return false;
  beginGlance(w, now, ms);
  return true;
}

// 테스트·스크린샷용: 관심 표시 정지 시간을 길게 잡은 방문 연출을 직접 시작(엔진 예약 없이 화면 확인용)
export function forceVisit(slot, dwellMs, now) {
  return request(slot, 5200, now, { dwellMs: dwellMs || 3600 });
}

export function debug(now) {
  const act = walkers.filter((w) => w.active);
  return {
    ready: ready && initDone, density, half: +halfAt(-3.12).toFixed(2), screenHalf: +screenHalf.toFixed(2), counts,
    active: act.length,
    strollers: act.filter((w) => w.role === 'stroll').length,
    visitors: act.filter((w) => w.role === 'visitor').length,
    onScreen: act.filter((w) => Math.abs(w.x) < halfAt(w.z)).length,
    walkers: act.map((w) => ({
      i: w.i, role: w.role, state: w.state, x: +w.x.toFixed(3), z: +w.z.toFixed(3), lane: +w.lane.toFixed(3), dir: w.dir,
      onScreen: Math.abs(w.x) < halfAt(w.z), visible: !!w.g.visible, height: w.height, scaleK: +w.scaleK.toFixed(2),
      yaw: +w.yaw.toFixed(3), headYaw: +w.headYaw.toFixed(3), headPitch: +w.headPitch.toFixed(3),
      legSwing: w.legSwing, armSwing: w.armSwing, bob: w.bob, phase: +w.phase.toFixed(2), speed: +w.speed.toFixed(2),
      slot: w.slot, hint: w.hint, hintKind: w.hintKind, stateT: w.active ? Math.round(now - w.stateT0) : 0, stateDur: Math.round(w.stateDur),
      deadlineAt: Math.round(w.deadlineAt), requestedAt: Math.round(w.requestedAt || 0), stateLog: w.stateLog.slice(-6),
    })),
    totalActiveIncludingOffscreen: walkers.filter((w) => w.active).length,
    poolSize: walkers.length,
    lastInterest, interestLog: interestLog.slice(-12), arrivalLog: arrivalLog.slice(-12), cancelLog: cancelLog.slice(-8),
    hints: hints(now),
  };
}
