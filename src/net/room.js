// 달콤 바삭 호떡 타이쿤 — 멀티 방 연결 (호스트 별형 구조: PeerJS P2P 우선 + MQTT-over-WSS 중계 폴백)
// 프로토콜(JSON): hello → welcome → state … / score / ready / chat / attack / start / win / leave / closed
// 호스트가 방 상태(참가자·매출·준비·시작·승자)를 관리하고, 게스트는 호스트에게만 보낸다.
import { makeRelayPeerCtor } from './relay.js';
import { S } from '../state.js';
import { cleanName, cleanChat, clamp, TARGET, NET_TARGET, ATTACKS, RACE_TARGET, normRule, normDurSec } from '../config.js';

export const ICE_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302', 'stun:stun3.l.google.com:19302'] },
  { urls: ['stun:stun.cloudflare.com:3478', 'stun:global.stun.twilio.com:3478'] },
];
export const PEER_OPTS = { config: { iceServers: ICE_SERVERS, iceCandidatePoolSize: 2, sdpSemantics: 'unified-plan' }, debug: 0 };
const PREFIX = 'ht-';
// ?forceRelay=1 이면 PeerJS(P2P)를 건너뛰고 중계(MQTT-over-WSS)만 사용한다(중계 경로 테스트용)
const FORCE_RELAY = (function () { try { return new URLSearchParams(location.search).get('forceRelay') === '1'; } catch (e) { return false; } })();
const BAD = 0;

export const ROOM = {
  code: '', key: '', title: '', max: 4, isHost: false, myId: '', hostId: 'host',
  players: [], started: false, winner: '', closed: false,
  rule: 'duel', durSec: 120,   // v28: 방장이 고른 대결 방식(duel|race|coop|survival) · 게임 시간(초)
  peer: null, relay: null, conns: new Map(), hostConn: null, relayConn: false,
  score: 0, scoreT: 0, stateT: 0, lastSentScore: -1,
};

const listeners = {};
export function onRoom(ev, fn) {
  (listeners[ev] = listeners[ev] || []).push(fn);
  return () => { const l = listeners[ev]; if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); } };
}
function emit(ev, data) {
  const l = listeners[ev];
  if (!l) return;
  for (const fn of l.slice()) { try { fn(data); } catch (e) { console.error('[room]', e); } }
}
function safeDestroy(x) { try { if (x && x.destroy) x.destroy(); } catch (e) {} }
function safeClose(c) { try { if (c && c.close) c.close(); } catch (e) {} }

function resetRoom() {
  safeDestroy(ROOM.peer); safeDestroy(ROOM.relay);
  ROOM.conns.forEach((c) => safeClose(c)); ROOM.conns.clear();
  safeClose(ROOM.hostConn); ROOM.hostConn = null;
  ROOM.peer = null; ROOM.relay = null; ROOM.winner = ''; ROOM.closed = false;
  // v28: 방을 완전히 비운다 — 호스트가 나간 뒤 다음 하트비트(12초) 때 내 방 정보를 다시 올려 유령 방이 되살아나지 않게
  ROOM.code = ''; ROOM.key = ''; ROOM.title = ''; ROOM.isHost = false; ROOM.myId = '';
  ROOM.started = false; ROOM.players = []; ROOM.score = 0; ROOM.lastSentScore = -1; ROOM.lastSentH = 0;
  ROOM.rule = 'duel'; ROOM.durSec = 120;
  clearTimeout(ROOM.scoreT); ROOM.scoreT = 0; clearTimeout(ROOM.stateT); ROOM.stateT = 0;
}
export function roomActive() { return !!ROOM.code && !ROOM.closed; }

