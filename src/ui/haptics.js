// v18: 모바일 햅틱(진동) — 뒤집기 · 압착 '딱 좋음'(퍼펙트) · 서빙 순간에 짧게 10~20ms 진동.
//  · navigator.vibrate 지원 여부를 반드시 확인하고, 미지원 브라우저에서는 조용히 넘어간다(에러 0).
//  · 소리 설정(효과음·BGM)과 무관하게 동작한다.
import { HAPTIC_MS } from '../config.js';
import { S } from '../state.js';

export function hapticSupported() {
  try { return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'; } catch (e) { return false; }
}

export function vibrate(kind) {
  const ms = (HAPTIC_MS && HAPTIC_MS[kind]) || 0;
  if (!ms) return false;
  const sup = hapticSupported();
  let ok = false, err = '';
  if (sup) {
    try { ok = navigator.vibrate(ms) !== false; } catch (e) { ok = false; err = String((e && e.message) || e); }
  } else {
    err = 'unsupported';
  }
  S.hapticLog = S.hapticLog || [];
  S.hapticLog.push({ kind, ms, ok, supported: sup, err, t: Math.round(typeof performance !== 'undefined' ? performance.now() : Date.now()) });
  if (S.hapticLog.length > 80) S.hapticLog.shift();
  return ok;
}

export function hapticStatus() {
  const log = S.hapticLog || [];
  const counts = { flip: 0, perfect: 0, serve: 0 };
  for (const e of log) if (counts[e.kind] !== undefined) counts[e.kind]++;
  return { supported: hapticSupported(), enabled: true, ms: Object.assign({}, HAPTIC_MS), count: log.length, counts, log: log.slice(-20) };
}
