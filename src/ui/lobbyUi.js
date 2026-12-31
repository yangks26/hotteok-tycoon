// 달콤 바삭 호떡 타이쿤 — v10: 로비 · 멀티 대기실(게임방) UI (ui.js 에서 분리)
// 로비 방 목록·대기실 채팅·방 만들기/입장·게임방 좌석/준비/채팅을 담당한다.
import { clamp, cleanName, cleanChat, cleanCode, rndCode, fmtWon, starsOf, MULTI_RULES, RACE_TARGET, COOP_TARGET_PER, SURVIVAL_HEARTS, normRule, normDurSec } from '../config.js';
import { S, el } from '../state.js';
import * as SFX from '../audio/sfx.js';
import * as engine from '../game/engine.js';
import * as RoomNet from '../net/room.js';
import * as Lobby from '../net/lobby.js';
import { renderLobbyButton, refreshShop } from './extrasUi.js';

const enc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hueOf = (s) => { let h = 0; s = String(s || ''); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; };

let D = null;   // deps: { toast, showScreen, updateHud }
const setLtab = (tab) => {
  document.body.dataset.ltab = tab === 'chat' ? 'chat' : 'rooms';
  document.querySelectorAll('.ltab').forEach((b) => b.classList.toggle('on', b.dataset.ltab === document.body.dataset.ltab));
};

function readName() {
  S.name = cleanName(el.nick.value) || '사장님';
  el.nick.value = S.name;
  D.saveName();
  return S.name;
}

function renderChatLog(ul, list) {
  ul.innerHTML = list.map((m) => `<li class="${m.me ? 'me' : ''}"><b>${enc(m.n)}</b>${enc(m.t)}</li>`).join('');
  ul.scrollTop = ul.scrollHeight;
}