// ====================== 호스트 ======================
export async function hostRoom(code, key, opts) {
  resetRoom();
  opts = opts || {};
  ROOM.code = code; ROOM.key = key; ROOM.title = opts.title || ''; ROOM.max = clamp(opts.max || 4, 2, 4);
  ROOM.rule = normRule(opts.rule); ROOM.durSec = normDurSec(opts.durSec);
  ROOM.isHost = true; ROOM.myId = 'host'; ROOM.hostId = 'host'; ROOM.relayConn = false;
  ROOM.players = [{ id: 'host', n: S.name || '사장님', m: 0, ready: true, win: false, alive: true, h: 0 }];
  let exists = false, p2p = false;
  if (window.Peer && !FORCE_RELAY) {
    p2p = await new Promise((resolve) => {
      let done = false, hp = null;
      try { hp = new window.Peer(PREFIX + code, PEER_OPTS); } catch (e) { resolve(false); return; }
      const to = setTimeout(() => { if (done) return; done = true; safeDestroy(hp); resolve(false); }, 4500);
      hp.on('open', () => {
        if (done) { safeDestroy(hp); return; }
        done = true; clearTimeout(to);
        ROOM.peer = hp; attachHostTransport(hp); resolve(true);
      });
      hp.on('error', (err) => {
        if (done) return; done = true; clearTimeout(to); safeDestroy(hp);
        if (err && err.type === 'unavailable-id') exists = true;
        resolve(false);
      });
    });
  }
  if (exists) { resetRoom(); return { ok: false, err: 'exists' }; }
  // 중계 호스트도 항상 연다 (WebRTC 가 막힌 친구가 중계로 들어올 수 있게)
  try {
    const RP = makeRelayPeerCtor(code, key);
    const rp = new RP(PREFIX + code);
    ROOM.relay = rp;
    rp.on('error', (e) => { if (e && e.type === 'unavailable-id' && !ROOM.peer) { /* relay id busy */ } });
    attachHostTransport(rp);
  } catch (e) {}
  return { ok: true, relay: !p2p };
}

function attachHostTransport(t) {
  t.on('connection', (conn) => hostAccept(conn));
  t.on('error', () => {});
  t.on('disconnected', () => { try { t.reconnect && t.reconnect(); } catch (e) {} });
}

function hostAccept(conn) {
  const id = String(conn.peer || '');
  if (!id) return;
  let admitted = false;
  conn.on('data', (m) => {
    if (!m || typeof m !== 'object') return;
    if (!admitted) {
      if (m.t !== 'hello') return;
      if (ROOM.closed) { safeClose(conn); return; }
      if (ROOM.started) { try { conn.send({ t: 'deny', why: 'started' }); } catch (e) {} setTimeout(() => safeClose(conn), 150); return; }
      if (!ROOM.conns.has(id) && ROOM.players.length >= ROOM.max) { try { conn.send({ t: 'deny', why: 'full' }); } catch (e) {} setTimeout(() => safeClose(conn), 150); return; }
      admitted = true;
      const old = ROOM.conns.get(id);
      ROOM.conns.set(id, conn);
      if (old && old !== conn) safeClose(old);
      const p = { id, n: cleanName(m.n) || '친구', m: 0, ready: false, win: false, alive: true, h: 0 };
      ROOM.players = ROOM.players.filter((x) => x.id !== id); ROOM.players.push(p);
      try { conn.send({ t: 'welcome', you: id, host: 'host', code: ROOM.code, title: ROOM.title, max: ROOM.max, rule: ROOM.rule, durSec: ROOM.durSec }); } catch (e) {}
      hostBroadcastState();
      emit('players', ROOM.players);
      return;
    }
    hostHandleGuestMsg(id, m);
  });
  const gone = () => {
    if (!admitted || ROOM.conns.get(id) !== conn) return;
    ROOM.conns.delete(id);
    ROOM.players = ROOM.players.filter((x) => x.id !== id);
    hostBroadcastState();
    emit('players', ROOM.players);
    hostCheckSurvival();
  };
  conn.on('close', gone);
  conn.on('error', gone);
}

