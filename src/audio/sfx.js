// 달콤 바삭 호떡 타이쿤 — Web Audio 절차적 효과음 (외부 음원 없음)
// "언제 뒤집어야 좋을지 소리로 알면 재밌으니깐" — 뒤집기/완성/타기 직전 신호음을 눈으로 안 보고도 구분되게 설계.
// 모든 호출은 window.__ht.sfxLog(S.sfxLog)에 {name, t, at, ...info} 로 기록된다(테스트·디버그용).
import { S } from '../state.js';

let AC = null;
let NOISE = null;
let sizzleNode = null;     // { src, g, flt, on }
let sizzleTarget = 0, sizzleCur = 0;

export function ensureAudio() {
  try {
    if (!AC) { const C = window.AudioContext || window.webkitAudioContext; if (C) AC = new C(); }
    if (AC && AC.state === 'suspended') AC.resume();
  } catch (e) { AC = null; }
  return AC;
}
export function getAC() { return AC; }

export function logSfx(name, info) {
  const e = { name, t: Math.round(performance.now()), at: Date.now() };
  if (info) Object.assign(e, info);
  S.sfxLog.push(e);
  if (S.sfxLog.length > 1200) S.sfxLog.splice(0, S.sfxLog.length - 1200);
  return e;
}

function ctx() {
  if (!S.cfg.snd) return null;
  const a = ensureAudio();
  if (!a) return null;
  if (a.state === 'suspended') { try { a.resume(); } catch (e) {} }
  return a;
}
function vol(v) { return Math.max(0.0003, v * (S.cfg.vol / 100)); }

// 기본 오실레이터 톤 (주파수 스윕 지원)
export function tone(f, d, type, v, t0, f2) {
  const a = ctx(); if (!a) return;
  try {
    const t = a.currentTime + (t0 || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(Math.max(30, f), t);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol(v || 0.15), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(a.destination);
    o.start(t); o.stop(t + d + 0.03);
  } catch (e) {}
}
function noiseBuf(a) {
  if (NOISE && NOISE.sampleRate === a.sampleRate) return NOISE;
  const len = Math.floor(a.sampleRate * 1.0);
  const b = a.createBuffer(1, len, a.sampleRate), ch = b.getChannelData(0);
  for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
  NOISE = b; return b;
}
// 필터 통과 노이즈 (지글지글·치이익·푸쉬쉬·바람)
export function noise(d, v, t0, f0, f1, q, type) {
  const a = ctx(); if (!a) return;
  try {
    const t = a.currentTime + (t0 || 0);
    const src = a.createBufferSource(); src.buffer = noiseBuf(a); src.loop = true;
    const flt = a.createBiquadFilter(); flt.type = type || 'bandpass'; flt.Q.value = q || 1.1;
    flt.frequency.setValueAtTime(Math.max(30, f0 || 800), t);
    if (f1) flt.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + d);
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol(v || 0.1), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.connect(flt); flt.connect(g); g.connect(a.destination);
    src.start(t, Math.random() * 0.3, d + 0.06); src.stop(t + d + 0.06);
  } catch (e) {}
}

