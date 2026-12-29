// 달콤 바삭 호떡 타이쿤 — 이름 있는 단골 · 달리아 특별 손님 · 오늘의 미션 · 장사 자리 · 가게 꾸미기 (저장은 localStorage)
import { CUST, lsGet, lsSet, cleanText } from '../config.js';

export const LS_EXTRAS = 'ht-extras-v1';
export const LS_ART = 'ht-shop-art-v1';

// ---------- 장사 자리 (장사 시뮬 전용) ----------
export const SPOTS = {
  alley:  { id: 'alley',  emoji: '🏮', name: '골목 어귀', desc: '늘 하던 자리 · 특별한 변화 없음', spawnMul: 1, patienceMul: 1, tipMul: 1, tipFlat: 0, weights: {} },
  school: { id: 'school', emoji: '🏫', name: '학교 앞',   desc: '손님이 자주 와요 · 대신 급해요 (대기 −20%)', spawnMul: 0.7, patienceMul: 0.8, tipMul: 1, tipFlat: 0, weights: { busy: 1.6 } },
  market: { id: 'market', emoji: '🧺', name: '시장 입구', desc: '단체(2개 주문) 손님이 많아요 · 대기 +10%', spawnMul: 1.1, patienceMul: 1.1, tipMul: 1, tipFlat: 0, weights: { group: 3.5 } },
  park:   { id: 'park',   emoji: '🌳', name: '공원',     desc: '팁 1.5배 + 서빙마다 200원 · 손님은 뜸해요', spawnMul: 1.3, patienceMul: 1.1, tipMul: 1.5, tipFlat: 200, weights: {} },
};
export const SPOT_ORDER = ['alley', 'school', 'market', 'park'];

// ---------- 이름 있는 손님 ----------
// key(모델 성별) · age · seed 를 고정해 언제 와도 같은 모습
export const REGULARS = {
  minji: { id: 'minji', emoji: '🎒', name: '민지 학생', type: 'normal', key: 'female', age: 'student', seed: 11, ing: 'cheese', lines: [
    '처음 왔어요! 치즈 호떡 하나 주세요!',
    '내일 시험이에요… 치즈 호떡 먹고 힘낼래요!',
    '사장님 덕분에 시험 잘 봤어요! 친구 것까지 두 개요!'] },
  park: { id: 'park', emoji: '👴', name: '박 할아버지', type: 'normal', key: 'male', age: 'senior', seed: 23, ing: 'seed', lines: [
    '씨앗 호떡 하나 주시게.',
    '우리 할멈이 씨앗 호떡을 참 좋아했지…',
    '오늘은 손주가 온다네. 두 개 부탁하네!'] },
  kim: { id: 'kim', emoji: '💼', name: '김 대리', type: 'busy', key: 'male', age: 'adult', seed: 37, ing: 'honey', lines: [
    '빨리 되나요? 꿀 호떡이요!',
    '오늘도 야근이에요… 이게 저녁이에요.',
    '저 승진했어요! 팀원 것까지 부탁해요!'] },
  sunhee: { id: 'sunhee', emoji: '🧣', name: '순희 이모', type: 'gourmet', key: 'female', age: 'adult', seed: 42, ing: 'honey', lines: [
    '여기 호떡 잘한다며? 어디 맛 좀 볼까.',
    '나도 젊을 때 시장에서 장사했어. 고생이 많아.',
    '반상회에 가져갈 거야. 제대로 부탁해!'] },
};
export const REGULAR_ORDER = ['minji', 'park', 'kim', 'sunhee'];
export const DALIA = { id: 'dalia', emoji: '🐻', name: '달리아', type: 'normal', bonus: 3000, rep: 3, lines: [
  '안녕하세요, 달리아TV예요! 오늘 영상 찍으러 왔어요!',
  '곰돌이가 호떡 먹고 싶대요!',
  '구독자분들, 여기 호떡 맛집이에요!'] };
export const whoDef = (id) => (id === 'dalia' ? DALIA : REGULARS[id] || null);

export const FRIEND_LV = [0, 2, 5];      // 누적 서빙 횟수 → 친밀도 0 · 1(사연) · 2(특별 주문)
export const ORDER_BONUS = 2000;         // 특별 주문 완료 보너스
export const ORDER_RATE = 0.6;
export const WHO_RATE = { dalia: 0.06, regular: 0.22 };

export function custLabel(c) { const w = c && c.who && whoDef(c.who); return w ? w.name : (CUST[c.type] || CUST.normal).label; }
export function custEmoji(c) { const w = c && c.who && whoDef(c.who); return w ? w.emoji : (CUST[c.type] || CUST.normal).emoji; }

// ---------- 저장 ----------
function blank() { return { friends: {}, spot: 'alley', shopName: '', daily: null, daliaVisits: 0 }; }
let cache = null;
export function data() {
  if (cache) return cache;
  cache = blank();
  try {
    const d = JSON.parse(lsGet(LS_EXTRAS) || 'null');
    if (d && typeof d === 'object') {
      for (const id of REGULAR_ORDER) { const n = Math.round(Number(d.friends && d.friends[id]) || 0); if (n > 0) cache.friends[id] = n; }
      if (SPOTS[d.spot]) cache.spot = d.spot;
      cache.shopName = cleanText(d.shopName || '', 10);
      cache.daliaVisits = Math.max(0, Math.round(Number(d.daliaVisits) || 0));
      if (d.daily && typeof d.daily === 'object') cache.daily = d.daily;
    }
  } catch (e) {}
  return cache;
}
function save() { lsSet(LS_EXTRAS, JSON.stringify(data())); }