function hostHandleGuestMsg(id, m) {
  const p = ROOM.players.find((x) => x.id === id);
  if (!p) return;
  if (m.t === 'score') {
    p.m = clamp(Math.round(Number(m.m) || 0), 0, 9999999);
    if (m.h != null) p.h = clamp(Math.round(Number(m.h) || 0), 0, 99);
    if (m.a != null) p.alive = !!m.a;
    hostScheduleState();
  } else if (m.t === 'dead') {
    // v28: ❤️ 서바이벌 — 게스트 탈락 → 남은 생존자가 1명이면 우승 선언
    p.alive = false; p.h = 0;
    hostBroadcastState();
    hostCheckSurvival();
  } else if (m.t === 'ready') {
    p.ready = !!m.r; hostBroadcastState(); emit('players', ROOM.players);
  } else if (m.t === 'chat') {
    const text = cleanChat(m.text); if (!text) return;
    broadcast({ t: 'chat', from: id, n: p.n, text });
    emit('chat', { from: id, n: p.n, text });
  } else if (m.t === 'attack') {
    if (!ATTACKS[m.kind] || !ROOM.started) return;
    if (ROOM.rule === 'coop') return;   // 🤝 협동전 — 견제 공격 비활성
    hostRouteAttack(id, m.kind);
  } else if (m.t === 'win') {
    const best = Math.max(p.m, clamp(Math.round(Number(m.m) || 0), 0, 9999999));
    // 6차: 골목 대결 승리 기준 = 목표 순수익(NET_TARGET) · v28: 레이스는 RACE_TARGET
    if (ROOM.rule === 'race') { if (best >= RACE_TARGET) hostDeclareWin(id, p.n, best); }
    else if (ROOM.rule === 'duel' && best >= NET_TARGET) hostDeclareWin(id, p.n, best);
  } else if (m.t === 'sample') {
    if (!ROOM.started || ROOM.rule === 'coop') return;
    hostRouteSample(id, m.ing);
  } else if (m.t === 'leave') {
    const c = ROOM.conns.get(id); ROOM.conns.delete(id); safeClose(c);
    ROOM.players = ROOM.players.filter((x) => x.id !== id);
    hostBroadcastState(); emit('players', ROOM.players);
    hostCheckSurvival();
  }
}

function hostRouteAttack(fromId, kind) {
  if (ROOM.rule === 'coop') return;   // 🤝 협동전 — 견제 공격 비활성
  const others = ROOM.players.filter((p) => p.id !== fromId && !p.win && p.alive !== false);
  if (!others.length) return;
  const target = others[Math.floor(Math.random() * others.length)];
  const fromP = ROOM.players.find((p) => p.id === fromId) || { n: '친구' };
  const msg = { t: 'attack', kind, from: fromId, n: fromP.n, to: target.id };
  broadcast(msg, fromId);
  if (target.id === 'host') emit('attack', msg);
  emit('attackSent', { kind, to: target.id, n: target.n });
}
// 6차: 🥨 호떡 시식 돌리기 — 상대 트럭 손님 뺏기 메시지 라우팅
function hostRouteSample(fromId, ing) {
  if (ROOM.rule === 'coop') return;
  const others = ROOM.players.filter((p) => p.id !== fromId && !p.win && p.alive !== false);
  if (!others.length) return;
  const target = others[Math.floor(Math.random() * others.length)];
  const fromP = ROOM.players.find((p) => p.id === fromId) || { n: '친구' };
  const msg = { t: 'sample', from: fromId, n: fromP.n, to: target.id, ing: ing || null };
  broadcast(msg, fromId);
  if (target.id === 'host') emit('sample', msg);
  emit('sampleSent', { to: target.id, n: target.n, ing: ing || null });
}

