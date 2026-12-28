// v23: 화면 방향 모드(자동 / 세로 고정 / 가로 고정) — 로비·게임 상단 툴바에서 직접 선택, localStorage 유지
//  · 가로 고정: (터치 기기에서) requestFullscreen() → screen.orientation.lock('landscape')
//    → 안드로이드 폰의 OS 자동 회전이 꺼져 있어도 가로로 고정되고 손목 흔들림에 세로로 튀지 않는다.
//  · 세로 고정: screen.orientation.lock('portrait')
//  · 자동: screen.orientation.unlock()
//  · iOS Safari 등 orientation.lock 미지원·거부 환경: 예외 없이 조용히 처리하고,
//    사용자가 가로 고정을 눌렀는데 화면이 아직 세로(innerWidth < innerHeight)면 1줄 안내 토스트를 띄운다.
import { lsGet, lsSet } from '../config.js';

export const LS_ORI = 'ht-ori-v1';
export const ORI_MODES = ['auto', 'portrait', 'landscape'];
export const ORI_LABEL = { auto: '자동', portrait: '세로 고정', landscape: '가로 고정' };
export const ORI_ICON = { auto: '🔄', portrait: '📱', landscape: '🖥' };
export const ORI_TOAST = {
  auto: '화면 방향: 자동 (기기 회전에 따라 바뀜)',
  portrait: '화면 방향: 세로 고정',
  landscape: '화면 방향: 가로 고정',
};
export const ORI_FALLBACK = {
  landscape: '아이폰은 기기 자동 회전을 켜고 가로로 눕혀 주세요',
  portrait: '화면 방향 고정을 지원하지 않아요 — 기기를 세로로 돌려 주세요',
};

const st = {
  mode: 'auto',
  log: [],              // [{ type, mode?, arg?, ok?, err?, fromUser?, t }]
  calls: [],            // [{ fn:'lock'|'unlock'|'fullscreen', arg, ok, err, t }]
  lastError: '',
  hasLockApi: false,
  hasFsApi: false,
  locked: null,         // 마지막으로 성공한 lock 대상 ('portrait' | 'landscape' | null)
  pending: 0,
  fallbackAt: 0,
  fallbackCount: 0,
  fallbackMessage: '',
  toastCount: 0,
  ui: { popOpen: false, label: ORI_LABEL.auto, text: ORI_ICON.auto + ' ' + ORI_LABEL.auto },
};
let _opts = { toast: null };

const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);
const pushLog = (e) => { e.t = now(); st.log.push(e); if (st.log.length > 60) st.log.shift(); return e; };
const record = (fn, arg, ok, err) => {
  const e = { fn, arg, ok, err: err || '', t: now() };
  st.calls.push(e); if (st.calls.length > 60) st.calls.shift();
  pushLog({ type: 'call', fn, arg, ok, err: err || '' });
  return e;
};
const errText = (e) => {
  if (!e) return '';
  const name = (e && e.name) ? e.name : 'Error';
  const msg = (e && e.message) ? String(e.message).slice(0, 80) : String(e).slice(0, 80);
  return name + ': ' + msg;
};

export function isTouchDevice() {
  try {
    if (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) return true;
    if (typeof window !== 'undefined' && 'ontouchstart' in window) return true;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) return true;
  } catch (e) {}
  return false;
}
function getSO() {
  try { return (typeof screen !== 'undefined' && screen.orientation) ? screen.orientation : null; } catch (e) { return null; }
}
function docEl() { return (typeof document !== 'undefined') ? document.documentElement : null; }

export function normalizeOriMode(m) {
  return ORI_MODES.indexOf(m) >= 0 ? m : 'auto';
}
export function loadOriMode() {
  let m = 'auto';
  try { m = normalizeOriMode(lsGet(LS_ORI)); } catch (e) {}
  st.mode = m;
  return m;
}
export function saveOriMode(m) {
  try { lsSet(LS_ORI, m); } catch (e) {}
}
export function oriUiSync() {
  st.ui.label = ORI_LABEL[st.mode];
  st.ui.text = ORI_ICON[st.mode] + ' ' + st.ui.label;
  return st.ui;
}
export function setOriPopOpen(v) {
  st.ui.popOpen = !!v;
  return st.ui.popOpen;
}

function showFallback(kind) {
  const msg = ORI_FALLBACK[kind];
  if (!msg) return;
  st.fallbackMessage = msg; st.fallbackAt = now(); st.fallbackCount++; st.toastCount++;
  pushLog({ type: 'fallback-toast', message: msg });
  try { if (typeof _opts.toast === 'function') _opts.toast(msg, 'info'); } catch (e) {}
}

