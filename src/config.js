// 달콤 바삭 호떡 타이쿤 — 공통 설정/상수
export const BUILD = '20270101-1656';
export const APP_NAME = '호떡 타이쿤';
export const TARGET = 30000;           // 목표 매출 (선착순 승리)

// 재료 3종 — 가격(원)
export const ING = {
  honey:  { id: 'honey',  name: '꿀',   short: '꿀',   emoji: '🍯', price: 1500, dough: '#f3c465', fill: '#d98a1c', tint: 0xffb02e },
  seed:   { id: 'seed',   name: '씨앗', short: '씨앗', emoji: '🌻', price: 2000, dough: '#eecb7a', fill: '#7a5424', tint: 0xd9a85c },
  cheese: { id: 'cheese', name: '치즈', short: '치즈', emoji: '🧀', price: 2500, dough: '#f5c15c', fill: '#f4a52a', tint: 0xf7c948 },
  // v10: 시뮬레이터 신메뉴 업그레이드로 해금되는 4번째 재료 (기본 3종과 겹치지 않는 메뉴)
  sweet:  { id: 'sweet',  name: '고구마', short: '고구마', emoji: '🍠', price: 3000, dough: '#f0b95a', fill: '#e0782c', tint: 0xe8895a },
  // v29: 후반 프리미엄 신메뉴 2종 — 초코 바나나(3,800원 · 원가 1,200원) · 아이스크림(4,500원 · 원가 1,450원)
  choco:  { id: 'choco',  name: '초코 바나나', short: '초코', emoji: '🍫', price: 3800, dough: '#e2b07a', fill: '#5a3214', tint: 0x8a5a2c },
  icecream: { id: 'icecream', name: '아이스크림', short: '아이스크림', emoji: '🍨', price: 4500, dough: '#f6d69e', fill: '#fff1dc', tint: 0xf3e0bc },
};
export const ING_ORDER = ['honey', 'seed', 'cheese'];      // 기본 메뉴 3종 (어택·봇·키보드 1~3)
export const NEW_MENU = ['sweet', 'choco', 'icecream'];   // v10: sweet → v29: choco·icecream 추가 (업그레이드로 해금)
export const ALL_MENU = ['honey', 'seed', 'cheese', 'sweet', 'choco', 'icecream'];   // v29: 6종 메뉴 순서

// 익힘 게이지 구간 (0~100)
export const GOLD_START = 66;    // 황금 구간 시작 — 여기서 뒤집기/건지기 신호음
export const PERFECT_A = 76;     // 완벽(골든) 구간
export const PERFECT_B = 88;
export const WARN_START = 90;    // 타기 직전 경고음 구간
export const BURN_AT = 100;      // 100 도달 → 새까맣게 탐

// 2차: 굽기 템포 완화(약 40% 느리게) — 6구를 돌리며 직접 빚고·누르고·포장할 여유
// (4차부터 ROUND_COOK_MS 라운드별 템포를 사용 · v8에서 32.5% 단축)
export const COOK_FRONT_MS = 7000;  // 앞면 0→100 (1차 5000 → 7000)
export const COOK_BACK_MS = 5800;   // 뒷면 0→100 (1차 4100 → 5800)

// ===== 3차: 트럭 통철판 · 여러 번 뒤집어 굽기 =====
export const FLIP_TOTAL = 2;                       // 뒤집기 횟수 — 실제 호떡처럼: 올리기 → 뒤집어 꾹 누르기 → 한 번 더 뒤집기 → 건지기
export const ROUND_SIDE = ['front', 'back', 'front'];   // 라운드별 굽는 면
// 뒤집기를 3번 → 2번으로 줄이고 한 면을 조금 더 오래 지진다 (색이 드는 걸 보며 뒤집는 맛 · 완벽 구간도 넓어짐)
export const ROUND_COOK_MS = [3000, 3200, 3400];          // 라운드별 0→100% 시간(ms)
export const TEMPO_SPEEDUP = 1.325;                            // v8: 4차 대비 굽기 템포 배속(≈32.5% 단축) — 테스트/밸런스 기준값
export const GOLD_SLOW = 0.36;                     // 황금 구간(66~90%)에 들어가면 게이지가 천천히 차올라 여유
export const WARN_SLOW = 1.0;                      // 타기 직전 구간(90~100%) 속도 배율
export function cookRateMul(cook) {
  if (cook >= GOLD_START && cook < WARN_START) return GOLD_SLOW;
  if (cook >= WARN_START) return WARN_SLOW;
  return 1;
}
// 기름 (트럭 통철판 디테일)
export const OIL_START = 100;
export const OIL_MAX = 100;
export const OIL_POUR = 38;            // 기름병 한 번 붓기로 채우는 양(%)
export const OIL_POUR_CD_MS = 380;     // 연속 붓기 방지 쿨다운
export const OIL_DRAIN_PER_HOLE = 0.585; // 굽는 동안 자리 1칸당 초당 기름 소모(%) — v9: 0.9 → 0.585 (약 35% 완화) · 여러 개 동시에 구워도 기름이 천천히 준다
export const OIL_PLACE_COST = 1.8;     // 반죽을 올릴 때 쓰는 기름(%)
export const OIL_LOW = 25;             // 이 아래면 기름 부족(잘 탐 · 덜 바삭) · 잔량 바 빨강 깜빡임
// v9: 기름 잔량 게이지 — 보충 시점 안내 구간
export const OIL_WARN = 35;            // 이 아래(35% 미만)면 잔량 바 주황 + '🛢 기름 보충!' 펄스 배지(보충할 때가 된 시점)
export const OIL_LOW_SPEED = 1.22;     // 기름 부족 시 굽기 속도(빨리 탐)
export const OIL_LOW_QUALITY = 0.85;   // 기름 부족 시 품질 배율(덜 바삭)
export const OIL_BONUS_MS = 9000;      // 기름을 부은 직후 바삭 보너스 지속
export const OIL_BONUS_MUL = 1.1;      // 바삭 보너스 가격 배율

// ===== 4차: 자유 철판(고정 칸 폐기) · 열 구역 · 반죽 입체감 =====
export const ITEM_R = 0.115;            // 반죽 기본 반지름 (철판 안쪽 짧은 변 대비)
export const MAX_ITEMS = 8;             // 철판 위 동시 조리 최대 반죽 수
export const CENTER_ZONE = 0.27;        // 가운데 강불 화구 반지름 (짧은 변 대비)
export const CENTER_HEAT = 1.0;         // 가운데 강불 굽기 속도
export const EDGE_HEAT = 0.40;          // 가장자리 약불 굽기 속도 (0.28 → 0.40: 가장자리에서도 은근히 익는다)
export const EDGE_READY_HEAT = 0.12;    // 가장자리에 밀어둔 다 익은(건져내기!) 호떡 보온 속도
export const DRAG_THRESH_PX = 9;        // 탭과 드래그(밀기) 제스처를 가르는 이동 거리(캔버스 px)

