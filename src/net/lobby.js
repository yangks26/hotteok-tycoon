// 달콤 바삭 호떡 타이쿤 — 서버 대기실(/api/lobby) 클라이언트
// 방 목록 · 접속자 수 · 대기실 채팅. 3.5초 폴링 / 12초 하트비트(방장은 내 방 정보도 함께 갱신).
// 통신 최소화: 탭이 숨겨지면 아무것도 보내지 않는다 → 서버가 55초 뒤 유령 방을 정리한다.
import { S, ui } from '../state.js';
import { cleanName, cleanTitle, cleanChat, cleanCode } from '../config.js';
import { ROOM } from './room.js';

const LOBBY_API = '/api/lobby';
const POLL_MS = 3500;
const BEAT_MS = 12000;

export const L = {
  online: 0, rooms: [], users: [], chat: [], chatSeen: 0, chatPrimed: false,
  up: false, fails: 0, started: false, busy: false, beatT: 0, lastKey: '', lastPostT: 0,
};

export const SID = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);

export const uid = (function () {
  const gen = () => {
    try {
      const a = new Uint8Array(8); crypto.getRandomValues(a);
      return Array.from(a, (b) => ('0' + b.toString(16)).slice(-2)).join('');
    } catch (e) { return (Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2)).slice(0, 16); }
  };
  let v = '';
  try { v = sessionStorage.getItem('ht-uid') || ''; if (!v) { v = gen(); sessionStorage.setItem('ht-uid', v); } } catch (e) {}
  if (!v) v = gen();
  try { sessionStorage.setItem('ht-uid', v); } catch (e) {}
  S.uid = v;
  return v;
})();

export function lobbyReq(method, body) {
  const opt = { method, cache: 'no-store', headers: {} };
  if (body) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  const url = LOBBY_API + (method === 'GET' ? '?uid=' + encodeURIComponent(uid) : '');
  return fetch(url, opt).then((r) => {
    if (!r.ok) throw new Error('http_' + r.status);
    return r.json();
  }).then((j) => { if (!j || !j.ok) throw new Error('bad_lobby'); return j; });
}
function lobbyPost(body) { return lobbyReq('POST', Object.assign({ uid, sid: SID }, body)); }

function cleanRm(d) {
  if (!d || typeof d !== 'object') return null;
  const c = cleanCode(d.c); if (c.length < 3 || c !== d.c) return null;
  const mx = Math.max(2, Math.min(4, d.mx | 0));
  return { c, k: typeof d.k === 'string' && /^[a-z0-9]{4,20}$/.test(d.k) ? d.k : '', t: cleanTitle(d.t) || '이름 없는 방',
    mx, pw: d.pw === 1, n: Math.max(1, Math.min(mx, d.n | 0)), st: d.st === 'play' ? 'play' : 'wait', h: cleanName(d.h) || '친구', mine: d.mine === true };
}

function applyLobby(j) {
  L.up = true; L.fails = 0;
  L.online = Math.max(0, j.online | 0);
  const rooms = [], seen = new Set();
  for (const raw of (Array.isArray(j.rooms) ? j.rooms : [])) {
    const rm = cleanRm(raw); if (!rm || seen.has(rm.c)) continue;
    seen.add(rm.c); rooms.push(rm);
  }
  rooms.sort((x, y) => (x.st === 'wait' ? 0 : 1) - (y.st === 'wait' ? 0 : 1) || y.n - x.n || (x.t < y.t ? -1 : 1));
  L.rooms = rooms;
  L.users = (Array.isArray(j.users) ? j.users : []).map((u) => ({ id: String(u.id || ''), name: cleanName(u.n), me: String(u.id || '') === uid }));
  // 대기실 채팅
  const msgs = (Array.isArray(j.chat) ? j.chat : []).filter((m) => m && Number.isFinite(m.i) && typeof m.t === 'string').sort((a, b) => a.i - b.i);
  if (!L.chatPrimed) {
    L.chatPrimed = true;
    L.chatSeen = msgs.reduce((mx, m) => Math.max(mx, m.i | 0), 0);
    const recent = msgs.filter((m) => Date.now() - Number(m.at || 0) < 5 * 60 * 1000).slice(-10);
    L.chat = recent.map((m) => ({ n: cleanName(m.n), t: cleanChat(m.t), me: m.u === uid }));
  }
  for (const m of msgs) {
    const i = m.i | 0;
    if (i <= L.chatSeen) continue;
    L.chatSeen = i;
    const t = cleanChat(m.t); if (!t) continue;
    L.chat.push({ n: cleanName(m.n), t, me: m.u === uid });
    if (L.chat.length > 80) L.chat.shift();
  }
  if (ui.onLobbyUpdate) ui.onLobbyUpdate();
}
function lobbyDown() { L.fails++; if (L.up) { L.up = false; if (ui.onLobbyUpdate) ui.onLobbyUpdate(); } }