// 실제 방향 잠금 수행 — lock() 은 일부 브라우저에서 Promise 가 아닌 undefined 를 돌려줄 수 있다
function doLock(target, fromUser) {
  const so = getSO();
  st.hasLockApi = !!(so && typeof so.lock === 'function');
  if (!st.hasLockApi) {
    st.lastError = 'lock-api-unsupported';
    record('lock', target, false, 'unsupported');
    pushLog({ type: 'lock-unsupported', target });
    if (fromUser) afterLock(target);
    return;
  }
  let ret;
  try {
    ret = so.lock(target);
  } catch (e) {
    st.lastError = errText(e);
    st.locked = null;
    record('lock', target, false, st.lastError);
    if (fromUser) afterLock(target);
    return;
  }
  st.pending++;
  Promise.resolve(ret).then(() => {
    st.pending = Math.max(0, st.pending - 1);
    st.locked = target; st.lastError = '';
    record('lock', target, true, '');
    pushLog({ type: 'lock-ok', arg: target });
  }).catch((e) => {
    st.pending = Math.max(0, st.pending - 1);
    st.lastError = errText(e);
    st.locked = null;
    record('lock', target, false, st.lastError);
    pushLog({ type: 'lock-fail', arg: target, err: st.lastError });
    if (fromUser) afterLock(target);
  });
}
// lock 이 끝내 실패했거나 미지원일 때 — 화면이 원하는 방향이 아니면 1줄 폴백 안내
function afterLock(target) {
  try {
    const w = (typeof window !== 'undefined') ? window.innerWidth : 0;
    const h = (typeof window !== 'undefined') ? window.innerHeight : 0;
    if (target === 'landscape' && w < h) showFallback('landscape');
    else if (target === 'portrait' && w > h) showFallback('portrait');
  } catch (e) {}
}
function doUnlock(fromUser) {
  const so = getSO();
  st.hasLockApi = !!(so && typeof so.lock === 'function');
  if (so && typeof so.unlock === 'function') {
    try {
      const ret = so.unlock();
      Promise.resolve(ret).then(() => {
        st.locked = null;
        record('unlock', '', true, '');
      }).catch((e) => {
        st.lastError = errText(e);
        record('unlock', '', false, st.lastError);
      });
    } catch (e) {
      st.lastError = errText(e);
      record('unlock', '', false, st.lastError);
    }
  } else {
    st.locked = null;
    record('unlock', '', false, 'unsupported');
    pushLog({ type: 'unlock-unsupported' });
  }
  // 자동 모드에서는 안내 토스트 없음
  void fromUser;
}
// 터치 기기에서만 필요 시 전체 화면을 요청(안드로이드 Chrome 은 전체 화면 안에서 orientation.lock 이 허용된다)
function tryFullscreen() {
  const el = docEl();
  st.hasFsApi = !!(el && typeof el.requestFullscreen === 'function');
  if (!st.hasFsApi) { record('fullscreen', '', false, 'unsupported'); return null; }
  try {
    if (document.fullscreenElement) { record('fullscreen', '', true, 'already'); return null; }
    const ret = el.requestFullscreen({ navigationUI: 'hide' });
    return Promise.resolve(ret).then(() => { record('fullscreen', '', true, ''); }).catch((e) => {
      const t = errText(e); record('fullscreen', '', false, t); pushLog({ type: 'fullscreen-fail', err: t });
    });
  } catch (e) {
    const t = errText(e); record('fullscreen', '', false, t);
    return null;
  }
}

// 방향 모드 적용(버튼 클릭 또는 시작 시) — 예외를 밖으로 던지지 않는다
export function applyOrientation(mode, opts) {
  const o = opts || {};
  const m = normalizeOriMode(mode);
  st.mode = m; oriUiSync(); saveOriMode(m);
  pushLog({ type: 'apply', mode: m, fromUser: !!o.fromUser });
  try {
    if (m === 'auto') {
      doUnlock(!!o.fromUser);
    } else if (m === 'landscape') {
      const chainFs = isTouchDevice() && !o.noFullscreen;
      if (chainFs) {
        const fs = tryFullscreen();
        // requestFullscreen 이 끝난 뒤 lock 시도(전체 화면을 요구하는 브라우저 대비). 실패해도 lock 은 그대로 시도한다
        if (fs && typeof fs.then === 'function') fs.then(() => doLock('landscape', !!o.fromUser), () => doLock('landscape', !!o.fromUser));
        else doLock('landscape', !!o.fromUser);
      } else {
        doLock('landscape', !!o.fromUser);
      }
    } else {
      doLock('portrait', !!o.fromUser);
    }
  } catch (e) {
    st.lastError = errText(e);
    pushLog({ type: 'apply-error', err: st.lastError });
    if (o.fromUser) afterLock(m);
  }
  return oriState();
}

// 시작 시 저장된 모드 복원 — 사용자 제스처가 아니므로 안내 토스트 없이 조용히 시도(실패해도 무시)
export function initOrientation(opts) {
  _opts = Object.assign({ toast: null }, opts || {});
  const m = loadOriMode();
  oriUiSync();
  try {
    if (m === 'auto') {
      const so = getSO();
      if (so && typeof so.unlock === 'function') { try { Promise.resolve(so.unlock()).catch(() => {}); } catch (e) {} }
      pushLog({ type: 'init', mode: m, restored: true });
    } else {
      const so = getSO();
      if (so && typeof so.lock === 'function') {
        try { Promise.resolve(so.lock(m)).then(() => { st.locked = m; }).catch(() => {}); } catch (e) {}
        pushLog({ type: 'init-lock', mode: m, restored: true });
      } else {
        pushLog({ type: 'init', mode: m, restored: true, lock: 'unsupported' });
      }
    }
  } catch (e) {}
  return oriState();
}

export function oriState() {
  const w = (typeof window !== 'undefined') ? window.innerWidth : 0;
  const h = (typeof window !== 'undefined') ? window.innerHeight : 0;
  return {
    mode: st.mode, label: ORI_LABEL[st.mode], text: ORI_ICON[st.mode] + ' ' + ORI_LABEL[st.mode],
    popOpen: st.ui.popOpen, locked: st.locked, lastError: st.lastError,
    hasLockApi: st.hasLockApi, hasFsApi: st.hasFsApi, pending: st.pending,
    isTouch: isTouchDevice(), portraitNow: w < h, landscapeNow: w > h, vw: w, vh: h,
    saved: (() => { try { return lsGet(LS_ORI); } catch (e) { return ''; } })(),
    fallbackMessage: st.fallbackMessage, fallbackCount: st.fallbackCount, fallbackAt: st.fallbackAt, toastCount: st.toastCount,
    log: st.log.slice(-30), calls: st.calls.slice(-30),
    labels: Object.assign({}, ORI_LABEL), fallbackText: Object.assign({}, ORI_FALLBACK),
  };
}