// ---- 지글지글 앰비언트 (불판 위에서 굽는 소리) ----
export function startSizzle() {
  logSfx('sizzle_start');
  const a = ctx(); if (!a) { sizzleNode = { on: true, g: null }; return; }
  try {
    if (sizzleNode && sizzleNode.g) return;
    const src = a.createBufferSource(); src.buffer = noiseBuf(a); src.loop = true;
    const flt = a.createBiquadFilter(); flt.type = 'bandpass'; flt.frequency.value = 4200; flt.Q.value = 0.9;
    const hp = a.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
    const g = a.createGain(); g.gain.value = 0.0001;
    src.connect(flt); flt.connect(hp); hp.connect(g); g.connect(a.destination);
    src.start();
    sizzleNode = { src, g, flt, on: true };
    sizzleTarget = 1; sizzleCur = 0;
  } catch (e) { sizzleNode = { on: true, g: null }; }
}
export function setSizzle(level) {   // 0..1 (굽는 칸 수에 비례)
  sizzleTarget = Math.max(0, Math.min(1, level));
}
export function stopSizzle() {
  if (sizzleNode && sizzleNode.on) { sizzleNode.on = false; logSfx('sizzle_stop'); }
  sizzleTarget = 0;
}
// 매 프레임 호출: 지글지글 볼륨 부드럽게 추적
export function pumpSizzle(dt) {
  if (!sizzleNode || !sizzleNode.g) { sizzleCur += (sizzleTarget - sizzleCur) * Math.min(1, dt / 200); return; }
  sizzleCur += (sizzleTarget - sizzleCur) * Math.min(1, dt / 180);
  try {
    const a = getAC(); if (!a) return;
    const base = sizzleCur * 0.085 * (S.cfg.vol / 100);
    sizzleNode.g.gain.setTargetAtTime(Math.max(0.0001, base), a.currentTime, 0.08);
    sizzleNode.flt.frequency.setTargetAtTime(3600 + Math.sin(a.currentTime * 7.3) * 700, a.currentTime, 0.05);
  } catch (e) {}
}