// ---- 호스트가 부르는 함수 ----
export function hostBroadcast(msg, exceptId) {
  ROOM.conns.forEach((conn, id) => {
    if (id === exceptId) return;
    try { conn.send(msg); } catch (e) {}
  });
}
export function hostStateMsg() {
  return { t: 'state', players: ROOM.players.map((p) => ({ id: p.id, n: p.n, m: p.m, ready: p.ready, win: p.win, alive: p.alive !== false, h: p.h || 0 })),
           started: ROOM.started, code: ROOM.code, title: ROOM.title, max: ROOM.max, host: 'host', winner: ROOM.winner,
           rule: ROOM.rule, durSec: ROOM.durSec };
}
function hostBroadcastState() { hostBroadcast(hostStateMsg()); emit('state', hostStateMsg()); }
function broadcast(msg, exceptId) { hostBroadcast(msg, exceptId); }
// 한 판 더: 방을 다시 '대기 중' 상태로 되돌린다(호스트)
export function hostResetForReplay() {
  ROOM.started = false; ROOM.winner = '';
  ROOM.players.forEach((p) => { p.m = 0; p.win = false; p.ready = p.id === 'host'; p.alive = true; p.h = 0; });
  hostBroadcastState();
}
function hostScheduleState() {
  if (ROOM.stateT) return;
  ROOM.stateT = setTimeout(() => { ROOM.stateT = 0; hostBroadcastState(); }, 180);
}
export function hostSetScore(m) {
  const me = ROOM.players.find((p) => p.id === 'host');
  if (me) { me.m = Math.round(m); me.h = S.hearts || 0; if (S.dead) me.alive = false; }
  hostScheduleState();
}
// v28: 호스트(나)가 서바이벌에서 탈락 — 남은 생존자 확인
export function hostMarkDead() {
  const me = ROOM.players.find((p) => p.id === 'host');
  if (me) { me.alive = false; me.h = 0; }
  hostBroadcastState();
  hostCheckSurvival();
}
// v28: ❤️ 서바이벌 — 생존자가 1명만 남으면 그 사람을 우승자로 선언 (0명이면 전원 탈락)
function hostCheckSurvival() {
  if (ROOM.rule !== 'survival' || !ROOM.started || ROOM.winner) return;
  if (ROOM.players.length < 2) return;
  const alive = ROOM.players.filter((p) => p.alive !== false);
  if (alive.length === 1) hostDeclareWin(alive[0].id, alive[0].n, alive[0].m || 0, { reason: 'survival' });
  else if (alive.length === 0) {
    ROOM.winner = 'none';
    const msg = { t: 'win', id: 'none', n: '', m: 0, reason: 'allDead' };
    hostBroadcast(msg); emit('win', msg);
  }
}
export function hostDeclareWin(id, n, m, extra) {
  if (ROOM.winner) return;
  ROOM.winner = id;
  const p = ROOM.players.find((x) => x.id === id); if (p) p.win = true;
  const msg = Object.assign({ t: 'win', id, n, m, rule: ROOM.rule }, extra || {});
  hostBroadcast(msg);
  emit('win', { id, n, m, rule: ROOM.rule, ...(extra || {}) });
}
export function hostStart() {
  if (ROOM.started) return false;
  ROOM.started = true;
  hostBroadcast({ t: 'start', rule: ROOM.rule, durSec: ROOM.durSec });
  hostBroadcastState();
  emit('start', { rule: ROOM.rule, durSec: ROOM.durSec });
  return true;
}
export function hostSendAttack(kind) {
  hostRouteAttack('host', kind);
}
export function hostSendSample(ing) {
  hostRouteSample('host', ing);
}
export function hostChat(text) {
  const t = cleanChat(text); if (!t) return false;
  const n = (ROOM.players.find((p) => p.id === 'host') || {}).n || S.name || '사장님';
  broadcast({ t: 'chat', from: 'host', n, text: t });
  emit('chat', { from: 'host', n, text: t });
  return true;
}

// ====================== 게스트 ======================
export async function joinRoom(code, key, opts) {
  resetRoom();
  opts = opts || {};
  ROOM.code = code; ROOM.key = key; ROOM.isHost = false; ROOM.hostId = 'host';
  ROOM.max = 4; ROOM.title = '';
  const rp2p = (window.Peer && !FORCE_RELAY) ? await tryP2PJoin(code) : { ok: false, err: 'no_peer' };
  if (rp2p.ok) return { ok: true, relay: false };
  if (rp2p.err === 'full' || rp2p.err === 'started') { resetRoom(); return { ok: false, err: rp2p.err }; }
  const rr = await tryRelayJoin(code, key);
  if (rr.ok) return { ok: true, relay: true };
  resetRoom();
  return { ok: false, err: rr.err || 'failed' };
}