export const friendCount = (id) => data().friends[id] || 0;
export function friendLevel(id) { const n = friendCount(id); return n >= FRIEND_LV[2] ? 2 : (n >= FRIEND_LV[1] ? 1 : 0); }
export const spotId = () => data().spot;
export const spot = () => SPOTS[data().spot] || SPOTS.alley;
export function setSpot(id) { if (!SPOTS[id]) return false; data().spot = id; save(); return true; }
export const shopName = () => data().shopName;
export function setShopName(v) { data().shopName = cleanText(v || '', 10); save(); return data().shopName; }
export function shopArt() { const s = lsGet(LS_ART); return s.startsWith('data:image/') ? s : ''; }
export function setShopArt(dataUrl) {
  if (!dataUrl) { try { localStorage.removeItem(LS_ART); } catch (e) {} return true; }
  lsSet(LS_ART, dataUrl);
  return lsGet(LS_ART) === dataUrl;
}

// ---------- 이름 있는 손님 고르기 ----------
// rate: { dalia, regular } — 지정하지 않으면 WHO_RATE
export function rollWho(o) {
  if (o.mode !== 'sim' && o.mode !== 'solo') return null;
  const rate = o.rate || WHO_RATE;
  const r = Math.random();
  if (r < rate.dalia) return (!o.daliaCame && o.spawned >= (o.rate ? 0 : 3)) ? 'dalia' : null;
  if (r < rate.dalia + rate.regular) {
    const free = REGULAR_ORDER.filter((id) => !o.present.includes(id));
    if (free.length) return free[Math.floor(Math.random() * free.length)];
  }
  return null;
}
// 서빙을 끝낸 이름 손님 → { bonus, rep, levelUp, line }
export function finishVisit(c) {
  if (c.who === 'dalia') { data().daliaVisits += 1; save(); return { bonus: DALIA.bonus, rep: DALIA.rep, levelUp: 0, line: '' }; }
  const def = REGULARS[c.who];
  if (!def) return { bonus: 0, rep: 0, levelUp: 0, line: '' };
  const before = friendLevel(c.who);
  data().friends[c.who] = friendCount(c.who) + 1;
  save();
  const after = friendLevel(c.who);
  return { bonus: c.order ? ORDER_BONUS : 0, rep: 1, levelUp: after > before ? after : 0, line: after > before ? def.lines[after] : '' };
}

// ---------- 오늘의 미션 — 날짜마다 3개, 하루에 한 번씩 보상 ----------
export const DAILY_POOL = [
  { id: 'cheese',  emoji: '🧀', text: '치즈 호떡 10개 팔기',   goal: 10, reward: 2000, hit: (e) => e.ing === 'cheese' },
  { id: 'seed',    emoji: '🌻', text: '씨앗 호떡 10개 팔기',   goal: 10, reward: 2000, hit: (e) => e.ing === 'seed' },
  { id: 'honey',   emoji: '🍯', text: '꿀 호떡 12개 팔기',     goal: 12, reward: 2000, hit: (e) => e.ing === 'honey' },
  { id: 'serve',   emoji: '🥞', text: '호떡 25개 팔기',        goal: 25, reward: 2500, hit: () => true },
  { id: 'perfect', emoji: '✨', text: '완벽 호떡 6개 팔기',    goal: 6,  reward: 3000, hit: (e) => !!e.perfect },
  { id: 'special', emoji: '🧂', text: '특제 토핑 요청 3번 맞추기', goal: 3, reward: 2000, hit: (e) => !!e.special },
  { id: 'regular', emoji: '❤️', text: '단골에게 호떡 3개 팔기', goal: 3, reward: 2500, hit: (e) => !!e.who },
];
export function todayKey(d) {
  const t = d || new Date();
  return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
}
export function dailyPick(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
  const pool = DAILY_POOL.slice(), out = [];
  while (out.length < 3) {
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    out.push(pool.splice(h % pool.length, 1)[0]);
  }
  return out;
}
function dailyState() {
  const d = data(), key = todayKey();
  if (!d.daily || d.daily.date !== key) d.daily = { date: key, prog: {}, done: {} };
  d.daily.prog = d.daily.prog || {}; d.daily.done = d.daily.done || {};
  return d.daily;
}
export function dailyList() {
  const st = dailyState();
  return dailyPick(st.date).map((m) => ({ id: m.id, emoji: m.emoji, text: m.text, goal: m.goal, reward: m.reward,
    progress: Math.min(m.goal, st.prog[m.id] || 0), done: !!st.done[m.id] }));
}
// 서빙 1개 → 이번에 새로 완료한 미션 목록
export function dailyServe(ev) {
  const st = dailyState(), out = [];
  for (const m of dailyPick(st.date)) {
    if (st.done[m.id] || !m.hit(ev)) continue;
    st.prog[m.id] = (st.prog[m.id] || 0) + 1;
    if (st.prog[m.id] >= m.goal) { st.done[m.id] = true; out.push(m); }
  }
  save();
  return out;
}