// =============== 효과음 모음 ===============
// 반죽 올리기: 탁/퐁
export function sfxPlace(hole) {
  logSfx('place', hole !== undefined ? { hole } : null);
  tone(240, 0.11, 'sine', 0.22, 0, 130);
  tone(520, 0.07, 'triangle', 0.10, 0.01, 300);
  noise(0.09, 0.09, 0, 500, 220, 0.9, 'lowpass');
}
// ===== 2차 리얼 손맛 사운드 =====
// 스푼으로 속을 퍼는 소리 (쇠 스푼 긁힘 + 퐁)
export function sfxScoop(ing) {
  logSfx('scoop', ing ? { ing } : null);
  noise(0.085, 0.09, 0, 3900, 1200, 2.4, 'bandpass');
  tone(760, 0.05, 'sine', 0.06, 0, 520);
  tone(1320, 0.045, 'triangle', 0.05, 0.06, 980);
  noise(0.05, 0.06, 0.07, 900, 420, 1.2, 'lowpass');
}
// 속을 반죽 안에 쏙 넣는 소리
export function sfxDrop() {
  logSfx('drop');
  tone(620, 0.055, 'sine', 0.09, 0, 360);
  noise(0.055, 0.055, 0, 900, 380, 1.0, 'lowpass');
}
// 반죽을 손으로 오므리는 소리(쫀득~)
export function sfxFold() {
  logSfx('fold');
  noise(0.11, 0.075, 0, 340, 150, 0.8, 'lowpass');
  tone(250, 0.09, 'sine', 0.10, 0, 155);
  noise(0.075, 0.055, 0.09, 300, 190, 1.0, 'lowpass');
  tone(210, 0.07, 'sine', 0.07, 0.11, 140);
}
// 누르개로 꾹 누를 때 길게 이어지는 치이이익~ 압착음(홀드 시작에 재생)
export function sfxPressHold(hole, ms) {
  const dur = Math.max(0.2, (ms || 460) / 1000);
  logSfx('press_hold', Object.assign({}, hole !== undefined ? { hole } : null, { ms: Math.round(dur * 1000) }));
  noise(dur, 0.20, 0, 700, 3500, 2.9, 'bandpass');
  tone(1500, dur, 'sawtooth', 0.032, 0, 2500);
  noise(0.14, 0.06, 0, 5200, 2800, 1.4, 'bandpass');
}
// 누르개 압착 마무리: 완벽은 밝은 소리, 두툼은 아쉬운 낮은 소리, 과압/터짐은 둔탁한 지글
// (5차: quality 문자열 'perfect'|'light'|'over'|'burst' 를 그대로 받는다)
export function sfxPressDone(quality) {
  const q = typeof quality === 'string' ? quality : (quality ? 'perfect' : 'light');
  logSfx('press_done', { perfect: q === 'perfect', quality: q });
  noise(0.13, 0.09, 0, 1100, 560, 1.0, 'bandpass');
  if (q === 'perfect') { tone(1175, 0.08, 'triangle', 0.15, 0, 1175); tone(1568, 0.13, 'triangle', 0.13, 0.07, 1568); }
  else if (q === 'over') { tone(392, 0.12, 'sawtooth', 0.10, 0, 300); tone(330, 0.1, 'sawtooth', 0.08, 0.1, 247); }
  else if (q === 'burst') { tone(170, 0.2, 'sawtooth', 0.15, 0, 80); }
  else { tone(330, 0.12, 'sawtooth', 0.10, 0, 235); }
}
// 5차(리얼리티): 과압 경고 떨림 · 속 터짐(지글지글) · 기름 부족 달라붙음 · 매끄러운 이탈 반짝
export function sfxPressWarn(hole) {
  logSfx('press_warn', hole !== undefined ? { hole } : null);
  tone(880, 0.07, 'square', 0.11, 0, 880);
  tone(1046, 0.09, 'square', 0.10, 0.09, 1046);
}
export function sfxPressBurst(ing) {
  logSfx('press_burst', ing ? { ing } : null);
  noise(0.26, 0.20, 0, 1900, 520, 0.8, 'lowpass');
  tone(240, 0.16, 'sawtooth', 0.16, 0, 110);
  noise(0.55, 0.13, 0.06, 3400, 1300, 2.4, 'bandpass');   // 지글지글 눌어붙는 기름 소리
}
export function sfxPressStick() {
  logSfx('press_stick');
  noise(0.18, 0.12, 0, 2400, 700, 1.4, 'bandpass');
  tone(300, 0.12, 'sine', 0.09, 0.05, 190);
}
export function sfxPressGloss() {
  logSfx('press_gloss');
  tone(1760, 0.08, 'sine', 0.10, 0, 2093);
  tone(2637, 0.12, 'sine', 0.07, 0.05, 2637);
  noise(0.06, 0.05, 0, 5000, 3000, 2.2, 'bandpass');
}
// '바삭하게 구워주세요' 취향 맞춤 칭찬 팡파르
export function sfxPrefMatch() {
  logSfx('pref_match');
  [1318, 1568, 2093, 2637].forEach((f, i) => tone(f, 0.14, 'triangle', 0.16, i * 0.06));
}
// 종이컵/기름종이 봉투에 쏙 담는 바스락 소리
export function sfxPack() {
  logSfx('pack');
  noise(0.15, 0.10, 0, 2600, 5200, 1.4, 'bandpass');
  noise(0.10, 0.08, 0.09, 4200, 2100, 1.8, 'bandpass');
  tone(1240, 0.05, 'triangle', 0.05, 0.02, 1680);
}
// ===== v25: 도마 직접 빚기 · ✨ 속 듬뿍 · 집게/종이컵 포장 소리 =====
// 반죽을 밀대로 넓게 펴는 소리(밀대가 도마 위를 스르륵)
export function sfxBoardFlat() {
  logSfx('board_flat');
  noise(0.16, 0.08, 0, 380, 170, 0.9, 'lowpass');
  tone(190, 0.10, 'sine', 0.08, 0, 140);
  noise(0.10, 0.05, 0.07, 520, 260, 0.9, 'lowpass');
}
// 속을 한 스푼 더 — '✨ 속 듬뿍' (스푼 긁힘 + 쏙 + 반짝)
export function sfxExtraFill(ing) {
  logSfx('extra_fill', ing ? { ing } : null);
  noise(0.08, 0.08, 0, 4100, 1400, 2.4, 'bandpass');
  tone(700, 0.05, 'sine', 0.07, 0, 520);
  tone(1046, 0.07, 'triangle', 0.10, 0.05, 1568);
  tone(1568, 0.10, 'triangle', 0.09, 0.11, 2093);
  noise(0.06, 0.06, 0.05, 900, 420, 1.2, 'lowpass');
}
// 집게로 호떡을 집는 '짤그락' (스테인리스 집게 두 쪽이 톡)
export function sfxTongs() {
  logSfx('tongs');
  tone(1840, 0.035, 'triangle', 0.10, 0, 1620);
  noise(0.045, 0.05, 0, 4600, 2800, 2.2, 'bandpass');
  tone(2240, 0.03, 'triangle', 0.07, 0.055, 2060);
}
// 종이컵(종이 봉투)에 반 접어 쏙 끼우는 바스락 포장 소리
export function sfxPaperRustle(ing) {
  logSfx('paper_rustle', ing ? { ing } : null);
  noise(0.20, 0.12, 0, 2500, 5200, 1.5, 'bandpass');
  noise(0.16, 0.10, 0.07, 4400, 2000, 1.9, 'bandpass');
  noise(0.12, 0.07, 0.16, 3200, 1600, 1.6, 'bandpass');
  tone(1320, 0.05, 'triangle', 0.06, 0.03, 1760);
  tone(900, 0.07, 'sine', 0.05, 0.10, 1180);
}
// 동전 짤랑~ 정산음
export function sfxCoin() {
  logSfx('coin');
  [0, 0.05, 0.11, 0.18].forEach((t, i) => {
    tone(2360 + i * 180, 0.12, 'triangle', 0.13, t, 2360 + i * 180);
    tone(3520 + i * 140, 0.08, 'sine', 0.06, t + 0.01, 3520 + i * 140);
  });
  noise(0.06, 0.07, 0, 6600, 4200, 2.4, 'bandpass');
  noise(0.05, 0.05, 0.12, 5200, 3600, 2.2, 'bandpass');
}
// 도마에 새 생반죽 올리기
export function sfxDoughRefill() {
  logSfx('dough_refill');
  tone(225, 0.08, 'sine', 0.10, 0, 150);
  noise(0.07, 0.05, 0, 500, 240, 0.8, 'lowpass');
}
// 재료 선택: 띵 (작게)
export function sfxSelect(ing) { logSfx('select', ing ? { ing } : null); tone(660, 0.06, 'triangle', 0.08, 0, 880); }
// ===== 3차: 기름 붓기 · 추가 뒤집기 사운드 =====
// 기름병으로 통철판에 기름을 부을 때: 치이익~ + 지글 + 꿀렁
export function sfxOilPour() {
  logSfx('oil_pour');
  noise(0.55, 0.20, 0, 1400, 5200, 1.7, 'bandpass');
  noise(0.34, 0.10, 0.08, 3000, 6200, 2.3, 'bandpass');
  tone(1700, 0.28, 'sawtooth', 0.028, 0.02, 2600);
  tone(420, 0.16, 'sine', 0.07, 0.42, 300);
}
// 기름 부족 경고: 낮게 두 번
export function sfxOilLow() {
  logSfx('oil_low');
  tone(520, 0.12, 'square', 0.10, 0, 420);
  tone(420, 0.14, 'square', 0.10, 0.15, 330);
}
// 누른 뒤의 뒤집기: 뒤집개 '슥' → 철판에 내려앉으며 '치익~'
export function sfxFlipMore(hole, round) {
  logSfx('flip', Object.assign({}, hole !== undefined ? { hole } : null, round !== undefined ? { round } : null));
  noise(0.16, 0.10, 0, 1400, 3600, 2.2, 'bandpass');     // 뒤집개 '슥'
  noise(0.08, 0.13, 0.34, 500, 220, 1.0, 'bandpass');    // 철썩 내려앉음
  noise(0.55, 0.16, 0.36, 5600, 2600, 1.4, 'bandpass');  // 치이익~
  tone(1046, 0.07, 'triangle', 0.12, 0.05, 1318);
  tone(1318, 0.09, 'triangle', 0.09, 0.12, 1568);
}
// 황금 구간 도달 (앞면 → 뒤집기 신호): 밝고 경쾌한 '띡띡!'
export function sfxFlipReady(hole) {
  logSfx('flip_ready', hole !== undefined ? { hole } : null);
  tone(1175, 0.09, 'triangle', 0.22, 0, 1175);
  tone(1568, 0.14, 'triangle', 0.22, 0.085, 1568);
  tone(1568, 0.12, 'sine', 0.10, 0.085, 1900);
}
// 황금 구간 도달 (뒷면 → 건지기/완성 신호): 맑은 종소리 '칭~'
export function sfxDoneReady(hole) {
  logSfx('done_ready', hole !== undefined ? { hole } : null);
  tone(1568, 0.45, 'sine', 0.24, 0, 1568);
  tone(2349, 0.32, 'sine', 0.10, 0.01, 2349);
  tone(3136, 0.25, 'triangle', 0.06, 0.01, 3136);
}
// 타기 직전 경고: 삐빗! (긴박)
export function sfxWarn(hole) {
  logSfx('warn', hole !== undefined ? { hole } : null);
  tone(1318, 0.055, 'square', 0.13, 0, 1318);
  tone(1318, 0.055, 'square', 0.13, 0.085, 1318);
}
// 너무 이른 탭: 부저
export function sfxErr() { logSfx('err'); tone(160, 0.14, 'sawtooth', 0.14, 0, 110); }
// 누르개로 누르며 뒤집기: 치이익~ 압착음 + 띡!
export function sfxPressFlip(hole) {
  logSfx('press', hole !== undefined ? { hole } : null);
  noise(0.30, 0.17, 0, 900, 3200, 2.6, 'bandpass');    // 치이익~
  tone(1480, 0.26, 'sawtooth', 0.035, 0, 2100);
  noise(0.07, 0.10, 0.27, 1400, 600, 1.2, 'bandpass');
  logSfx('flip', hole !== undefined ? { hole } : null);
  tone(988, 0.08, 'triangle', 0.2, 0.28, 1318);         // 띡!
  tone(1318, 0.10, 'triangle', 0.14, 0.34, 1318);
}
// 건져내기(종이컵으로): 칭~ + 바스락
export function sfxLift(hole) {
  logSfx('lift', hole !== undefined ? { hole } : null);
  tone(1318, 0.14, 'triangle', 0.2, 0, 1760);
  tone(1760, 0.2, 'sine', 0.18, 0.09, 1760);
  noise(0.12, 0.08, 0, 2400, 1200, 0.7, 'bandpass');
}
// 탔을 때: 푸쉬쉬 + 둔탁
export function sfxBurn(hole) {
  logSfx('burn', hole !== undefined ? { hole } : null);
  noise(0.45, 0.22, 0, 2600, 300, 0.7, 'lowpass');
  tone(150, 0.3, 'sine', 0.2, 0, 60);
  tone(220, 0.12, 'sawtooth', 0.08, 0.02, 90);
}
// 탄 호떡 버리기
export function sfxDiscard() { logSfx('discard'); noise(0.12, 0.1, 0, 700, 300, 0.8, 'lowpass'); }
// 손님 서빙: 딸랑~! (동전/캐셔)
export function sfxServe(info) {
  logSfx('serve', info || null);
  tone(1318, 0.22, 'triangle', 0.2, 0, 1318);
  tone(1760, 0.22, 'triangle', 0.2, 0.07, 1760);
  tone(2093, 0.34, 'sine', 0.2, 0.14, 2093);
  noise(0.06, 0.10, 0.0, 5200, 3200, 2.0, 'bandpass');
  noise(0.05, 0.07, 0.11, 6400, 4200, 2.4, 'bandpass');
}
export function sfxTip() { logSfx('tip'); tone(2637, 0.16, 'sine', 0.16, 0, 2637); tone(3136, 0.2, 'sine', 0.1, 0.05, 3136); }
export function sfxCombo(n) {
  logSfx('combo', { n });
  const base = 523.25 * Math.pow(2, Math.min(12, Math.max(0, n - 1)) / 12);
  tone(base, 0.08, 'triangle', 0.16, 0);
  tone(base * 1.5, 0.12, 'triangle', 0.14, 0.06);
}
// 골든 피버 진입 fanfare
export function sfxFever() {
  logSfx('fever');
  [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, 0.22, 'triangle', 0.2, i * 0.07));
  noise(0.5, 0.10, 0, 600, 4000, 0.8, 'bandpass');
}
export function sfxFeverEnd() { logSfx('fever_end'); tone(660, 0.18, 'triangle', 0.12, 0, 440); }
// 손님 인내심 만료
export function sfxCustLeave(bomb) { logSfx(bomb ? 'bomb_leave' : 'cust_leave'); tone(330, 0.16, 'sawtooth', 0.12, 0, 180); tone(220, 0.24, 'sawtooth', 0.1, 0.1, 130); }
// 방해 공격 발사
export function sfxAttackLaunch(kind) {
  logSfx('attack_' + kind, { kind });
  noise(0.28, 0.16, 0, 400, 2600, 1.0, 'bandpass');
  if (kind === 'fire') { tone(180, 0.3, 'sawtooth', 0.12, 0, 520); }
  else if (kind === 'smoke') { noise(0.4, 0.14, 0.05, 1800, 600, 0.7, 'bandpass'); }
  else if (kind === 'freeze') { tone(2093, 0.1, 'sine', 0.14, 0.05, 2637); tone(2637, 0.16, 'sine', 0.12, 0.13, 3136); }
  else if (kind === 'rush') { tone(392, 0.12, 'square', 0.12, 0.05, 523); tone(523, 0.12, 'square', 0.12, 0.17, 659); tone(659, 0.18, 'square', 0.12, 0.29, 784); }
}
// 방해 공격 피격
export function sfxAttackHit(kind) {
  logSfx('hit_' + kind, { kind });
  if (kind === 'fire') { noise(0.4, 0.2, 0, 300, 1800, 0.6, 'lowpass'); tone(120, 0.35, 'sawtooth', 0.16, 0, 300); }
  else if (kind === 'smoke') { noise(0.5, 0.16, 0, 1200, 400, 0.5, 'bandpass'); tone(180, 0.3, 'sine', 0.08, 0, 120); }
  else if (kind === 'freeze') { tone(1568, 0.12, 'sine', 0.18, 0, 1568); tone(2093, 0.16, 'sine', 0.14, 0.08, 2093); noise(0.2, 0.08, 0, 5000, 2000, 1.5, 'bandpass'); }
  else if (kind === 'rush') { tone(196, 0.16, 'square', 0.14, 0, 196); tone(196, 0.16, 'square', 0.14, 0.2, 196); tone(262, 0.22, 'square', 0.14, 0.4, 262); }
}
// 연기 닦기 / 얼음 깨기
export function sfxWipe() { logSfx('wipe'); noise(0.2, 0.12, 0, 900, 1800, 0.6, 'bandpass'); }
export function sfxIceHit(hp) { logSfx('ice_hit', { hp }); tone(2093, 0.07, 'triangle', 0.14, 0, 1700); noise(0.07, 0.1, 0, 4200, 2600, 1.6, 'bandpass'); }
export function sfxIceBreak() { logSfx('ice_break'); noise(0.3, 0.18, 0, 5200, 900, 1.0, 'bandpass'); tone(1760, 0.18, 'sine', 0.14, 0.02, 880); }
// UI / 결과
export function sfxUi() { logSfx('ui'); tone(880, 0.05, 'triangle', 0.08, 0, 880); }
export function sfxCount(n) { logSfx('count', { n }); tone(n > 0 ? 660 : 990, 0.14, 'triangle', 0.16, 0, n > 0 ? 660 : 1320); }
export function sfxWin() {
  logSfx('win');
  [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => tone(f, 0.3, 'triangle', 0.2, i * 0.11));
}
export function sfxLose() {
  logSfx('lose');
  [440, 392, 330, 261.6].forEach((f, i) => tone(f, 0.32, 'triangle', 0.16, i * 0.16));
}
export function sfxGolden() { logSfx('golden'); tone(2093, 0.08, 'triangle', 0.14, 0, 2093); tone(2637, 0.12, 'sine', 0.1, 0.05, 2637); }