// 2차: 도마에서 손으로 빚기 (재료통 → 스푼 → 반죽 오므리기 → 철판에 톡)
export const CRAFT_MS = 460;          // 손 연출 1회 길이(ms)
export const DOUGH_REFILL_MS = 650;   // 도마 생반죽 자동 보충까지(ms)
export const TUB_ORDER = ['dough', 'honey', 'seed', 'cheese'];
export const TUB_LABEL = { dough: '반죽통' };

// 2차: 호떡 누르개로 직접 꾹 누르기 (뒤집은 뒤 누르개 홀드)
// 5차(리얼리티): 자동 완료(560ms) 폐지 — 350~780ms에 떼면 '완벽 압착!', 780ms 넘게 계속 누르면 경고(떨림) → 900ms에 과압 '속 터짐'
// v7(리얼리티 · 실시간 누름 압력 게이지): 최대 1.0초 동안 누르면 0→100%
//   연두 0~55% · 황금 '딱 좋음!' 55~85% (이 구간에서 떼면 완벽 압착) · 빨강 과압 85~100% (100%에서 속 터짐)
// v8: 1200ms → 1000ms 로 살짝 경쾌하게. 비율 구간(55~85%)은 그대로 두어 황금 판정은 여유 있게(300ms 창)
export const PRESS_FULL_MS = 1000;     // 게이지 0→100%까지 누르는 시간(최대 1.0초)
export const PRESS_ZONE_GOOD = 0.55;   // 황금 구간 시작(55%) — 이 미만에서 떼면 '덜 눌림' → 다시 누르기 가능
export const PRESS_ZONE_OVER = 0.85;   // 과압 경고 구간 시작(85%) — 넘기면 빨강 · 떼면 '과압'(×0.95)
// ===== v25: 도마에서 직접 빚기(펴기 → 속 넣기 → 오므리기) · ✨ 속 듬뿍 =====
//  · 도마를 톡톡 탭하면 3단계로 빚는다: ① 반죽 펴기 → ② 스푼으로 선택한 맛 소 넣기 → ③ 동그랗게 오므리기
//  · 속을 넣은 상태(2단계)에서 한 번 더 속을 넣는 '✨ 속 듬뿍' — 단가 +400원, 대신 누를 때 과압 구간이 더 민감해진다
//  · 기존 빠른 경로(도마 생반죽 바로 드래그 · 빈 철판 더블탭 · 재료 버튼 드래그)는 그대로 유지
export const BOARD_STEP_MS = 240;        // 빚기 단계 전환 연출(밀대 펴기 · 숟가락 넣기 · 오므리기) 길이(ms)
// ===== v34: 도마 속재료 직접 떠서 넣기(그릇 → 스푼 → 반죽) · 손님 초기 등장 템포 =====
export const FILL_SCOOP_MS = 1100;        // 속재료 그릇에서 스푼으로 떠서 도마 위 반죽에 붓는 1인칭 모션 길이(ms)
export const FILL_POUR_K = 0.66;         // 스쿱 모션 중 속재료가 반죽에 떨어지는 구간(0~1) — 이때 '쏙' 소리 + 속 덩이 표시
export const FILL_BOWL = { x: -0.105, y: 0.92, z: 0.45, r: 0.072 };   // 조리대 위 속재료 통(도마 바로 오른쪽) 월드 좌표
// 손님 초기 등장 템포(영업 시작 직후) — 3명이 동시에 오지 않고 차례로 들어온다 (ms)
export const CUST_INITIAL_SPAWN = {
  solo:  { first: 1200, gap2: [9000, 12000],  gap3: [10000, 14000] },   // 자유 연습 — 여유롭게 한 명씩
  sim:   { first: 1200, gap2: [9000, 12000],  gap3: [10000, 14000] },   // 혼자 장사 시뮬 1일차 기본값(일차·이벤트에 따라 좁혀짐)
  ai:    { first: 900,  gap2: [6500, 8500],   gap3: [7500, 10000] },    // AI 대결(2분 승부)
  multi: { first: 900,  gap2: [5500, 7500],   gap3: [6500, 9000] },     // 멀티 대결(2~7분 · 레이스)
};
export const CUST_SIM_DAY_TIGHTEN = 0.07;  // 시뮬 일차가 오를수록 초기 손님 간격을 7%씩 좁힌다(최대 42% 좁힘)
export const EXTRA_FILL_PRICE = 400;     // ✨ 속 듬뿍 단가 보너스(+400원 · 꿀 1,500원 → 1,900원)
export const EXTRA_FILL_OVER_SHIFT = 0.07; // ✨ 속 듬뿍 호떡은 과압 경고 구간이 85% → 78% 로 앞당겨진다(터질 위험↑)
export const EXTRA_FILL_OVER = PRESS_ZONE_OVER - EXTRA_FILL_OVER_SHIFT;   // 0.78
// 호떡별 과압 구간 시작값 — ✨ 속 듬뿍(extra)이면 0.78, 일반이면 0.85
export function pressOverZoneOf(it) { return (it && it.extra) ? EXTRA_FILL_OVER : PRESS_ZONE_OVER; }

// ===== v25: 누르개 압착 시 반죽 퍼짐(3D 스케일) · 기름 지글 · 종이컵 포장 모션 =====
//  · 누르는 동안(압력 q) 반지름 0.86 → 0.86 + 0.30·q, 두께 0.40 → 0.40 − 0.36·q (q=0.70 완벽 압착 → 1.07 · 0.15 그대로 유지)
//  · 압착이 끝난 뒤에도 그 압력(q)만큼 눌린 넓이·납작함을 3D 형태에 유지한다
export const PRESS_SPREAD_R = 0.30;
export const PRESS_FLAT_T = 0.36;
export const PRESS_GLOSS_MS = 900;       // 압착 직후 반짝이는 기름막이 남는 시간(ms)
export const PACK_FX_MS = 640;           // 집게로 집어 · 반 접어 · 종이컵에 쏙 · 손님에게 건네는 포장 모션(ms)
export const PRESS_PERFECT_MS = 550;   // 55% (550ms) — 이 이상에서 떼면 '완벽 압착'
export const PRESS_PERFECT_MAX_MS = 850; // 85% (850ms) — 완벽 압착 상한, 넘겨 계속 누르면 과압 경고
export const PRESS_AUTO_MS = 700;      // (디버그/자동) 황금 구간 70% 시점
export const PRESS_OVER_MS = 1000;     // 100% — 이만큼 계속 누르면 반죽 옆구리가 터져 속이 새어 나온다
// v8(손가락 가림 개선): 누르는 동안 호떡 '주변 작은 링' 대신 호떡 중심에서 위로 충분히 떨어진 곳에 가로형 압력 게이지 바
export const PRESS_BAR_UP = 70;        // 압력 바 중심이 호떡 중심에서 위로 떨어진 거리(캔버스 px · 모바일 기준 60~80px)
export const PRESS_BAR_MIN_GAP = 45;   // 호떡 중심 → 바 아래 모서리 최소 간격(px) — 손가락 회피 기준(테스트 검증)
export const FLIP_ANIM_MS = 380;       // 3D 호떡이 포물선 점프 + X축 180° 회전하며 뒤집히는 시간 (철썩 내려앉는 느낌)
// 5차(리얼리티): 과압 '속 터짐' 가격 감액 · 누르개 기름 코팅/달라붙음
export const PRESS_BURST_PRICE_MUL = 0.8;   // 과압 터짐 호떡 가격 ×0.8
export const PRESS_OVER_PRICE_MUL = 0.95;   // 경고 구간에서 떼어낸 과압(안 터짐) 가격 ×0.95
export const PRESS_STICK_PRICE_MUL = 0.92;  // 누르개 달라붙음(기름 부족) 품질 미세 패널티
export const PRESS_OIL_MAX = 100;           // 누르개 기름 코팅 (0~100)
export const PRESS_OIL_USE = 14;            // 압착 1회마다 마르는 코팅

