// 손님 개성 — 나이대·머리모양·옷차림·색. 손님 번호(custId)로 정해져 같은 손님은 항상 같은 모습이다.
// 성별 모델(key)과 타입 상징 소품(서류가방·확성기·왕관·중절모)은 게임 판별용이라 그대로 둔다.
const AGES = ['adult', 'student', 'senior'];
const HEIGHT = { adult: 1, student: 0.95, senior: 0.96 };

const COATS = {
  adult:   [[0x3f6d8f, 0x2f5470], [0x6b4a6e, 0x52365a], [0x8a5a3a, 0x6d4329], [0x4a7a52, 0x365e3d], [0x6a6f7a, 0x50545e]],
  student: [[0xd8604a, 0xb44736], [0x4f8fd0, 0x3a70aa], [0xe0a83a, 0xbd8a26], [0x7a63c0, 0x5f4a9c], [0x3fa08a, 0x2f7f6d]],
  senior:  [[0x7a5560, 0x5e404a], [0x5c6248, 0x454a35], [0x66594c, 0x4c4238], [0x4f5f78, 0x3b485c]],
};
const HAIR = { adult: [0x2a1c12, 0x3d2616, 0x17120f, 0x6a4228], student: [0x1c1410, 0x4a2a18, 0x7a4a26], senior: [0xc9c5bf, 0x9d9892, 0xe2ded8] };
const SCARF = [0xd2533a, 0xd9a441, 0x3f8f7a, 0xe8d8c0, 0xb0486a, 0x4a6fb0];
const HATS = { adult: ['beanie', 'hair', 'earmuffs'], student: ['beanie', 'cap', 'earmuffs', 'hair'], senior: ['flatcap', 'hair', 'beanie'] };
const HAIRDO = { female: { adult: ['long', 'bun'], student: ['pigtails', 'long'], senior: ['bun'] }, male: { adult: ['short'], student: ['short'], senior: ['short'] } };
const TOPS = { adult: ['coat', 'padded', 'hoodie'], student: ['hoodie', 'padded'], senior: ['coat', 'padded'] };

function rng(seed) {
  let s = (Math.imul((seed | 0) + 1, 2654435761) >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export function pickLook(type, key, seed, base, fixedAge) {
  const r = rng(seed);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const signature = type === 'vip' || type === 'bomb';
  const age = signature || type === 'busy' ? 'adult' : fixedAge || AGES[(Math.abs(seed | 0) + 0) % AGES.length];
  const coat = pick(COATS[age]);
  const st = Object.assign({}, base, { hair: pick(HAIR[age]) });
  if (!signature && type !== 'busy') Object.assign(st, { coat: coat[0], coat2: coat[1], scarf: pick(SCARF), hat: coat[1] });
  if (type === 'normal' || type === 'group') st.hatType = pick(HATS[age]);
  const top = type === 'busy' || signature ? 'suit' : pick(TOPS[age]);
  if (top !== 'suit') st.accent = st.coat2;          // 넥타이를 셔츠색에 묻어 캐주얼하게
  return {
    age, st, top, hairdo: pick(HAIRDO[key][age]), heightK: HEIGHT[age],
    glasses: st.hatType === 'fedora' || (age === 'senior' && r() < 0.6),
    mustache: age === 'senior' && key === 'male' && r() < 0.6,
    backpack: age === 'student',
  };
}