function tryP2PJoin(code) {
  return new Promise((resolve) => {
    let done = false, me = null, conn = null;
    const fin = (r) => {
      if (done) return; done = true; clearTimeout(to);
      if (!r.ok) { safeClose(conn); safeDestroy(me); }
      resolve(r);
    };
    const to = setTimeout(() => fin({ ok: false, err: 'timeout' }), 4500);
    try { me = new window.Peer(undefined, PEER_OPTS); } catch (e) { fin({ ok: false, err: 'failed' }); return; }
    me.on('error', (err) => {
      const t = err && err.type;
      if (t === 'peer-unavailable') fin({ ok: false, err: 'unavailable' });
      else fin({ ok: false, err: 'failed' });
    });
    me.on('open', () => {
      try { conn = me.connect(PREFIX + code, { reliable: true, serialization: 'json' }); } catch (e) { fin({ ok: false, err: 'failed' }); return; }
      let welcomed = false;
      conn.on('data', (m) => {
        if (!m || typeof m !== 'object' || welcomed) return;
        if (m.t === 'deny') { fin({ ok: false, err: m.why === 'full' ? 'full' : m.why === 'started' ? 'started' : 'denied' }); return; }
        if (m.t === 'welcome') {
          welcomed = true;
          ROOM.peer = me; ROOM.hostConn = conn; ROOM.myId = String(m.you || conn.peer || 'guest'); ROOM.relayConn = false;
          ROOM.max = m.max || 4; ROOM.title = m.title || ''; ROOM.code = m.code || code;
          ROOM.rule = normRule(m.rule); ROOM.durSec = normDurSec(m.durSec);
          attachGuestConn(conn);
          fin({ ok: true });
        }
      });
      conn.on('close', () => { if (!welcomed) fin({ ok: false, err: 'closed' }); });
      conn.on('error', () => { if (!welcomed) fin({ ok: false, err: 'failed' }); });
      conn.on('open', () => { try { conn.send({ t: 'hello', n: S.name || '친구' }); } catch (e) {} });
    });
  });
}

function tryRelayJoin(code, key) {
  return new Promise((resolve) => {
    let done = false, me = null, conn = null;
    const fin = (r) => {
      if (done) return; done = true; clearTimeout(to);
      if (!r.ok) { safeClose(conn); safeDestroy(me); }
      resolve(r);
    };
    const to = setTimeout(() => fin({ ok: false, err: 'timeout' }), 12000);
    try { const RP = makeRelayPeerCtor(code, key); me = new RP(undefined); } catch (e) { fin({ ok: false, err: 'failed' }); return; }
    me.on('error', (err) => {
      const t = err && err.type;
      if (t === 'peer-unavailable') fin({ ok: false, err: 'gone' });
      else fin({ ok: false, err: 'failed' });
    });
    me.on('open', () => {
      conn = me.connect(PREFIX + code);
      let welcomed = false;
      conn.on('data', (m) => {
        if (!m || typeof m !== 'object' || welcomed) return;
        if (m.t === 'deny') { fin({ ok: false, err: m.why === 'full' ? 'full' : m.why === 'started' ? 'started' : 'denied' }); return; }
        if (m.t === 'welcome') {
          welcomed = true;
          ROOM.relay = me; ROOM.hostConn = conn; ROOM.myId = String(m.you || conn.peer || 'guest'); ROOM.relayConn = true;
          ROOM.max = m.max || 4; ROOM.title = m.title || ''; ROOM.code = m.code || code;
          ROOM.rule = normRule(m.rule); ROOM.durSec = normDurSec(m.durSec);
          attachGuestConn(conn);
          fin({ ok: true });
        }
      });
      conn.on('close', () => { if (!welcomed) fin({ ok: false, err: 'closed' }); });
      conn.on('error', () => { if (!welcomed) fin({ ok: false, err: 'failed' }); });
      conn.on('open', () => { try { conn.send({ t: 'hello', n: S.name || '친구' }); } catch (e) {} });
    });
  });
}