export const PRESS_IDLE_MS = 6500;     // 뒤집힌 채 손대지 않으면 이 시간 뒤 탐

export const SERVE_FX_MS = 1250;       // 포장·동전 정산 연출 길이(ms)

// 보온 쟁반(서빙 트레이) — 완성 호떡을 타지 않고 쟁여 둘 수 있는 칸 수
export const TRAY_CAP = 8;
export const TRAY_WARM_MS = 60000;  // 오래 두면 식지만(60초) — 1차 버전: 타지 않음

// 콤보 / 피버
export const COMBO_STEP = 0.05;     // 콤보 1당 매출 +5% (최대 +50%)
export const COMBO_MAX_STEPS = 10;
export const FEVER_COMBO_EVERY = 5; // 5콤보마다 골든 피버
export const FEVER_MS = 8000;
export const FEVER_SPEED = 1.4;     // 피버 중 굽기 속도
export const FEVER_REV = 2;         // 피버 중 매출 2배
export const FEVER_CAP = PERFECT_B; // 피버 중에는 타지 않음(게이지가 완벽 구간에서 멈춤)

// 견제 게이지
export const TENSION_MAX = 100;
export const TENSION_PERFECT = 16;  // 완벽 서빙
export const TENSION_GOLDEN = 9;    // 보통 황금 서빙
export const TENSION_FAST = 4;      // 빠른 서빙 보너스

// 방해 공격 4종
export const ATTACKS = {
  fire:   { id: 'fire',   emoji: '🔥', name: '강불 테러',     desc: '상대 불판 8초간 굽기 1.8배', dur: 8000 },
  smoke:  { id: 'smoke',  emoji: '💨', name: '기름 연기',     desc: '상대 철판 호떡 4개 연기 자욱(탭해서 닦기)', dur: 6000 },
  freeze: { id: 'freeze', emoji: '❄️', name: '반죽 얼리기',   desc: '상대 호떡 2개 얼림(3번 탭해서 깨기)', dur: 6000 },
  rush:   { id: 'rush',   emoji: '📢', name: '단체 손님 폭탄', desc: '상대에게 대량 주문(3개) 손님 투입', dur: 11000 },
};
export const ATTACK_ORDER = ['fire', 'smoke', 'freeze', 'rush'];
// v28: 멀티 방 설정값 정규화 도우미
export function normRule(r) { return MULTI_RULES[r] ? r : 'duel'; }
export function normDurSec(s) { const n = Math.round(Number(s) || 0); return MULTI_DURATIONS.includes(n) ? n : MULTI_DURATIONS[0]; }
export const FIRE_SPEED = 1.8;      // 강불 테러 배율
export const SMOKE_HOLES = 4;
export const FREEZE_HOLES = 2;
export const FREEZE_HP = 3;         // 얼음 깨는 데 필요한 탭 수

// 손님 유형
// 5차 밸런스: 4면(3번 뒤집기) 굽기 템포(호떡 1개 완성 약 16~20초)에 맞춰 인내심을 대폭 상향
//   — 가운데 화구에서 바로 구워 서빙해도 완성 전에 손님이 나가버리지 않는다 (밸런스 개선)
// v7: 1인칭 3D 조리·누르기 게이지·현장 소동을 함께 신경 쓸 수 있게 대기시간을 1.4~1.5배 상향
// v25: 도마에서 직접 펴고·속 넣고·오므려 굽는 실감 과정을 시간에 쫓기지 않고 즐길 수 있게 대기시간을 다시 약 1.4배 상향
//   normal 60→84s · busy 38→54s · gourmet 55→78s · group 68→95s · bomb 48→68s · vip 60→84s
export const CUST = {
  normal:  { id: 'normal',  emoji: '🧑', label: '손님',       patience: 84000, tipRate: 0.12 },
  busy:    { id: 'busy',    emoji: '🏃', label: '바쁜 직장인', patience: 54000, tipRate: 0.24, tipMul: 2 },
  gourmet: { id: 'gourmet', emoji: '🧐', label: '미식가',     patience: 78000, tipRate: 0.10, perfectBonus: 0.5 },
  group:   { id: 'group',   emoji: '👨‍👩‍👧‍👦', label: '단체',   patience: 95000, tipRate: 0.15, qty: 2 },
  bomb:    { id: 'bomb',    emoji: '📢', label: '단체 폭탄',  patience: 68000, tipRate: 0,    qty: 3, bomb: true },
  // v24: 피버 타임 중 등장하는 VIP 단골 손님 — 주문 1개 · 팁 2배(높은 팁률) · 서빙 시 평판 추가 보너스
  vip:     { id: 'vip',     emoji: '👑', label: 'VIP 단골',  patience: 84000, tipRate: 0.25, tipMul: 2, vip: true, vipTipRate: 0.20, vipRepBonus: 3, qty: 1 },
};
// v24: VIP 단골 — 피버 타임(S.feverUntil > S.now) 중 새로 나오는 손님이 이 확률로 VIP 가 된다
export const VIP_SPAWN_CHANCE = 0.55;
export const VIP_REACT = '여기 호떡 최고예요! 또 올게요~';
export const VIP_TAG = '👑 VIP';