// ===== 6차: 2.5D 골목 트럭 시뮬레이터 — 화재/소화기 · 인사 · 방해요소 · 시식 · 상점 =====
// 철판 화재 경고음 (삐오- 삐오-) / 불길 지지직
export function sfxFireAlarm() {
  logSfx('fire_alarm');
  tone(880, 0.16, 'square', 0.16, 0, 660); tone(880, 0.16, 'square', 0.16, 0.22, 660);
  tone(990, 0.2, 'square', 0.14, 0.46, 740);
  noise(0.5, 0.14, 0, 220, 1400, 0.5, 'lowpass');
}
export function sfxFireWarn() { logSfx('fire_warn'); tone(988, 0.1, 'square', 0.1, 0, 784); noise(0.22, 0.08, 0, 300, 1200, 0.6, 'lowpass'); }
// 빨간 미니 소화기 분말 분사 (쉬이이익~)
export function sfxFireSpray() { logSfx('fire_spray'); noise(0.42, 0.2, 0, 2400, 900, 0.7, 'highpass'); tone(1900, 0.14, 'sine', 0.05, 0, 1300); }
// 불 꺼짐 (치이익— 푸쉬쉬 + 안도 종소리)
export function sfxFireOut() { logSfx('fire_out'); noise(0.55, 0.16, 0, 3600, 500, 0.6, 'bandpass'); tone(523, 0.16, 'triangle', 0.14, 0.05, 784); tone(784, 0.22, 'triangle', 0.12, 0.18, 1046); }
// 손님 인사 (딩동~ 밝은 두 음)
export function sfxGreet() { logSfx('greet'); tone(659, 0.12, 'triangle', 0.14, 0, 659); tone(880, 0.18, 'triangle', 0.14, 0.1, 880); tone(1175, 0.2, 'sine', 0.08, 0.2, 1175); }
// 길고양이/비둘기 등장 · 쫓아냄 · 호떡 도둑
export function sfxPest(kind) { logSfx('pest', { kind: kind || 'cat' }); if (kind === 'dove') { tone(784, 0.08, 'sine', 0.12, 0, 1046); tone(1046, 0.1, 'sine', 0.1, 0.09, 1318); } else { tone(523, 0.18, 'triangle', 0.12, 0, 784); tone(659, 0.14, 'triangle', 0.1, 0.16, 523); } }
export function sfxPestShoo() { logSfx('pest_shoo'); tone(880, 0.12, 'triangle', 0.14, 0, 1318); noise(0.2, 0.12, 0, 900, 2600, 0.8, 'bandpass'); tone(1318, 0.16, 'sine', 0.1, 0.12, 1760); }
export function sfxPestSteal() { logSfx('pest_steal'); tone(440, 0.16, 'sawtooth', 0.12, 0, 220); tone(330, 0.24, 'sawtooth', 0.1, 0.14, 160); noise(0.2, 0.1, 0, 1400, 500, 0.7, 'bandpass'); }
// 찬바람 돌풍 · 천막 닫기 · 못 닫았을 때
export function sfxGust() { logSfx('gust'); noise(0.8, 0.16, 0, 500, 1800, 0.6, 'bandpass'); noise(0.6, 0.12, 0.2, 260, 900, 0.5, 'lowpass'); }
export function sfxGustClose() { logSfx('gust_close'); noise(0.22, 0.18, 0, 2600, 700, 0.7, 'bandpass'); tone(392, 0.1, 'triangle', 0.1, 0.04, 523); }
export function sfxGustMiss() { logSfx('gust_miss'); noise(0.5, 0.14, 0, 400, 1200, 0.5, 'bandpass'); tone(261, 0.22, 'triangle', 0.1, 0.1, 196); }
// 호떡 시식 돌리기 (종소리 팡파르)
export function sfxSample() { logSfx('sample'); [659, 880, 1046, 1318].forEach((f, i) => tone(f, 0.22, 'triangle', 0.16, i * 0.08)); noise(0.3, 0.1, 0.1, 1600, 3200, 1.0, 'bandpass'); }
// 업그레이드 구매 (카운터 '딩' + 동전)
export function sfxBuy() { logSfx('buy'); tone(1046, 0.1, 'triangle', 0.16, 0, 1046); tone(1318, 0.1, 'triangle', 0.14, 0.09, 1318); tone(1568, 0.24, 'triangle', 0.16, 0.18, 1568); noise(0.18, 0.08, 0, 3000, 1500, 1.2, 'bandpass'); }
// 일일 정산서 (계산기 두드림 → 완료 '딩동')
export function sfxSettle() { logSfx('settle'); noise(0.08, 0.1, 0, 800, 600, 0.8, 'bandpass'); noise(0.08, 0.1, 0.14, 800, 600, 0.8, 'bandpass'); tone(784, 0.14, 'triangle', 0.14, 0.3, 784); tone(1175, 0.26, 'triangle', 0.16, 0.42, 1175); }
export function sfxTrash() { logSfx('trash'); noise(0.18, 0.14, 0, 500, 180, 0.6, 'lowpass'); tone(150, 0.12, 'triangle', 0.1, 0.02, 110); }

