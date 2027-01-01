// 호떡 타이쿤 — 전역 상태
import { LS_KEY, LS_CFG, LS_NAME, LS_SIM, LS_TITLES, lsGet, lsSet, ING, TARGET, MAX_ITEMS, TRAY_CAP, UPGRADE_ORDER, upgLv, STAFF } from './config.js';

export const S = {
  screen: 'lobby',              // lobby | room | game
  cfg: { snd: true, bgm: false, vol: 80 },
  name: '',
  uid: '',
  mode: 'solo',                 // solo(자유 연습) | sim(혼자 장사 시뮬) | ai | multi
  diff: 'easy',
  running: false,
  endless: false,               // 혼자 연습: 목표 달성 뒤 계속 굽기
  timeLimit: 0,                 // 6차: sim=하루 영업(90초), ai/multi=제한 시간(120초), solo=0
  netTarget: 0,                 // 6차: AI·멀티 목표 순수익
  maxItems: MAX_ITEMS,          // 6차: 넓은 철판 업그레이드(8→10)
  upg: { plate: false, press: false, oil: false, tray: false, sweet: false, choco: false, icecream: false, stove: false, neon: false, stand: false, double: false, autooil: false },   // 6차: 이번 판에 적용된 업그레이드 (v10: sweet = 고구마 호떡 메뉴 · v29: 후반 업그레이드 추가 · plate/press/tray 는 Lv.1~3 숫자 또는 false)
  ledger: { gross: 0, tips: 0, ingCost: 0, oilCost: 0, waste: 0, wage: 0 },  // 6차: 순수익 장부 (v11: wage = 알바 일당)
  net: 0,                       // 6차: 실시간 순수익(매출−원가−폐기+팁−알바 일당)
  rep: 0,                       // 6차: 평판 포인트
  sim: { day: 1, bank: 0, rep: 0, upg: { plate: false, press: false, oil: false, tray: false, sweet: false, choco: false, icecream: false, stove: false, neon: false, stand: false, double: false, autooil: false }, staff: 0, bestDay: 0, lastSettle: null, franchise: false, franchiseAt: 0 },
  simDay: null,                 // 6차: 현재 영업일 { day, endsAt }
  simEvent: null,               // v10: 현재 영업일 이벤트 (SIM_EVENTS 항목 | null)
  trayTapLog: [],               // v10: 3D 보온 쟁반 탭 기록 [{type:'serve'|'miss', ci?, ing?, t}]
  staff: null,                  // v11: 알바생 상태 { level, nextAt, served, greeted, busyUntil, lastType, lastQuote, ... }
  staffLog: [],                 // v11: 알바 서빙·인사 기록 [{ type:'serve'|'greet', ci, ing?, quote, amount?, t }]
  fire: null,                   // 6차: 철판 화재 { active, x, y, hp, ... }
  fireLog: [],
  ext: { down: false, x: 0, y: 0, sprayMs: 0 },   // 6차: 소화기 분사 상태(캔버스 px)
  pest: null,                   // 6차: 길고양이/비둘기 { kind, t0, until, caught }
  pestLog: [],
  gust: null,                   // 6차: 찬바람 돌풍 { t0, until, closed }
  gustLog: [],
  greetLog: [],                 // 6차: 손님 인사 기록 [{ci, text, ext, t}]
  lastGreet: null,
  sample: 0,                    // 6차: 시식 게이지(0~100)
  sampleLog: [],
  sampleHit: 0,                 // 6차: 멀티에서 상대 시식에 손님을 뺏긴 횟수
  now: 0,
  t0: 0,
  elapsed: 0,
  money: 0,
  target: TARGET,
  items: [],                    // 4차: 자유 철판 위 반죽들 [{id, ing, stage, x, y, cook, ...}] (옛 holes[0..5] 폐기)
  itemSeq: 0,
  reserved: [],                 // (사용 안 함 — 빚는 중 반죽은 items 안 stage:'reserved')
  dragLog: [],                  // 4차: 반죽 밀기(드래그) 기록 [{type:'end', item, from, to, dist, angle, t}]
  tray: [],                     // 보온 쟁반 [{ing, perfect, at}]
  trayCap: 8,
  customers: [],                // 슬롯 3개: 손님 객체 또는 null
  custNextAt: [0, 0, 0],
  // v36: 빈 슬롯에 행인이 관심을 보이고 걸어오는 방문 파이프라인
  custPending: [0, 0, 0],       // 슬롯별 방문 예약 시각(0 = 없음) — 이 시각 전에 행인이 슬롯까지 걸어와 arriveCustomer 로 입장
  custArriveLog: [],            // 방문 요청·도착 기록 [{type:'request'|'arrive'|'deadline', slot, t, at?, lead?, via?}]
  custReentryLog: [],           // 손님이 떠난 뒤 다음 손님 재입장 간격 기록 [{reason, slot, delay, at, t, mode}]
  custReentryLast: 0,           // 마지막 spawnDelay() 값(디버그)
  custLeave: [null, null, null],// 슬롯별 마지막 퇴장 사유 {reason:'served'|'expired'|'stolen'|'replaced', id, at}
  custSeq: 0,
  fill: 'honey',
  bench: { dough: true, refillAt: 0, task: null, queue: [], nextTaskId: 0, shape: { step: 0, ing: null, extra: false, t0: 0, changeT: 0, extraAt: 0 } },   // 2차: 도마·재료통 작업대 · v25: 도마 직접 빚기 3단계 shape
  craftLog: [],                 // 2차: 빚기 손 연출 로그 [{type, ing, item, t}]
  pressLog: [],                 // 2차: 누르개 압착 로그 [{item, quality, heldMs}]
  serveFxLog: [],               // 2차: 포장·정산 연출 로그
  // 3차: 트럭 통철판 기름 · 기름 붓기
  oil: 100,                     // 0~100 (시작 시 넉넉)
  oilMax: 100,
  oilBonusUntil: 0,             // 기름을 부은 뒤 바삭 보너스 종료 시각
  oilLastPourAt: -99999,
  oilWave: { t0: -99999, x: 0, y: 0 },
  oilLog: [],                   // [{t, before, after, bonusUntil}]
  pressOil: 100,                // 5차: 누르개 기름 코팅(0~100) — 압착할수록 마르고 기름을 부으면 다시 젖는다
  reactLog: [],                 // 5차: 손님 서빙 리액션 로그 [{ci, text, kind, t}]
  perfectStreak: 0,             // v10: 연속 완벽 서빙 횟수 (단골 보너스 피드백)
  regularLog: [],               // v10: 단골 보너스 피드백 기록 [{ci, kind:'pref'|'streak', streak, t}]
  flipLog: [],                  // 3차: 라운드별 뒤집기 기록 [{item, round, side, cook, perfect, t}]
  combo: 0,
  maxCombo: 0,
  nextFeverAt: 5,
  feverUntil: 0,
  feverCount: 0,
  tension: 0,
  effects: { fireUntil: 0 },
  stats: { served: 0, perfect: 0, burnt: 0, discarded: 0, attacksOut: 0, attacksIn: 0, attacksBlocked: 0, tips: 0,
           expired: 0, fastServes: 0, bestServe: 0, feverServes: 0, oilPours: 0, crisp: 0, dry: 0,
           pressBurst: 0, stuck: 0, prefMatched: 0,
           fires: 0, firesOut: 0, pestsCaught: 0, pestsStolen: 0, gustsClosed: 0, gustsMissed: 0, greets: 0, samples: 0, coldServed: 0,
           staffServed: 0, staffGreets: 0 },
  opp: null,                    // AI 봇 상태 (mode==='ai')
  others: [],                   // 멀티 상대 [{id, n, m}]
  myId: '',
  room: { code: '', title: '', key: '', isHost: false, max: 4, players: [], started: false, relay: false, rule: 'duel', durSec: 120 },
  chat: { lobby: [], room: [] },
  sfxLog: [],
  attackLog: [],
  // ===== v28: 멀티 개편 — 견제 쿨타임 · 피격 보호 · 대결 모드 상태 =====
  multiRule: 'duel',            // 이번 멀티 판의 대결 방식 (duel | race | coop | survival)
  attackCooldownUntil: 0,       // 개인 공격 쿨타임 종료 시각(ms)
  attackShieldUntil: 0,         // 피격 보호 종료 시각(ms)
  hearts: 0,                    // ❤️ 서바이벌 남은 하트
  heartsMax: 0,                 // ❤️ 서바이벌 최대 하트
  heartLog: [],                 // ❤️ 서바이벌 하트 감소 기록 [{reason, hearts, t}]
  dead: false,                  // ❤️ 서바이벌 탈락 여부
  coopTarget: 0,                // 🤝 협동전 팀 목표 순수익
  teamNet: 0,                   // 🤝 협동전 팀 합산 순수익(실시간)
  coopWon: false,               // 🤝 협동전 팀 목표 달성 여부
  toastLog: [],
  best: { bestTime: 0, bestRevenue: 0, soloClears: 0 },
  bestNew: false,
  result: null,                 // 종료 결과 {outcome:'win'|'lose'|'solo'|'quit', ...}
  lastKey: '',                  // 최근 키 입력 시각(연타 감지)
  heldKeys: {},                 // 2차: 누르개 홀드용 키 상태
  pwaLog: [],                   // v12: 앱 설치 버튼 · beforeinstallprompt · 홈 화면 안내 기록 [{type, kind, outcome, t}]
  tut: null,                    // v17: 인터랙티브 튜토리얼 상태 {active, step, completed, itemId, sub, log, ...}
  skipTut: false,               // v17: E2E·자동 실행 차단 플래그 (true 면 최초 자동 튜토리얼 실행 안 함)
  plateTapLog: [],              // v17: 빈 철판 탭 기록 [{type:'single'|'double', x, y, t}] — 1회 탭은 반죽을 올리지 않는다
  // ===== v18: 장사 미션 · 칭호 · 햅틱 · 황금 호떡 =====
  titles: [],                   // 획득한 칭호 id 목록(누적 · localStorage ht-titles-v1)
  missionLog: [],               // 이번 판 미션 달성 기록 [{id, title, name, newTitle, t}]
  missionAwarded: {},           // 이번 판에 이미 칭호를 수여한 미션 id
  hapticLog: [],                // 햅틱 진동 기록 [{kind, ms, ok, supported, t}]
  goldenLog: [],                // 올 퍼펙트 명품 황금 호떡 완성 기록 [{ing, t}]
  // ===== v24: 시뮬 일일 목표 · 효자 메뉴 · VIP · 특제 토핑 · 꾸미기 =====
  topping: null,                // (v31/v32 폐지 — 호환용) 미리 켜기(armed) 토핑 없음: 모든 특제 토핑은 즉시 뿌리기
  toppingLog: [],               // 특제 토핑 사용 기록 [{topping, ci, ing, matched, tip, t}]
  vipLog: [],                   // VIP 단골 등장·서빙 기록 [{type:'spawn'|'serve', slot/ci, ing, tip, rep, t}]
  simGoal: 0,                   // 이번 영업일의 목표 순수익(원) — sim 모드에서만 > 0
  tubDragLog: [],               // 재료 버튼에서 바로 드래그한 기록 [{id, phase, n, t}]
  decorSeen: 0,                 // 마지막으로 확인한 꾸미기 레벨(디버그)
  vipChance: null,              // (테스트용) null 이면 VIP_SPAWN_CHANCE 사용
  // ===== v25: 도마 직접 빚기 3단계 · ✨ 속 듬뿍 · 종이컵 포장 =====
  boardLog: [],                 // 도마 빚기 기록 [{type:'flatten'|'fill'|'fold'|'extra'|'toPlate', ing, extra?, t}]
  extraFillLog: [],             // ✨ 속 듬뿍 기록 [{ing, bonus, overZone, t}]
  packLog: [],                  // 종이컵 포장·서빙 기록 [{ci, ing, amount, perfect, extra, shaped, fast, staff, t}]
  pressSizzle: 0,               // 압착 중 지글 기름 거품 파티클 누적 수
  // ===== v29: 후반 업그레이드 5종 · 6종 호떡 · 2호점 =====
  standNextAt: 0,               // 🍢 어묵·음료 매대 다음 자동 부수입 시각(ms)
  standLog: [],                 // 🍢 자동 부수입 기록 [{amount, t}]
  doubleLog: [],                // 🔧 더블 누르개 동시 압착 기록 [{a, b, t}]
  autoOilLog: [],               // 🤖 자동 기름 보충 기록 [{before, after, cost, t}]
  managerLog: [],               // 👔 매니저 도마 자동 준비 기록 [{ing, t}]
  patienceMul: 1,               // 🔥 손님 난로 — 손님 인내심 배율(1 또는 1.2)
  tipMul: 1,                    // ✨ 황금 네온 간판 — 팁 배율(1 또는 1.15)
  goldCoat: 0,                  // 누르개 코팅 레벨(0~3) — Lv.2 과압 완화 · Lv.3 황금 코팅 단가 보너스
  franchiseNew: false,          // 🏢 2호점 오픈! 이번 정산에서 새로 달성했는지
  // ===== v31: 🧂 시나몬 상시 병 도구 — 조리대 시나몬 병을 탭/드래그해 바로 뿌리는 모션 상태 =====
  //  · active: 병이 목표 호떡(쟁반 컵 · 철판 호떡) 위로 날아가 기울여 뿌리고 돌아오는 동안 true
  //  · 토핑 자체(cup.cinna / it.cinna)는 누른/떨어뜨린 즉시 반영된다
  cinna: { active: false, via: '', targetKind: '', targetSlot: -1, cupFid: 0, itemId: 0, ing: '', startedAt: 0, doneAt: 0, doneSfx: false, result: '', fxDone: false },
  cinnaLog: [],                 // 시나몬 뿌리기 기록 [{type:'sprinkle'|'done'|'item'|'miss', ...}]
  // ===== v32: 🍯 꿀+ 즉시 토핑 도구 — 미리 켜기(armed) 없이 버튼 탭/드래그로 바로 꿀+ 토핑 완료 (모션·기록) =====
  honey: { active: false, via: '', targetKind: '', targetSlot: -1, cupFid: 0, itemId: 0, ing: '', startedAt: 0, doneAt: 0, doneSfx: false, result: '' },
  honeyLog: [],                 // 꿀+ 뿌리기 기록 [{type:'sprinkle'|'done'|'miss', ...}]
};
S.bench.dough = true;