// v24: 손님 특제 토핑 요청 (시나몬 톡톡 · 꿀 한 스푼 더) — 서빙 전 원터치 토핑 버튼으로 뿌려서 주면 +500원 추가 팁 + 전용 리액션
export const SPECIAL = {
  cinnamon:   { id: 'cinnamon',   emoji: '✨', name: '시나몬 톡톡',  short: '시나몬', badge: '✨ 시나몬 톡톡', button: '✨ 시나몬', react: '시나몬 향이 솔솔~ 정말 맛있어요!', tip: 500 },
  extraHoney: { id: 'extraHoney', emoji: '🍯', name: '꿀 한 스푼 더', short: '꿀+', badge: '🍯 꿀 한 스푼 더', button: '🍯 꿀+', react: '꿀이 더 달콤해요! 최고!', tip: 500 },
};
export const SPECIAL_ORDER = ['cinnamon', 'extraHoney'];
export const SPECIAL_TIP = 500;
// v31: 🧂 시나몬 상시 병 도구 — 식용유 병처럼 조리대에 늘 놓여 있는 3D 시나몬 병을 탭(원터치)하거나 쟁반/철판 호떡으로 끌어다 놓으면 바로 뿌려진다
//  · 미리 켜기(armed)/대기 팝업 없음 — 한 번의 탭 또는 드래그-드롭으로 즉시 ✨ 시나몬 토핑 완료
//  · 꿀+ 는 기존 원터치 armed 방식 유지
export const CINNA_BOTTLE = { x: 0.436, y: 0.92, z: 0.30, h: 0.235, r: 0.043 };   // 조리대 위 상시 시나몬 병 (쓰레기통 오른쪽 · 식용유 병과 같은 크기감)
export const CINNA_SHOWER_MS = 820;      // 병이 날아가 기울여 뿌리고 제자리로 돌아오는 전체 모션 시간
// 손님 유형별 특제 요청 확률 (일부 손님에게만 붙는다 · 폭탄 손님은 없음)
export const SPECIAL_RATE = { normal: 0.26, busy: 0.24, gourmet: 0.30, group: 0.22, vip: 0.40, bomb: 0 };
// 5차(리얼리티): '바삭하게 구워주세요' 단골 취향 주문 + 서빙 리액션
export const PREF_WELL = 'crispy';                 // '🔥 바삭하게 구워주세요' 취향 주문 id
// 마지막 라운드(건져내기)에서 cook >= 83 이거나 oilBonus 적용 중이면 'crispy' 호떡
//   (경계값 83 — 일반 손님도 서빙되지만 crispy 호떡이면 추가 팁!)
export const CRISPY_COOK_MIN = 83;
export const CRISPY_TIP = 300;                     // '🔥 바삭하게' 취향 맞춤 추가 팁(원)
export const PREF_RATE = { normal: 0.30, gourmet: 0.38 }; // 일반/미식가 손님 중 일부만 취향 주문
export const CUST_REACT = ['호호~ 뜨끈!', '꿀맛!', '뜨끈뜨끈!', '냠냠!', '호호~ 뜨끈!'];
export const PREF_REACT = '바삭해서 최고!';
// v18: 맛별 손님 리액션 — 서빙한 호떡 맛에 어울리는 생생한 한마디 (말풍선·카드·오버레이)
export const CUST_REACT_BY_ING = {
  honey:  ['꿀이 솔솔~ 달콤해요!', '꿀이 꿀꺽 달콤 최고!', '벌꿀이 톡 터지네요!', '달콤한 꿀맛이야~'],
  seed:   ['고소한 씨앗 향 가득!', '씨앗이 오도독 고소!', '고소함이 입안 가득~', '씨앗 호떡은 역시 고소!'],
  cheese: ['치즈가 쭉 늘어나네요!', '치즈가 쫀득하게 늘어~', '짭짤 고소 치즈 폭탄!', '치즈가 가득 쭉~ 맛있어요!'],
  sweet:  ['고구마가 달달~ 꽉!', '따끈한 고구마 달콤!', '고구마 앙금이 부드러워~', '달콤 쫀득 고구마 호떡!'],
  choco:  ['진한 초코에 바나나까지!', '초코가 쫀득 달콤해요~', '바나나 초코 조합 최고!', '초코 향이 가득~'],
  icecream: ['아이스크림이 살살 녹아요~', '뜨거운 호떡에 아이스크림 최고!', '차갑고 달콤한 반전!', '아이스크림 호떡 대박~'],
};
export const CUST_SLOTS = 3;
// v36: 손님이 떠난 뒤 빈 슬롯이 다시 차기까지의 현실적인 재입장 간격(ms) — 자유 연습·시뮬 1일차 기준
//  · 이전(v35까지) 1.1~2.4초는 한 명이 빠지면 곧바로 우르르 채워져 정신없었다
//  · 모드별 값은 CUST_REENTRY, 이벤트·장사 자리·일차·피버 배율은 engine.spawnDelay() 가 곱한다
export const CUST_SPAWN_MIN_MS = 4500;
export const CUST_SPAWN_MAX_MS = 9000;
export const FAST_TIP_REMAIN = 0.4; // 인내심 40% 이상 남기고 서빙 → 빠른 서빙 팁

// ===== v36: 골목 행인 + 자연스러운 방문 + 현실적인 재입장 템포 =====
//  · 빈 슬롯의 '도착 예정 시각(custNextAt)'보다 CUST_WALKER_LEAD_MS 먼저 화면 안 행인 1명이
//    가게 앞에 멈춰 고개를 돌리며 관심(!)을 보이고 → 빈 슬롯까지 걸어와 주문한다.
//  · 자유 연습·혼자 장사 1일차는 서빙·이탈 뒤 4.5~9초 여유 있게, AI 대결·멀티는 2~7분 승부가
//    늘어지지 않게 2.5~5초로 촘촘하게. 시뮬 일차가 오를수록·이벤트(눈러시/퇴근 피크)·장사 자리·피버에 따라 가감.
export const CUST_REENTRY = {
  solo:  { min: 4500, max: 9000 },   // 자유 연습 — 한 명이 빠져도 여유 있게, 골목 행인이 걸어오는 리듬
  sim:   { min: 4500, max: 9000 },   // 혼자 장사 시뮬 1일차(일차가 오를수록 조금씩 좁혀짐)
  ai:    { min: 2500, max: 5000 },   // AI 대결(2분 승부)
  multi: { min: 2500, max: 5000 },   // 멀티 대결(2~7분 · 레이스/협동/서바이벌)
};
export const CUST_REENTRY_SIM_DAY_TIGHTEN = 0.06;   // 시뮬 일차가 오를수록 재입장 간격 6%씩 좁힘(최저 배율 0.58)
export const CUST_REENTRY_MIN_CLAMP = 1600;         // 아무리 바빠도 유지하는 최소 재입장 간격(ms)
export const CUST_REENTRY_FEVER_MUL = 0.85;         // 피버 타임엔 다음 손님이 조금 더 빨리 찾아온다
//  · 장사 자리·이벤트 배율: 학교 앞(0.7)·눈러시(0.68)·퇴근 피크(0.82)는 북적, 공원(1.3)은 한산
export const CUST_REENTRY_REASON = { served: '서빙 완료', expired: '인내심 만료', stolen: '시식에 뺏김' };
export const CUST_WALKER_LEAD_MS = 1500;            // 도착 예정 시각보다 이만큼 먼저 행인의 관심 표시→걸어오기가 시작된다

// 골목 행인(3D Walkers) — 3~5명이 카운터 뒤 골목을 좌우로 지나다니고, 관심을 보이면 빈 슬롯까지 걸어온다
export const WALKER_MAX = 8;                       // 행인 풀 상한(배경 3~5 + 동시 방문 최대 3)
export const WALKER_Z_MIN = -3.20;                 // 행인 통행 깊이 범위(카운터 뒤 골목 · 손님 z=-2.15 뒤 · 세로 화면에서도 머리끝까지 보이는 깊이)
export const WALKER_Z_MAX = -2.94;
export const WALKER_SPEED_MIN = 0.62;              // 배경 산책 속도(m/s)
export const WALKER_SPEED_MAX = 0.98;
export const WALKER_INTEREST_Z = -2.58;            // 가게 앞에서 멈춰 서는 깊이(z) — 손님 슬롯(z=-2.15) 바로 뒤
//  · 관심 표시: 방문 관심(!) 0.26~0.5초 멈춤, 스쳐 힐끗(👀) 0.42~0.68초 — remainMs 에 맞춰 engine·walkers 가 자동 압축
export const WALKER_MIN_DWELL_MS = 260;
export const WALKER_MAX_DWELL_MS = 500;