// ================= 로비 =================
// v33: 하단 3탭 (홈 · 멀티 · 내 가게)
const LOBBY_TABS = ['home', 'multi', 'shop'];
export function currentLobbyTab() {
  const t = document.body.dataset.lobbytab;
  return LOBBY_TABS.includes(t) ? t : 'home';
}
export function setLobbyTab(tab) {
  tab = LOBBY_TABS.includes(tab) ? tab : 'home';
  document.body.dataset.lobbytab = tab;
  document.querySelectorAll('#pLobby .ltabpage').forEach((p) => { p.hidden = p.dataset.lpage !== tab; });
  document.querySelectorAll('.lntab').forEach((b) => {
    const on = b.dataset.lpage === tab;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  if (tab === 'shop') { try { refreshShop(); } catch (e) {} }
  if (tab === 'multi') { try { Lobby.lobbyPollNow(); } catch (e) {} }
}
const simStarted = (s) => (s.day || 1) > 1 || !!s.bank || !!s.rep || !!s.staff || !!s.franchise || Object.values(s.upg || {}).some(Boolean);
export function resetSimFromLobby() {
  const sim = S.sim || {};
  const ok = window.confirm(`장사 시뮬을 1일차부터 다시 시작할까요?\n\n지워져요: ${sim.day || 1}일차 · 누적 순수익 ${fmtWon(sim.bank || 0)}원 · 평판 · 업그레이드 · 알바 · 2호점\n남아요: 칭호 · 자유 연습 기록 · 이름 · 단골 수첩 · 가게 꾸미기\n\n되돌릴 수 없어요.`);
  if (!ok) return;
  engine.resetSim();
  renderLobby();
  D.toast('1일차부터 다시 시작해요', 'ok');
}
export function renderLobby() {
  const up = !!Lobby.L.up;
  el.lobbyStat.textContent = up ? `지금 ${Lobby.L.online}명 접속 중` : (Lobby.L.fails > 1 ? '대기실에 연결하지 못했어요… 다시 시도 중' : '대기실에 연결하는 중…');
  if (el.lobbyStat) el.lobbyStat.classList.toggle('off', !up);
  const b = S.best || {};
  const sim = S.sim || {};
  const dayTxt = `${sim.day || 1}일차 · ★${starsOf(sim.rep || 0).toFixed(1)}`;
  const bankTxt = `${fmtWon(sim.bank || 0)}원`;
  const timeTxt = b.bestTime ? `${(b.bestTime / 1000).toFixed(1)}초` : '-';
  const revTxt = b.bestRevenue ? `${fmtWon(b.bestRevenue)}원` : '-';
  // v33: 내 가게 탭 — 기록 카드 2×2
  if (el.bestInfo) {
    el.bestInfo.innerHTML =
      `<div class="rec"><small>장사 시뮬</small><b>${dayTxt}</b></div>` +
      `<div class="rec"><small>누적 순수익</small><b>${bankTxt}</b></div>` +
      `<div class="rec"><small>자유 연습 최단</small><b>${timeTxt}</b></div>` +
      `<div class="rec"><small>자유 연습 최고 매출</small><b>${revTxt}</b></div>`;
  }
  if (el.soloBest) el.soloBest.textContent = (b.bestTime || b.bestRevenue) ? `최단 ${timeTxt}` : '최단 기록 없음';
  const rs = document.getElementById('btnSimReset');
  if (rs) rs.hidden = !simStarted(sim);   // 진행한 기록이 있을 때만 보여 준다
  if (el.simChip) el.simChip.textContent = `${sim.day || 1}일차`;
  renderLobbyButton();
  renderChatLog(el.lchatLog, Lobby.L.chat);
  const rooms = Lobby.L.rooms || [];
  // v33: 멀티 탭 빨간 점 — 열린 방이 있을 때만
  const dot = document.getElementById('multiDot');
  if (dot) dot.hidden = rooms.length === 0;
  const key = JSON.stringify(rooms);
  if (key === Lobby.L._roomsKey) return;
  Lobby.L._roomsKey = key;
  el.rooms.innerHTML = rooms.map((rm, idx) => {
    const cls = 'room' + (rm.mine ? ' mine' : '') + (rm.st === 'play' ? ' play' : '') + (rm.n >= rm.mx ? ' full' : '');
    return `<li><button type="button" class="${cls}" data-code="${rm.c}">` +
      `<span class="rc-top"><span class="c-no">${String(idx + 1).padStart(3, '0')}</span><span class="c-title">${enc(rm.t)}</span>${rm.pw ? '<span>🔒</span>' : ''}<span class="c-code">#${rm.c}</span></span>` +
      `<span class="rc-bot"><span>👑 ${enc(rm.h)}</span>${rm.mine ? '<span class="c-note">내 방</span>' : ''}<span class="sp"></span><span>${rm.n}/${rm.mx}명</span><span class="c-st ${rm.st === 'wait' ? 'wait' : ''}">${rm.st === 'play' ? '게임 중' : '대기 중'}</span></span>` +
      `</button></li>`;
  }).join('');
  el.rooms.querySelectorAll('.room').forEach((b) => b.addEventListener('click', () => {
    const rm = rooms.find((r) => r.c === b.dataset.code); if (rm) tapRoom(rm);
  }));
  el.roomsEmpty.hidden = rooms.length > 0;
  const wait = rooms.filter((r) => r.st === 'wait').length, play = rooms.length - wait;
  el.roomsSub.textContent = rooms.length ? `${rooms.length}개 방` + (wait ? ` · 대기 ${wait}` : '') + (play ? ` · 게임 중 ${play}` : '') : (Lobby.L.up ? '방을 만들어 보세요' : '');
}

async function tapRoom(rm) {
  readName();
  if (rm.mine) { D.toast('내가 만든 방이에요', 'info'); return; }
  if (rm.st === 'play') { D.toast('이미 게임 중인 방이에요', 'warn'); return; }
  if (rm.n >= rm.mx) { D.toast('방이 가득 찼어요', 'warn'); return; }
  await joinFlow(rm.c, rm.k, rm.pw);
}
export async function quickJoin() {
  readName();
  try { await Lobby.lobbyPollNow(); } catch (e) {}
  const open = (Lobby.L.rooms || []).filter((rm) => rm.st === 'wait' && !rm.mine && rm.n < rm.mx && !rm.pw);
  if (open.length) { await joinFlow(open[0].c, open[0].k); return; }
  D.toast('바로 들어갈 수 있는 방이 없어요. 방 만들기로 첫 방을 열어 보세요!', 'warn');
}
export async function joinByCode() {
  readName();
  const code = cleanCode(el.joinCode.value);
  if (code.length < 3) { D.toast('방 코드 5자리를 입력해 주세요', 'warn'); return; }
  const rm = await Lobby.lookupRoomFromServer(code);
  if (!rm) { D.toast('그런 방 코드가 없어요', 'warn'); return; }
  if (rm.mine) { D.toast('내가 만든 방이에요', 'info'); return; }
  if (rm.st === 'play') { D.toast('이미 게임 중인 방이에요', 'warn'); return; }
  if (rm.n >= rm.mx) { D.toast('방이 가득 찼어요', 'warn'); return; }
  await joinFlow(rm.c, rm.k, rm.pw);
}

async function joinFlow(code, key, locked) {
  if (Lobby.L.joining) return;
  let pw = '';
  if (locked) {
    pw = String(window.prompt('🔒 방 비밀번호를 입력해 주세요') || '').trim().slice(0, 8);
    if (!pw) return;
  }
  Lobby.L.joining = true;
  D.toast('방에 연결하는 중…', 'info');
  let r;
  try { r = await RoomNet.joinRoom(code, key, { pw }); } catch (e) { r = { ok: false, err: 'failed' }; }
  Lobby.L.joining = false;
  if (!r.ok) {
    const msg = { full: '방이 가득 찼어요', started: '이미 게임이 시작됐어요', pw: '비밀번호가 달라요', gone: '방이 사라졌어요', failed: '방에 연결하지 못했어요' }[r.err] || '방에 연결하지 못했어요';
    D.toast(msg, 'bad'); Lobby.lobbyPollNow();
    return;
  }
  S.chat.room = [];
  RoomNet.ROOM.players = RoomNet.ROOM.players.length ? RoomNet.ROOM.players : [];
  if (RoomNet.ROOM.isHost) {
    const hp = RoomNet.ROOM.players.find((p) => p.id === 'host'); if (hp) hp.n = S.name || '사장님';
  }
  D.showScreen('room');
  await waitForRoomState();
  renderRoom();
  D.toast(r.relay ? '중계 연결로 방에 들어왔어요' : '방에 들어왔어요!', 'ok');
}
function waitForRoomState() {
  return new Promise((resolve) => {
    let done = false, off = null;
    const fin = () => { if (done) return; done = true; if (off) off(); resolve(); };
    off = RoomNet.onRoom('state', fin);
    setTimeout(fin, 900);
  });
}

export function syncSroom() {
  const RM = RoomNet.ROOM;
  S.myId = RM.myId; S.room.code = RM.code; S.room.title = RM.title; S.room.key = RM.key;
  S.room.isHost = RM.isHost; S.room.max = RM.max; S.room.started = RM.started; S.room.relay = RM.relayConn;
  S.room.rule = normRule(RM.rule); S.room.durSec = normDurSec(RM.durSec);
  S.room.players = (RM.players || []).map((p) => ({ id: p.id, n: p.n, m: p.m || 0, ready: !!p.ready, win: !!p.win, alive: p.alive !== false, h: p.h || 0 }));
}
export function syncOthers() {
  if (S.mode !== 'multi') return;
  const RM = RoomNet.ROOM;
  const list = (RM.players || []).filter((p) => p.id !== RM.myId).map((p) => ({ id: p.id, n: p.n, m: p.m || 0, h: p.h || 0, alive: p.alive !== false }));
  S.others = list.length || RM.code ? list : [{ id: 'rival', n: '친구', m: 0, h: 0, alive: true }];
  if (S.targetId && !list.some((o) => o.id === S.targetId)) S.targetId = '';
  if (S.screen === 'game') { try { D.updateHud(performance.now()); } catch (e) {} }
}

// v28: 방 설정 요약 문구 (대기실 · 로비 카드용)
export function ruleSummaryOf(rule, durSec, count) {
  const R = MULTI_RULES[normRule(rule)] || MULTI_RULES.duel;
  const dur = normDurSec(durSec);
  let tail = '';
  if (R.id === 'race') tail = '⏱ 시간 제한 없음 · 목표 ' + fmtWon(RACE_TARGET) + '원 선착순';
  else if (R.id === 'coop') tail = '⏱ ' + (dur / 60) + '분 · 팀 목표 ' + fmtWon(Math.max(2, count || 2) * COOP_TARGET_PER) + '원';
  else if (R.id === 'survival') tail = '⏱ ' + (dur / 60) + '분 · ❤️ 하트 ' + SURVIVAL_HEARTS + '개';
  else tail = '⏱ ' + (dur / 60) + '분 · 목표 ' + fmtWon(20000) + '원';
  return R.emoji + ' ' + R.name + ' · ' + tail;
}

export async function makeRoom() {
  readName();
  el.errCreate.textContent = '';
  const title = el.rTitle.value.trim().slice(0, 14) || (S.name + '의 호떡집');
  const max = clamp(parseInt(el.rMax.value, 10) || 4, 2, 4);
  const rule = normRule(el.rRule ? el.rRule.value : 'duel');
  const durSec = normDurSec(el.rDur ? el.rDur.value : 120);
  const btn = el.btnMake; btn.disabled = true;
  const code = rndCode(5), key = rndCode(10);
  let r;
  try { r = await RoomNet.hostRoom(code, key, { title, max, rule, durSec, pw: (document.getElementById('rPw').value || '').trim() }); } catch (e) { r = { ok: false, err: 'failed' }; }
  btn.disabled = false;
  if (!r.ok) { el.errCreate.textContent = r.err === 'exists' ? '방 코드가 겹쳤어요. 다시 눌러 주세요.' : '방을 열지 못했어요. 잠시 후 다시 시도해 주세요.'; return; }
  RoomNet.ROOM.title = title; RoomNet.ROOM.max = max; RoomNet.ROOM.rule = rule; RoomNet.ROOM.durSec = durSec;
  const hp = RoomNet.ROOM.players.find((p) => p.id === 'host'); if (hp) hp.n = S.name;
  el.pCreate.hidden = true;
  S.chat.room = [];
  D.showScreen('room');
  renderRoom();
  Lobby.publishLobby(true);
  D.toast(r.relay ? '방을 열었어요 (중계 모드)' : '방을 열었어요! 코드 ' + code, 'ok');
}

export function leaveToLobby(msg) {
  const wasHost = RoomNet.ROOM.isHost;
  engine.abortGame();
  RoomNet.leaveRoom();
  S.chat.room = [];
  D.showScreen('lobby');
  if (wasHost) Lobby.publishLobby(true);
  else setTimeout(() => Lobby.lobbyPollNow(), 400);
}

// ================= 멀티 대기실 =================
export function renderRoom() {
  const RM = RoomNet.ROOM;
  el.roomTitle.textContent = RM.title || '호떡 대결 방';
  el.roomCode.textContent = RM.code || '-----';
  const me = RM.players.find((p) => p.id === RM.myId);
  const guests = RM.players.filter((p) => p.id !== 'host');
  el.roomSub.textContent = `${RM.players.length}/${RM.max}명 접속 · 정원 ${RM.max}명 · ${RM.isHost ? '내가 방장' : '방장: ' + ((RM.players.find((p) => p.id === 'host') || {}).n || '친구')}`;
  // v28: 방장이 고른 대결 방식 · 게임 시간 요약 (전 참여자에게 동기화된 ROOM.rule · ROOM.durSec 기준)
  if (el.roomRule) el.roomRule.textContent = ruleSummaryOf(RM.rule, RM.durSec, (RM.players || []).length);
  const seats = [];
  for (let i = 0; i < RM.max; i++) {
    const p = RM.players[i];
    if (!p) { seats.push(`<li class="empty">빈 자리</li>`); continue; }
    const isMe = p.id === RM.myId;
    const tags = [];
    if (p.id === 'host') tags.push('<span class="tag">방장</span>');
    else tags.push(p.ready ? '<span class="tag ready">준비 완료</span>' : '<span class="tag not">대기 중</span>');
    seats.push(`<li class="${isMe ? 'me' : ''}"><span class="av" style="background:hsl(${hueOf(p.id + p.n)} 70% 68%)">${enc((p.n || '?').slice(0, 1))}</span><span class="nm">${enc(p.n)}${isMe ? ' (나)' : ''}</span>${tags.join('')}</li>`);
  }
  el.plist.innerHTML = seats.join('');
  if (RM.isHost) {
    el.btnReady.hidden = true;
    el.btnStart.hidden = false;
    const allReady = guests.length >= 1 && guests.every((g) => g.ready);
    el.btnStart.disabled = !(allReady && !RM.started);
    el.btnStart.textContent = guests.length < 1 ? '친구를 기다리는 중…' : (allReady ? '🍳 게임 시작!' : '친구 준비 대기…');
  } else {
    el.btnReady.hidden = false;
    el.btnStart.hidden = true;
    el.btnReady.textContent = me && me.ready ? '준비 취소' : '✅ 준비 완료';
    el.btnReady.className = 'btn ' + (me && me.ready ? '' : 'primary');
  }
  renderChatLog(el.rchatLog, S.chat.room);
}
export function pushRoomChat(m) {
  S.chat.room.push({ n: m.n || '친구', t: cleanChat(m.text || ''), me: m.from === RoomNet.ROOM.myId });
  if (S.chat.room.length > 80) S.chat.room.shift();
  if (S.screen === 'room') renderChatLog(el.rchatLog, S.chat.room);
}
export function sendRoomChat(text) {
  text = cleanChat(text); if (!text) return;
  if (RoomNet.ROOM.isHost) RoomNet.hostChat(text); else RoomNet.guestChat(text);
  SFX.sfxUi();
}

export function initLobbyUi(deps) { D = deps; }
export { readName, setLtab };