function attachGuestConn(conn) {
  conn.on('data', (m) => {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'state') {
      ROOM.players = Array.isArray(m.players) ? m.players : [];
      ROOM.started = !!m.started; ROOM.winner = m.winner || '';
      ROOM.code = m.code || ROOM.code; ROOM.title = m.title || ROOM.title; ROOM.max = m.max || ROOM.max;
      if (m.rule) ROOM.rule = normRule(m.rule);
      if (m.durSec) ROOM.durSec = normDurSec(m.durSec);
      emit('state', m);
    } else if (m.t === 'chat') {
      emit('chat', { from: m.from, n: m.n, text: m.text });
    } else if (m.t === 'attack') {
      const to = m.to;
      if (!to || to === ROOM.myId) emit('attack', m);
      else emit('attackSent', { kind: m.kind, to, n: m.n });
    } else if (m.t === 'sample') {
      const to = m.to;
      if (!to || to === ROOM.myId) emit('sample', m);
    } else if (m.t === 'start') {
      if (m.rule) ROOM.rule = normRule(m.rule);
      if (m.durSec) ROOM.durSec = normDurSec(m.durSec);
      ROOM.started = true; emit('start', { rule: ROOM.rule, durSec: ROOM.durSec });
    } else if (m.t === 'win') {
      ROOM.winner = m.id; emit('win', m);
    } else if (m.t === 'closed') {
      ROOM.closed = true; emit('closed', { reason: 'host' });
    }
  });
  conn.on('close', () => {
    if (ROOM.closed) return;
    ROOM.closed = true;
    emit('closed', { reason: 'host' });
  });
  conn.on('error', () => {});
}

// ---- 게스트가 부르는 함수 ----
function guestSend(m) { try { if (ROOM.hostConn && ROOM.hostConn.open) ROOM.hostConn.send(m); } catch (e) {} }
export function guestSetScore(m) {
  ROOM.score = Math.round(m);
  if (ROOM.scoreT) return;
  ROOM.scoreT = setTimeout(() => {
    ROOM.scoreT = 0;
    const h = S.hearts || 0;
    if (ROOM.score === ROOM.lastSentScore && h === (ROOM.lastSentH || 0)) return;
    ROOM.lastSentScore = ROOM.score; ROOM.lastSentH = h;
    guestSend({ t: 'score', m: ROOM.score, h });
  }, 220);
}
// v28: ❤️ 서바이벌 — 게스트 탈락 알림
export function guestSendDead() { guestSend({ t: 'dead' }); }
export function guestSetReady(r) { guestSend({ t: 'ready', r: !!r }); }
export function guestChat(text) { const t = cleanChat(text); if (!t) return false; guestSend({ t: 'chat', text: t }); return true; }
export function guestSendAttack(kind) { guestSend({ t: 'attack', kind }); }
export function guestSendSample(ing) { guestSend({ t: 'sample', ing: ing || null }); }
export function guestSendWin(m) { guestSend({ t: 'win', m: Math.round(m) }); }
export function guestLeave() {
  guestSend({ t: 'leave' });
  ROOM.closed = true;
  setTimeout(() => { safeClose(ROOM.hostConn); safeDestroy(ROOM.peer); safeDestroy(ROOM.relay); }, 120);
}

// ---- 공통 나가기 ----
export function leaveRoom() {
  if (!ROOM.code) return;
  if (ROOM.isHost) {
    hostBroadcast({ t: 'closed' });
    ROOM.closed = true;
    setTimeout(() => resetRoom(), 80);
  } else {
    guestLeave();
    resetRoom();
    ROOM.closed = true;
  }
}

// 로비 방 목록에서 방 열쇠(중계 주제용) 조회
export function lookupRoom(rooms, code) {
  const rm = (rooms || []).find((r) => r.c === code);
  return rm ? rm : null;
}