// AI 난이도
export const AI = {
  easy: { id: 'easy', label: '보통', speed: 0.72, fillGap: 1500, react: 160, accMin: 78, accMax: 95, attackDelay: 3200, attackChance: 0.6, aggressive: 0 },
  hard: { id: 'hard', label: '어려움', speed: 1.0,  fillGap: 850, react: 90,  accMin: 77, accMax: 87, attackDelay: 1400, attackChance: 0.95, aggressive: 1 },
};

// ===== 6차: 2.5D 골목 호떡 트럭 시뮬레이터 — 영업일·순수익·업그레이드·소동 =====
export const SIM_DAY_MS = 90000;          // 혼자 장사 시뮬 하루 영업 시간(90초)
export const NET_TARGET = 20000;          // AI·멀티 골목 대결 목표 순수익(선착순)
export const DUEL_TIME_MS = 120000;       // AI·멀티 제한 시간 120초 — 시간 종료 시 순수익이 높은 쪽 승리

// ===== v28: 멀티 개편 — 견제 쿨타임 · 피격 보호 · 방 시간 선택 · 대결 모드 3종 =====
export const ATTACK_COOLDOWN_MS = 15000;   // 개인 공격 쿨타임 — 공격 1회 발사 후 15초 동안은 견제 게이지가 100%여도 재발사 불가
export const ATTACK_SHIELD_MS = 10000;     // 피격 보호 시간 — 공격 1회 맞은 트럭은 10초 동안 연속 피격 면제
export const MULTI_RULES = {
  duel:     { id: 'duel',     emoji: '💰', name: '시간 내 순수익 대결',     short: '순수익 대결',    desc: '선택한 시간 동안 순수익이 가장 높은 사장님이 승리 (20,000원 선착순 달성 시 즉시 우승)' },
  race:     { id: 'race',     emoji: '🏁', name: '목표 금액 선착순 레이스', short: '선착순 레이스', desc: '시간 제한 없이 목표 순수익 30,000원을 먼저 달성하면 즉시 우승' },
  coop:     { id: 'coop',     emoji: '🤝', name: '우리 팀 협동전',         short: '협동전',        desc: '견제 공격 없이 다 함께 정해진 시간 안에 팀 목표 순수익(인원수 × 20,000원)에 도전' },
  survival: { id: 'survival', emoji: '❤️', name: '목숨 3개 서바이벌',     short: '서바이벌',      desc: '손님이 기다리다 떠나거나 호떡을 태워 폐기하면 하트 −1 · 3개를 모두 잃으면 탈락, 마지막 생존자가 우승' },
};
export const MULTI_RULE_ORDER = ['duel', 'race', 'coop', 'survival'];
export const MULTI_DURATIONS = [120, 180, 300, 420];   // 방 만들기 게임 시간 선택(초) — 2분 · 3분 · 5분 · 7분
export const RACE_TARGET = 30000;          // 🏁 선착순 레이스 목표 순수익
export const COOP_TARGET_PER = 20000;      // 🤝 협동전 팀 목표 = 참여 인원수 × 20,000원
export const SURVIVAL_HEARTS = 3;          // ❤️ 서바이벌 목숨(하트) 개수
export const COST = { honey: 500, seed: 650, cheese: 800, sweet: 950, choco: 1200, icecream: 1450 };  // 재료 원가(장당) — v29: choco·icecream 추가
export const OIL_COST = 300;              // 기름병 한 번 붓기 원가(원)
export const OIL_COST_UPG = 300;          // (고급 식용유도 붓기 원가는 동일)

// 6차: 철판 화재 & 빨간 미니 소화기
// v9(화재 빈도 완화): 기름 부족 방치 14초→26초 · 탄 호떡 방치 8초→14초 · 진화 후 여유 16초→28초
export const FIRE_OIL_LOW_MS = 26000;     // 기름 부족 상태로 이만큼 방치하면 철판에 불이 붙는다 (14초 → 26초)
export const FIRE_BURNT_MS = 14000;       // 탄 호떡을 이만큼 방치하면 불이 붙는다 (8초 → 14초)
export const FIRE_COOL_MS = 28000;        // 진화 후 다음 화재까지 여유 (16초 → 28초)
export const FIRE_RADIUS = 0.34;          // 불길이 번지는 반경(철판 높이 단위)
export const FIRE_SPREAD_HEAT = 1.8;      // 불 주변 호떡 굽기 속도 배율 — 빨리 탄다
export const FIRE_SPREAD_SMOKE = 100;     // 불길 연기 틱(ms)
export const EXT_SPRAY_MS = 750;          // v9: 소화기 분말을 불에 대고 꾹 누르면 꺼지는 데 걸리는 시간 (1700 → 750ms · 0.75초 즉시 진화)
export const EXT_RANGE_PX = 64;           // 소화기 분사 판정 반경(캔버스 px)
export const EXT_UNLOCK_MS = 1000;        // 소화기는 화재가 없어도 항상 집을 수 있다

// 6차: 손님 인사하기
export const GREET_EXT_MS = 8000;         // v7: 인사 한 번에 대기시간 +8.0초 (손님당 1회)
export const GREET_TEXT = '어서오세요! 금방 구워드릴게요~';

// 6차: 겨울 트럭 방해요소(길고양이·비둘기 / 찬바람 돌풍)
// v11(사용자 요청): 보온 쟁반 호떡을 훔쳐가는 방해 동물(길고양이·비둘기) 제거 — 스폰/이벤트 비활성화(화재·소화기·찬바람 돌풍은 유지)
export const PEST_ENABLED = false;
export const PEST_MIN_MS = 17000;
export const PEST_MAX_MS = 30000;
export const PEST_APPROACH_MS = 3200;     // 등장 → 쟁반 호떡을 물고 도망가기까지
export const GUST_MIN_MS = 19000;
export const GUST_MAX_MS = 34000;
export const GUST_MS = 2800;              // 돌풍이 천막을 들췄다가 잦아들 때까지
export const GUST_COLD_MUL = 0.9;         // 돌풍을 놓치면 쟁반 호떡이 식어 품질 ×0.9

// 6차: 🥨 호떡 시식 돌리기(손님 뺏기)
export const SAMPLE_MAX = 100;
export const SAMPLE_GAIN_PERFECT = 20;
export const SAMPLE_GAIN_FAST = 8;
export const SAMPLE_GAIN_NORMAL = 6;
export const SAMPLE_LURE = 2;             // 시식으로 끌어오는 골목 손님 수
export const SAMPLE_REP = 4;              // 시식 성공 평판 +
export const SAMPLE_LURE_PATIENCE = 1.12; // 끌어온 손님은 인내심 12% 더 길다