// 내 방(호스트)을 서버에 등록/갱신 — 방장이 아니면 null
function myRoomInfo() {
  if (!ROOM.isHost || !ROOM.code || ROOM.closed) return null;
  const playing = ROOM.started || S.screen === 'game';
  const hostP = ROOM.players.find((p) => p.id === 'host');
  return { c: ROOM.code, k: ROOM.key, t: ROOM.title || ((hostP && hostP.n) || '사장님') + '의 방',
    mx: ROOM.max, pw: ROOM.pw ? 1 : 0, n: Math.max(1, Math.min(ROOM.max, ROOM.players.length)), st: playing ? 'play' : 'wait',
    h: (hostP && hostP.n) || '사장님' };
}

export function lobbyBeat() {
  if (!L.started || document.hidden) return;
  const mine = myRoomInfo();
  lobbyPost({ op: mine ? 'room' : 'ping', n: S.name || '사장님', w: mine ? mine.t : '', room: mine })
    .then((j) => { L.lastKey = JSON.stringify(mine); applyLobby(j); }).catch(lobbyDown);
}
export function publishLobby(force) {
  if (!L.started) return;
  const mine = myRoomInfo();
  const key = JSON.stringify(mine);
  if (!force && key === L.lastKey) return;
  if (document.hidden) return;
  const wait = 350 - (performance.now() - L.lastPostT);
  if (wait > 0) { setTimeout(() => { L.lastPostT = performance.now(); L.lastKey = JSON.stringify(myRoomInfo()); const m = myRoomInfo(); lobbyPost({ op: m ? 'room' : 'ping', n: S.name || '사장님', w: m ? m.t : '', room: m }).then(applyLobby).catch(lobbyDown); }, wait); return; }
  L.lastPostT = performance.now(); L.lastKey = key;
  lobbyPost({ op: mine ? 'room' : 'ping', n: S.name || '사장님', w: mine ? mine.t : '', room: mine }).then(applyLobby).catch(lobbyDown);
}

export function lobbyPollNow() {
  if (!L.started || document.hidden || L.busy) return;
  L.busy = true;
  lobbyReq('GET').then((j) => { L.busy = false; applyLobby(j); }).catch(() => { L.busy = false; lobbyDown(); });
}
export function lobbyLeaveBeacon() {
  try {
    const body = JSON.stringify({ op: 'leave', uid, sid: SID });
    if (navigator.sendBeacon) { const b = new Blob([body], { type: 'application/json' }); if (navigator.sendBeacon(LOBBY_API, b)) return; }
    fetch(LOBBY_API, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body });
  } catch (e) {}
}
export function startLobby() {
  if (L.started) return;
  L.started = true;
  lobbyBeat();
  setInterval(() => { if (!document.hidden) { lobbyBeat(); lobbyPollNow(); } }, BEAT_MS);
  setInterval(lobbyPollNow, POLL_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { lobbyBeat(); lobbyPollNow(); } });
  window.addEventListener('pagehide', lobbyLeaveBeacon);
  window.addEventListener('online', () => { lobbyBeat(); lobbyPollNow(); });
}

export function sendLobbyChat(text) {
  text = cleanChat(text); if (!text) return false;
  const now = performance.now();
  if (now - S.lastChatAt < 500) return false;
  S.lastChatAt = now;
  lobbyPost({ op: 'chat', n: S.name || '사장님', w: '', text }).then(applyLobby).catch(() => { if (ui.toast) ui.toast('채팅을 보내지 못했어요', 'warn'); });
  return true;
}

export function lookupRoomFromServer(code) {
  return lobbyReq('GET').then((j) => {
    applyLobby(j);
    return (L.rooms || []).find((r) => r.c === code) || null;
  }).catch(() => null);
}