// ===== v30: 🧂 시나몬 톡톡 — 시나몬 병 등장 · 톡톡 흔들기 · 완료 =====
// 시나몬 병이 톡 하고 떠오르며 '흔들 준비!' 알림 (가벼운 딩 + 병 속 가루 소리)
export function sfxCinnaReady() {
  logSfx('cinna_ready');
  tone(880, 0.09, 'triangle', 0.10, 0, 1175);
  tone(1175, 0.12, 'triangle', 0.09, 0.07, 1568);
  noise(0.20, 0.06, 0.02, 3600, 2400, 1.8, 'bandpass');
}
// 시나몬 병을 '톡톡' 흔들 때 — 가루가 쏴아 뿌려지는 짧은 소리 (2번 울리는 톡톡)
export function sfxCinnaShake(n, need) {
  logSfx('cinna_shake', { n: n || 1, need: need || 2 });
  noise(0.07, 0.12, 0, 5400, 3200, 1.9, 'bandpass');
  tone(1568, 0.05, 'triangle', 0.09, 0.008, 1318);
  noise(0.07, 0.11, 0.085, 4900, 2900, 1.9, 'bandpass');
  tone(1318, 0.06, 'triangle', 0.08, 0.095, 1046);
}
// 2/2 완료 — 시나몬 가루가 톡톡 얹히고 반짝
export function sfxCinnaDone() {
  logSfx('cinna_done');
  [1046, 1318, 1568, 2093].forEach((f, i) => tone(f, 0.16, 'triangle', 0.13, i * 0.06));
  noise(0.26, 0.08, 0.02, 3000, 5200, 1.4, 'bandpass');
}
// ===== v32: 🍯 꿀+ 즉시 토핑 — 꿀이 줄줄 내려앉는 소리 · 완료 =====
export function sfxHoneyShake() {
  logSfx('honey_shake');
  tone(740, 0.10, 'sine', 0.11, 0, 990);
  tone(990, 0.12, 'sine', 0.09, 0.07, 1320);
  noise(0.16, 0.05, 0.02, 1200, 600, 0.8, 'lowpass');
}
export function sfxHoneyDone() {
  logSfx('honey_done');
  [1175, 1480, 1760].forEach((f, i) => tone(f, 0.15, 'triangle', 0.12, i * 0.06));
  noise(0.18, 0.06, 0.01, 1400, 2600, 1.1, 'bandpass');
}