// 6차: 트럭 업그레이드 상점
// v29: 후반 업그레이드 5종(트럭 3D 3종 · 프리미엄 신메뉴 2종 · 더블 누르개/자동 기름 · 매니저 승급 · 장비 다단계 + 2호점)
//  · plate·press·tray 는 Lv.1 → Lv.3 다단계(levels[]) · 나머지는 단일 단계(불리언 true 로 저장)
export const UPGRADES = {
  plate: { id: 'plate', name: '넓은 철판', emoji: '🍳', desc: '동시에 굽는 호떡 8개 → 10개', cost: 3000, maxLevel: 3,
    levels: [
      { level: 1, name: '넓은 철판', cost: 3000, desc: '동시에 굽는 호떡 8개 → 10개' },
      { level: 2, name: '와이드 철판', cost: 4000, desc: '동시에 굽는 호떡 10개 → 11개' },
      { level: 3, name: '왕철판', cost: 5500, desc: '동시에 굽는 호떡 11개 → 최대 12개' },
    ] },
  press: { id: 'press', name: '코팅 누르개', emoji: '🪵', desc: '기름이 부족해도 누르개가 달라붙지 않아요', cost: 2500, maxLevel: 3,
    levels: [
      { level: 1, name: '코팅 누르개', cost: 2500, desc: '기름이 부족해도 누르개가 달라붙지 않아요' },
      { level: 2, name: '황금 코팅 누르개', cost: 3500, desc: '과압 구간 +5%p 완화 — 완벽 압착이 쉬워져요' },
      { level: 3, name: '골드 코팅 누르개', cost: 5000, desc: '완벽 압착 호떡에 황금 코팅 보너스 단가 +10%' },
    ] },
  oil:   { id: 'oil',   name: '고급 식용유', emoji: '🛢️', desc: '기름 소모 −40% · 바삭 보너스 12초', cost: 2500 },
  tray:  { id: 'tray',  name: '보온 쟁반', emoji: '🧺', desc: '보온 칸 8개 → 10칸', cost: 3000, maxLevel: 3,
    levels: [
      { level: 1, name: '보온 쟁반', cost: 3000, desc: '보온 칸 8개 → 10칸' },
      { level: 2, name: '2단 보온 쟁반', cost: 4000, desc: '보온 칸 10칸 → 11칸' },
      { level: 3, name: '대용량 보온 쟁반', cost: 5500, desc: '보온 칸 11칸 → 최대 12칸' },
    ] },
  // v10: 신메뉴 해금 — 기본 3종과 겹치지 않는 4번째 메뉴(고구마 호떡, 3,000원)
  sweet: { id: 'sweet', name: '고구마 호떡 메뉴', emoji: '🍠', desc: '신메뉴 🍠 고구마 호떡 해금 (3,000원 · 원가 950원)', cost: 4000 },
  // v29: 후반 프리미엄 신메뉴 2종
  choco: { id: 'choco', name: '초코 바나나 호떡 메뉴', emoji: '🍫', desc: '신메뉴 🍫 초코 바나나 호떡 해금 (3,800원 · 원가 1,200원)', cost: 5500 },
  icecream: { id: 'icecream', name: '아이스크림 호떡 메뉴', emoji: '🍨', desc: '신메뉴 🍨 아이스크림 호떡 해금 (4,500원 · 원가 1,450원)', cost: 8000 },
  // v11: 알바생 고용 — 레벨제(0 → 1 고용 3,500원 → 2 승급 5,500원 → v29: 3 매니저 승급 9,000원). 실제 비용·일당·주기는 STAFF.levels
  staff: { id: 'staff', name: '서빙 알바 고용', emoji: '🧑‍🍳', desc: '보온 쟁반에서 자동 포장·서빙 (3.2초마다 · 일당 1,800원)', cost: 3500, level: true },
  // v29 ① 트럭 3D 업그레이드 3종
  stove: { id: 'stove', name: '손님 난로', emoji: '🔥', desc: '트럭 앞 손님 난로 — 손님 대기시간 +20%', cost: 4500 },
  neon:  { id: 'neon',  name: '황금 네온 간판', emoji: '✨', desc: '3D 간판 황금빛 업그레이드 — 팁 +15%', cost: 6000 },
  stand: { id: 'stand', name: '어묵·음료 매대', emoji: '🍢', desc: '트럭 옆 김 나는 매대 — 8초마다 자동 부수입 +200원', cost: 7500 },
  // v29 ③ 더블 누르개 · 자동 기름 보충기
  double: { id: 'double', name: '더블 누르개', emoji: '🔧', desc: '압착할 때 근처 호떡 2개를 동시에 눌러요', cost: 6500 },
  autooil: { id: 'autooil', name: '자동 기름 공급기', emoji: '🤖', desc: '기름 25% 이하가 되면 자동으로 보충해요', cost: 7000 },
};
export const UPGRADE_ORDER = ['plate', 'press', 'oil', 'tray', 'sweet', 'choco', 'icecream', 'staff', 'stove', 'neon', 'stand', 'double', 'autooil'];
export const MAX_ITEMS_UPG = 12;          // v29: 넓은 철판 Lv.3 최대 동시 조리 수
                             // (레거시: 10 → v29 12)
