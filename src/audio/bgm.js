// 달콤 바삭 호떡 타이쿤 — 절차적 포장마차 BGM (토글 가능)
// 겨울 밤 포장마차 감성: 따뜻한 마림바/벨 멜로디 + 부드러운 패드 + 멀리서 들리는 바람 소리. 외부 음원 없음.
import { S } from '../state.js';
import { ensureAudio, logSfx } from './sfx.js';

let timer = 0, step = 0, nextT = 0;
let out = null;

// 다장조 펜타토닉 계열 잔잔한 멜로디 (MIDI 노트, 0 = 쉼)
const MELODY = [76, 79, 81, 79, 76, 74, 72, 0, 74, 76, 79, 76, 74, 72, 74, 0,
                76, 79, 81, 84, 81, 79, 76, 0, 74, 72, 69, 72, 74, 76, 72, 0];
const BASS = [48, 0, 0, 0, 43, 0, 0, 0, 45, 0, 0, 0, 41, 0, 0, 0,
              48, 0, 0, 0, 45, 0, 0, 0, 43, 0, 0, 0, 41, 0, 0, 0];
const STEP_MS = 190;

function note(n) { return 440 * Math.pow(2, (n - 69) / 12); }

function scheduleNote(a, t, n, dur, type, v) {
  try {
    const o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(note(n), t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v * S.cfg.vol / 100), t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out || a.destination);
    o.start(t); o.stop(t + dur + 0.05);
  } catch (e) {}
}

function tick() {
  const a = ensureAudio();
  if (!a || !S.cfg.bgm) return;
  try {
    if (!out) {
      out = a.createGain(); out.gain.value = 0.9;
      const dly = a.createDelay(0.5); dly.delayTime.value = 0.28;
      const fb = a.createGain(); fb.gain.value = 0.22;
      out.connect(a.destination); out.connect(dly); dly.connect(fb); fb.connect(dly); dly.connect(a.destination);
    }
    const now = a.currentTime;
    if (nextT < now) nextT = now + 0.05;
    while (nextT < now + 0.5) {
      const i = step % MELODY.length;
      const m = MELODY[i];
      if (m) scheduleNote(a, nextT, m, 0.24, 'triangle', 0.075);
      if (i % 4 === 2 && m) scheduleNote(a, nextT + STEP_MS / 1000 * 0.5, m + 12, 0.12, 'sine', 0.025);
      const b = BASS[i];
      if (b) scheduleNote(a, nextT, b, 0.55, 'sine', 0.10);
      if (i % 8 === 0) { // 따뜻한 패드
        scheduleNote(a, nextT, 60, 1.5, 'sine', 0.03);
        scheduleNote(a, nextT, 64, 1.5, 'sine', 0.025);
        scheduleNote(a, nextT, 67, 1.5, 'sine', 0.025);
      }
      nextT += STEP_MS / 1000;
      step++;
    }
  } catch (e) {}
}

export function startBgm() {
  if (timer) return;
  logSfx('bgm_on');
  ensureAudio();
  nextT = 0;
  timer = setInterval(tick, 200);
}
export function stopBgm() {
  if (!timer) return;
  clearInterval(timer); timer = 0;
  logSfx('bgm_off');
}
export function isBgmOn() { return !!timer; }