export const el = {};
export const ui = {};           // ui.js 가 채우는 함수 모음
export const net = {};          // net 계층이 채우는 함수/상태

export function loadCfg() {
  try {
    const c = JSON.parse(lsGet(LS_CFG) || '{}');
    if (typeof c.snd === 'boolean') S.cfg.snd = c.snd;
    if (typeof c.bgm === 'boolean') S.cfg.bgm = c.bgm;
    if (typeof c.vol === 'number') S.cfg.vol = Math.max(0, Math.min(100, c.vol));
  } catch (e) {}
  S.name = lsGet(LS_NAME) || '';
  try {
    const b = JSON.parse(lsGet(LS_KEY) || '{}');
    if (b && typeof b === 'object') S.best = Object.assign(S.best, b);
  } catch (e) {}
  loadTitles();
  loadSim();
}
// v18: 획득한 칭호 불러오기/저장 (누적)
export function loadTitles() {
  try {
    const t = JSON.parse(lsGet(LS_TITLES) || '[]');
    if (Array.isArray(t)) S.titles = t.filter((x) => typeof x === 'string').slice(0, 20);
  } catch (e) { S.titles = S.titles || []; }
}
export function saveTitles() { try { lsSet(LS_TITLES, JSON.stringify(S.titles || [])); } catch (e) {} }
// 6차: 혼자 장사 시뮬 진행 상황(영업일·누적 순수익·평판·업그레이드) 불러오기/저장
export function loadSim() {
  try {
    const s = JSON.parse(lsGet(LS_SIM) || '{}');
    if (!s || typeof s !== 'object') return;
    const sim = S.sim;
    sim.day = Math.max(1, Math.round(Number(s.day) || 1));
    sim.bank = Math.round(Number(s.bank) || 0);
    sim.rep = Math.max(0, Math.round(Number(s.rep) || 0));
    sim.bestDay = Math.round(Number(s.bestDay) || 0);
    sim.upg = { plate: false, press: false, oil: false, tray: false, sweet: false, choco: false, icecream: false, stove: false, neon: false, stand: false, double: false, autooil: false };
    if (s.upg && typeof s.upg === 'object') for (const k of UPGRADE_ORDER) {
      if (k === 'staff') continue;
      if (k === 'plate' || k === 'press' || k === 'tray') { const lv = upgLv(s.upg, k); sim.upg[k] = lv > 0 ? lv : false; }
      else sim.upg[k] = !!s.upg[k];
    }
    sim.staff = Math.max(0, Math.min(STAFF.maxLevel, Math.round(Number(s.staff) || 0)));   // v11: 고용한 알바 레벨(0~2) → v29: 매니저 포함 0~3
    sim.franchise = !!s.franchise; sim.franchiseAt = Math.round(Number(s.franchiseAt) || 0);
    sim.lastSettle = (s.lastSettle && typeof s.lastSettle === 'object') ? s.lastSettle : null;
  } catch (e) {}
}
export function saveSim() { try { lsSet(LS_SIM, JSON.stringify(S.sim)); } catch (e) {} }
export function saveCfg() { lsSet(LS_CFG, JSON.stringify(S.cfg)); }
export function saveName() { lsSet(LS_NAME, S.name); }
export function saveBest() { lsSet(LS_KEY, JSON.stringify(S.best)); }

export function ingOf(id) { return ING[id] || ING.honey; }