export const TRAY_CAP_UPG = 12;           // v29: 보온 쟁반 Lv.3 최대 칸 수 (레거시: 10 → 12)
// v29: 레벨별 최대 조리·쟁반 칸 수 (Lv.0 → 3)
export const MAX_ITEMS_BY_LV = [8, 10, 11, 12];
export const TRAY_CAP_BY_LV = [8, 10, 11, 12];
// v29: 후반 업그레이드 효과 상수
export const STOVE_PATIENCE_MUL = 1.2;     // 🔥 손님 난로 — 손님 대기시간 +20%
export const NEON_TIP_MUL = 1.15;          // ✨ 황금 네온 간판 — 팁 +15%
export const STAND_INTERVAL_MS = 8000;     // 🍢 어묵·음료 매대 — 자동 부수입 주기(ms)
export const STAND_INCOME = 200;           // 🍢 자동 부수입 1회(원)
export const DOUBLE_PRESS_RADIUS = 0.60;   // 🔧 더블 누르개 — 함께 압착되는 이웃 호떡 반경(높이 단위 · 세로 1.15~가로 2.14 비율 보정 후)
export const AUTO_OIL_AT = 25;             // 🤖 자동 기름 공급기 — 이 수치 이하가 되면 자동 보충
// v29 ⑤ 장비 다단계 누르개 코팅 효과
export const GOLD_COAT_OVER_BONUS = 0.05;  // 황금 코팅 누르개(Lv.2) — 과압 구간 +5%p 완화
export const GOLD_COAT_PERFECT_MUL = 1.10; // 골드 코팅 누르개(Lv.3) — 완벽 압착 호떡 단가 ×1.10
// v29 ⑤ 🏢 2호점 오픈! — 누적 순수익 달성 또는 전체 업그레이드 완료 시
//  · 업그레이드 레벨 도우미 (레거시 불리언 true = Lv.1 로 읽는다)
export function upgMaxLevel(id) { const u = UPGRADES[id]; if (!u) return 0; if (id === 'staff') return STAFF.maxLevel; return u.maxLevel || 1; }
export function upgLv(upg, id) {
  const u = UPGRADES[id]; if (!u) return 0;
  const max = id === 'staff' ? STAFF.maxLevel : (u.maxLevel || 1);
  const v = upg ? upg[id] : 0;
  if (v === true) return 1;
  if (v === false || v == null) return 0;
  return Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
}
export function upgLevelInfo(id, lv) {
  const u = UPGRADES[id]; if (!u) return null;
  if (id === 'staff') return staffInfo(lv);
  if (u.levels) return u.levels[Math.max(0, Math.round(Number(lv) || 0) - 1)] || null;
  return (Math.round(Number(lv) || 0) >= 1) ? { level: 1, name: u.name, cost: u.cost, desc: u.desc } : null;
}
export function upgNext(id, lv) {
  const u = UPGRADES[id]; if (!u) return null;
  const cur = Math.max(0, Math.round(Number(lv) || 0));
  if (id === 'staff') return staffNext(cur);
  const max = u.maxLevel || 1;
  if (cur >= max) return null;
  if (u.levels) { const n = u.levels[cur]; return n ? Object.assign({ emoji: u.emoji }, n) : null; }
  return { level: 1, name: u.name, cost: u.cost, desc: u.desc, emoji: u.emoji };
}
export function upgAllMaxed(upg, staffLv) {
  for (const id of UPGRADE_ORDER) {
    if (id === 'staff') { if ((Number(staffLv) || 0) < STAFF.maxLevel) return false; continue; }
    if (upgLv(upg, id) < (UPGRADES[id].maxLevel || 1)) return false;
  }
  return true;
}
export const FRANCHISE_BANK = 50000;      // 🏢 2호점 오픈 — 누적 순수익 50,000원 이상 또는 전체 업그레이드 완료
export const FRANCHISE_ID = 'franchise';
export const FRANCHISE_TITLE = '🏢 2호점 오너';
export const EXTRA_TITLES = { franchise: FRANCHISE_TITLE };
// v29: 잠금 해제된 신메뉴 목록(업그레이드 불리언 기준)
export function unlockedNewMenus(upg) { return NEW_MENU.filter((id) => !!(upg && upg[id])); }
export const OIL_SAVE_UPG = 0.6;          // 고급 식용유 기름 소모 배율
export const OIL_BONUS_MS_UPG = 12000;    // 고급 식용유 바삭 보너스 지속
// 별(단골 평판) 환산: 평판 포인트 40점마다 ★1개 (기본 ★1.0 ~ 최대 ★5.0)
export const REP_PER_STAR = 40;

// ===== v24: 시뮬레이터 일일 목표 순수익 · 목표 보너스 =====
//  · 1일차 8,000원 → 2일차부터 2,000원씩 점진 상승(최대 30,000원)
//  · 하루 영업이 끝났을 때 순수익이 목표 이상이면 보너스 팁(+1,500원)과 평판 보너스(+15)를 지급한다
export const SIM_GOAL_BASE = 8000;
export const SIM_GOAL_STEP = 2000;
export const SIM_GOAL_MAX = 30000;
export const SIM_GOAL_BONUS = 1500;
export const SIM_GOAL_REP_BONUS = 15;
export function simDailyGoal(day) {
  const d = Math.max(1, Math.round(Number(day) || 1));
  return Math.min(SIM_GOAL_MAX, SIM_GOAL_BASE + (d - 1) * SIM_GOAL_STEP);
}
// 효자 메뉴 리포트 — 한 판 동안 맛별 판매 개수/매출 집계에서 가장 많이 팔린 맛(동률이면 매출 기준)
export const MENU_ORDER = ['honey', 'seed', 'cheese', 'sweet', 'choco', 'icecream'];   // v29: 6종 메뉴
export function bestMenuOf(byIng) {
  if (!byIng) return null;
  let best = null;
  for (const id of MENU_ORDER) {
    const b = byIng[id];
    if (!b || !(b.sold > 0)) continue;
    if (!best || b.sold > best.sold || (b.sold === best.sold && b.revenue > best.revenue)) best = { ing: id, sold: b.sold, revenue: b.revenue };
  }
  return best;
}

// ===== v24: 평판·업그레이드 연동 트럭 3D 꾸미기 =====
//  · decorLevel: 1 = 창틀 알전구(줄전구) 점등 · 2 = + '🏆 맛집 인증' 배너/스티커
//  · regularHearts: 단골 평판(★)이 높을수록 손님 머리 위/주변에 ❤️ 단골 마크 1~4개
export function decorLevelOf(rep, upgCount) {
  const stars = starsOf(rep);
  const up = Math.max(0, Number(upgCount) || 0);
  if (up >= 2 || stars >= 3) return 2;
  if (up >= 1 || stars >= 2) return 1;
  return 0;
}
export function decorLightsOf(level) {
  const lv = Math.max(0, Math.min(2, Number(level) || 0));
  return lv >= 2 ? 11 : (lv >= 1 ? 7 : 0);
}
export function regularHeartsOf(rep) {
  const stars = starsOf(rep);
  if (stars >= 4) return 4;
  if (stars >= 3) return 3;
  if (stars >= 2) return 2;
  if (stars >= 1.5) return 1;
  return 0;
}

// ===== v10: 시뮬레이터 일차별 이벤트 (2일차~ 3종 순환) =====
//  · snowRush  : 눈 오는 날 따뜻한 호떡 러시 — 손님이 자주 몰려오고(등장 간격 ×0.68) 호떡 판매가 +10%
//  · commute   : 퇴근길 바쁜 직장인 피크 — 바쁜 직장인 급증 · 빠른 서빙 팁 ×1.5
//  · gourmet   : 단골 미식가 방문 — 미식가 급증 · 완벽 서빙 보너스 +75% · 취향 주문 확률 ↑
export const SIM_EVENTS = {
  snowRush: { id: 'snowRush', emoji: '❄️', name: '눈 오는 날 따뜻한 호떡 러시', desc: '손님이 더 자주 몰려오고 호떡 판매가 +10%',
    spawnMul: 0.68, saleMul: 1.10, tipMul: 1, gourmetBonusMul: 1, prefAdd: 0,
    typeW: [['normal', 52], ['busy', 18], ['gourmet', 16], ['group', 14]] },
  commute: { id: 'commute', emoji: '🏃', name: '퇴근길 바쁜 직장인 피크', desc: '바쁜 직장인 손님이 급증하고 빠른 서빙 팁 ×1.5',
    spawnMul: 0.82, saleMul: 1.0, tipMul: 1.5, gourmetBonusMul: 1, prefAdd: 0,
    typeW: [['normal', 18], ['busy', 58], ['gourmet', 14], ['group', 10]] },
  gourmet: { id: 'gourmet', emoji: '🧐', name: '단골 미식가 방문', desc: '미식가 손님이 급증 · 완벽 서빙 보너스 +75% · 취향 주문 ↑',
    spawnMul: 0.90, saleMul: 1.0, tipMul: 1, gourmetBonusMul: 1.75, prefAdd: 0.35,
    typeW: [['normal', 26], ['busy', 12], ['gourmet', 50], ['group', 12]] },
};
export const SIM_EVENT_CYCLE = ['snowRush', 'commute', 'gourmet'];
export function simEventOfDay(day) {
  const d = Math.round(Number(day) || 1);
  if (d < 2) return null;
  return SIM_EVENTS[SIM_EVENT_CYCLE[(d - 2) % SIM_EVENT_CYCLE.length]] || null;
}
// v10: 단골 보너스 피드백 — 연속 완벽 서빙 3회 이상이면 단골(⭐) 칭찬 강화
export const REGULAR_STREAK = 3;

// ===== v11: 알바생 고용 · 자동 포장/서빙 =====
//  · 레벨제(staff 0 → 1 → 2): 1단계 고용 3,500원(일당 1,800원 · 3.2초마다) → 2단계 승급 5,500원(일당 2,600원 · 1.6초마다 + 자동 인사)
//  · 하루 마감 정산서에서 '알바 일당'을 차감한다(장부 ledger.wage → netProfit 에서 −)
//  · 알바가 서빙해도 매출·팁·평판은 사장님(플레이어)에게 그대로 반영된다
export const STAFF = {
  maxLevel: 3,
  // levels[0] = 미고용
  levels: [
    null,
    { level: 1, name: '서빙 알바', emoji: '🧑‍🍳', title: '🧑‍🍳 서빙 알바 고용', cost: 3500, wage: 1800, intervalMs: 3200, greet: false, prep: false,
      desc: '고용 3,500원 · 3.2초마다 자동 포장·서빙 · 하루 일당 1,800원', short: '3.2초마다 자동 포장·서빙 · 일당 1,800원' },
    { level: 2, name: '숙련 알바', emoji: '⚡', title: '⚡ 숙련 알바 승급', cost: 5500, wage: 2600, intervalMs: 1600, greet: true, prep: false,
      desc: '승급 5,500원 · 1.6초마다 빠른 포장·서빙 + 자동 인사 · 하루 일당 2,600원', short: '1.6초마다 빠른 서빙 + 인사 · 일당 2,600원' },
    // v29 ④ 매니저 승급 — 도마가 비어 있으면 생반죽을 미리 올려 펴 두고, 서빙 속도 추가 향상
    { level: 3, name: '매니저', emoji: '👔', title: '👔 매니저 승급', cost: 9000, wage: 3400, intervalMs: 1000, greet: true, prep: true,
      desc: '승급 9,000원 · 1.0초마다 초고속 서빙 + 도마 생반죽 자동 준비 · 하루 일당 3,400원', short: '1.0초마다 서빙 + 도마 자동 준비 · 일당 3,400원' },
  ],
};
// 알바 대사(서빙·인사) — 토스트/말풍선에 짧게 띄운다
export const STAFF_QUOTES = {
  serve: ['포장 완료요!', '맛있게 드세요~', '뜨거우니 조심하세요!', '여기 있어요, 뜨끈해요~'],
  greet: ['어서오세요! 금방 드려요~', '잠시만 기다려 주세요~'],
};
export function staffInfo(level) {
  const lv = Math.max(0, Math.min(STAFF.maxLevel, Math.round(Number(level) || 0)));
  return STAFF.levels[lv] || null;
}
export function staffWage(level) { const s = staffInfo(level); return s ? s.wage : 0; }
export function staffNext(level) {
  const lv = Math.max(0, Math.min(STAFF.maxLevel, Math.round(Number(level) || 0)));
  return lv < STAFF.maxLevel ? STAFF.levels[lv + 1] : null;
}

// ===== v18: 빈 철판 오터치 토스트 쿨다운 · 더블탭 판정 완화 =====
export const PLATE_DBL_MS = 400;          // v17: 320ms → v18: 400ms — 빈 철판 더블탭으로 반죽 올리기 여유
export const PLATE_DBL_PX = 60;           // 더블탭 인정 거리(캔버스 px)
export const PLATE_TOAST_CD_MS = 4500;    // 같은 빈 철판 오터치 안내 토스트는 4.5초에 1회만

// ===== v18: 모바일 햅틱(진동) — 뒤집기 · 완벽 압착 · 서빙 순간 짧게 =====
export const HAPTIC_MS = { flip: 12, perfect: 18, serve: 15 };

// ===== v18: 장사 미션 · 달성 칭호 =====
//  · 혼자 연습·시뮬·대결 모두에서 한 판 기준으로 진행도를 세고, 달성하면 칭호를 획득(localStorage 에 누적 저장)
export const MISSIONS = [
  { id: 'press5',  emoji: '👌', name: '완벽 압착 5회',     desc: '누르개를 황금 구간(55~85%)에서 떼어 완벽 압착 5번', goal: 5, title: '👌 압착 달인' },
  { id: 'noWaste', emoji: '🧹', name: '폐기 0회 깔끔 장사', desc: '탄 호떡·폐기 없이 호떡 3개 서빙',                 goal: 3, title: '🧹 깔끔 대장' },
  { id: 'golden1', emoji: '👑', name: '명품 황금 호떡',     desc: '모든 뒤집기+압착을 완벽하게 끝낸 황금 호떡 1개 완성', goal: 1, title: '👑 명품 장인' },
  { id: 'combo5',  emoji: '🔥', name: '5콤보 달성',         desc: '연속 서빙 5콤보 달성',                              goal: 5, title: '🔥 연속 서빙의 신' },
  { id: 'fast3',   emoji: '⚡', name: '빠른 서빙 3회',      desc: '인내심 40% 이상 남기고 3번 서빙',                    goal: 3, title: '⚡ 스피드 사장님' },
];
export const LS_TITLES = 'ht-titles-v1';   // 획득한 칭호 id 목록(누적)

// 로컬 기록 저장 키
export const LS_KEY = 'ht-hotteok-v1';
export const LS_CFG = 'ht-cfg-v1';
export const LS_NAME = 'ht-name-v1';
export const LS_SIM = 'ht-sim-v1';
export function starsOf(rep) { return Math.max(1, Math.min(5, 1 + (Math.max(0, rep || 0) / REP_PER_STAR))); }

export function fmtWon(n) { return Math.round(n).toLocaleString('ko-KR'); }
export function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
export function rnd(a, b) { return a + Math.random() * (b - a); }
export function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
export function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
export function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
export function cleanText(raw, max) {
  if (typeof raw !== 'string') return '';
  const s = raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  return Array.from(s).slice(0, max).join('');
}
export function cleanName(raw) { return cleanText(raw, 10); }
export function cleanChat(raw) { return cleanText(raw, 80); }
export function cleanTitle(raw) { return cleanText(raw, 14); }
export function cleanCode(raw) { return String(raw || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5); }
export function rndCode(n) {
  const A = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < n; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
}
