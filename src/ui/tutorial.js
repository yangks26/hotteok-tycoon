// v17: 첫 게임 인터랙티브 튜토리얼 — 실제 철판·도마·손님 위에서 단계별로 따라 하며 배운다.
//   · 로비/상단 📖 버튼(또는 도움말 안 '튜토리얼로 직접 배우기')으로 언제든 시작
//   · 최초 접속(로컬스토리지 ht-tut-v1 없음)이면 한 번 자동 안내 — ?e2e=1 · S.skipTut 이면 자동 실행 안 함
//   · 단계: 1) 재료 고르기 & 도마 반죽 끌어놓기(또는 빈 철판 더블탭) → 2) 뒤집고 누르개로 꾹(👌 딱 좋음! 구간에서 떼기)
//          → 3) 한 번 더 뒤집고 바삭하게 익혀 건지기(보온 쟁반) → 4) 손님 탭해서 서빙 → 완료 축하 + 실전 시작
//   · 언제든 건너뛰기(건너뛰기 ✕ · Esc) 가능.
import { ING, GOLD_START, PRESS_ZONE_GOOD, PRESS_ZONE_OVER } from '../config.js';
import { S } from '../state.js';
import * as engine from '../game/engine.js';
import * as R from './render.js';
import * as SFX from '../audio/sfx.js';

const LS_TUT = 'ht-tut-v1';       // '' 없음(최초) | 'started' | 'done' | 'skipped'
const $ = (id) => document.getElementById(id);
let D = null;                      // deps: { toast, startTutorialGame, startSim, toLobby, showScreen }
const dom = {};
let rafLast = 0;

export const TUT_STEPS = [
  { id: 1, title: '재료 고르기 & 반죽 올리기',
    text: '아래 재료통에서 원하는 맛(🍯 꿀 · 🌻 씨앗 · 🧀 치즈)을 고른 뒤, 도마의 생반죽을 철판 가운데로 끌어다 놓으세요.',
    tip: '빈 철판을 톡톡 두 번 탭해도 그 자리에 반죽이 올라가요! (한 번 탭으로는 안 올라가요)' },
  { id: 2, title: '뒤집고 누르개로 꾹 누르기',
    text: '황금 링이 차면 호떡을 톡! 뒤집은 다음 누르개로 꾹 누르세요. 압력 바가 👌 딱 좋음! 구간(55~85%)일 때 떼면 완벽 압착!',
    tip: '너무 오래 눌러 100%까지 가면 속이 터져요. 55% 미만에서 떼면 이어서 다시 누를 수 있어요.' },
  { id: 3, title: '한 번 더 뒤집고 바삭하게 건지기',
    text: '황금 링이 될 때마다 톡톡! 뒤집어 앞·뒤를 노릇하게 구운 뒤, 마지막 면이 🔥 바삭! 이 되면 탭해서 보온 쟁반으로 건져요.',
    tip: '링이 황금 구간에 오면 "띡띡!" 소리가 나요. 마지막 면은 "칭~" 소리와 함께 건져낼 차례!' },
  { id: 4, title: '손님에게 서빙하기',
    text: '보온 쟁반에 호떡이 있으면 손님 카드를 톡! (또는 창밖 손님을 직접 탭) 맞는 맛 호떡이 바로 서빙돼요.',
    tip: '같은 맛 호떡이 쟁반에 있어야 서빙돼요. 서빙하면 매출과 팁이 쏙!' },
];

// ---------- 로컬스토리지 플래그 ----------
function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
export function tutFlag() { return lsGet(LS_TUT); }
export function markTut(v) { lsSet(LS_TUT, v || 'done'); }
export function isE2EQuery() {
  try {
    const q = new URLSearchParams(location.search);
    return q.has('e2e') || q.get('tut') === '0' || q.get('skipTut') === '1';
  } catch (e) { return false; }
}
// 최초 접속 자동 1회 안내 여부 — E2E(?e2e=1) · S.skipTut 이면 자동 실행 안 함
export function shouldAutoRun() { return !isE2EQuery() && !S.skipTut && !tutFlag(); }
export function setSkipTut(v) { S.skipTut = !!v; }

// ---------- 초기화 ----------
export function initTutorial(deps) {
  D = deps;
  dom.layer = $('tutLayer'); dom.ring = $('tutRing'); dom.arrow = $('tutArrow');
  dom.bubble = $('tutBubble'); dom.step = $('tutStep'); dom.title = $('tutTitle'); dom.text = $('tutText'); dom.tip = $('tutTip'); dom.dots = $('tutDots');
  dom.done = $('tutDone'); dom.doneText = $('tutDoneText');
  dom.btnSkip = $('btnTutSkip'); dom.btnGo = $('btnTutGo'); dom.btnBack = $('btnTutBack');
  dom.btnTut = $('btnTutorial'); dom.btnTutHelp = $('btnTutHelp');
  dom.dots.innerHTML = TUT_STEPS.map(() => '<i></i>').join('');
  const onBtn = (b, fn) => { if (b) b.addEventListener('click', (e) => { e.preventDefault(); SFX.sfxUi(); fn(); }); };
  onBtn(dom.btnTut, () => startTutorial('lobby'));
  onBtn(dom.btnTutHelp, () => { const h = $('pHelp'); if (h) h.hidden = true; startTutorial('help'); });
  onBtn(dom.btnSkip, () => skipTutorial());
  onBtn(dom.btnGo, () => goReal());
  onBtn(dom.btnBack, () => backToLobby());
}

export function maybeAutoStart() {
  if (!shouldAutoRun()) return false;
  if (S.screen !== 'lobby') return false;
  startTutorial('auto');
  return true;
}

// ---------- 시작 / 종료 ----------
export function startTutorial(source) {
  if (!D) return false;
  const now = performance.now();
  D.startTutorialGame();           // solo 판 세팅 + 바로 play 시작(카운트다운 생략)
  markTut('started');
  S.tut = { active: true, step: 1, completed: false, source: source || 'manual', t0: now, stepAt: now, itemId: null,
    placed0: S.stats.placed, served0: S.stats.served, tray0: S.tray.length, sub: 'place', log: [{ step: 1, t: Math.round(now), by: source || 'manual' }],
    ring: null, arrow: null, bubble: null, mistakes: 0 };
  scriptState(now);
  showLayer(true);
  if (dom.done) dom.done.hidden = true;
  if (dom.bubble) dom.bubble.hidden = false;
  paintStep(1, now);
  SFX.sfxSelect && SFX.sfxSelect('honey');
  if (D.toast) D.toast('📖 튜토리얼 시작! 단계별로 따라 하면 30초면 충분해요 (건너뛰기는 오른쪽 위 ✕)', 'info');
  return true;
}

function hideUI() {
  if (dom.layer) dom.layer.hidden = true;
  if (dom.ring) dom.ring.hidden = true;
  if (dom.arrow) dom.arrow.hidden = true;
  if (dom.dots) dom.dots.querySelectorAll('i').forEach((d) => { d.className = ''; });
}

function resetSoloState() {
  // 게임은 계속 되지만 안내 레이어만 내린다
  if (S.tut) S.tut.active = false;
  hideUI();
}

export function skipTutorial() {
  if (!S.tut || !S.tut.active) return false;
  const T = S.tut;
  markTut('skipped');
  T.log.push({ step: T.step, t: Math.round(performance.now()), by: 'skip' });
  resetSoloState();
  if (D.toLobby) D.toLobby();
  if (D.toast) D.toast('튜토리얼을 건너뛰었어요 — 로비에서 원하는 모드로 시작해 보세요!', 'info');
  SFX.sfxUi && SFX.sfxUi();
  return true;
}

export function goReal() {
  if (!S.tut) return false;
  markTut('done');
  S.tut.log.push({ step: 5, t: Math.round(performance.now()), by: 'go-real' });
  resetSoloState();
  if (D.startSim) D.startSim();
  return true;
}

export function backToLobby() {
  if (S.tut && S.tut.active) markTut('done');
  resetSoloState();
  if (D.toLobby) D.toLobby();
  return true;
}

// 게임 화면을 벗어날 때(그만 굽기 등) 레이어 정리
export function onScreen(name) {
  if (name !== 'game' && S.tut && S.tut.active) { resetSoloState(); }
  if (name !== 'game') hideUI();
}

function completeTutorial(now) {
  const T = S.tut;
  if (!T || T.completed) return;
  T.completed = true; T.step = 5; T.stepAt = now; T.sub = 'done';
  T.log.push({ step: 5, t: Math.round(now), by: 'complete' });
  markTut('done');
  if (dom.ring) dom.ring.hidden = true;
  if (dom.arrow) dom.arrow.hidden = true;
  if (dom.bubble) dom.bubble.hidden = true;
  if (dom.done) dom.done.hidden = false;
  if (dom.doneText) dom.doneText.textContent = '호떡 굽는 법을 모두 배웠어요! 첫 서빙 매출 ' + fmtWon(S.money) + '원 — 이제 진짜 장사를 시작해 볼까요?';
  if (D.toast) D.toast('🎉 튜토리얼 완료! 이제 실전에서 바로 써먹어요', 'gold');
  try { SFX.sfxPerfect && SFX.sfxPerfect(); } catch (e) {}
  try { SFX.sfxWin && SFX.sfxWin(); } catch (e) {}
}
function fmtWon(n) { try { return Math.round(n || 0).toLocaleString('ko-KR'); } catch (e) { return String(n || 0); } }

// 튜토리얼 중 편한 연습 환경: 손님 1명(꿀, 인내심 무한) · 돌풍/화재 없음 · 기름 넉넉
function scriptState(now) {
  S.gustNextAt = now + 1e9; S.pestNextAt = now + 1e9;
  if (S.fire && S.fire.active) { S.fire.active = false; S.fireCooldownUntil = now + 1e9; }
  S.oilLowMs = 0;
  if (S.oil < 60) S.oil = 100;
  S.custNextAt = [now + 1e9, now + 1e9, now + 1e9];
  const c0 = S.customers[0];
  if (!c0 || c0.ing !== 'honey') engine.debugSetCustomer(0, 'normal', 'honey', 1, null);
  const c = S.customers[0];
  if (c) { c.patience = 1e9; c.until = now + 1e9; c.pref = null; c.greeted = true; }
  if (S.customers[1]) S.customers[1] = null;
  if (S.customers[2]) S.customers[2] = null;
}

// ---------- 단계 UI ----------
function paintStep(step, now) {
  const T = S.tut; if (!T) return;
  const def = TUT_STEPS.find((s) => s.id === step) || TUT_STEPS[0];
  if (dom.step) dom.step.textContent = step + ' / ' + TUT_STEPS.length;
  if (dom.title) dom.title.textContent = def.title;
  if (dom.text) dom.text.textContent = def.text;
  if (dom.tip) dom.tip.textContent = def.tip;
  if (dom.dots) dom.dots.querySelectorAll('i').forEach((d, i) => { d.className = i + 1 < step ? 'done' : (i + 1 === step ? 'on' : ''); });
  T.step = step; T.stepAt = now;
  T.log.push({ step, t: Math.round(now) });
  if (T.log.length > 40) T.log.shift();
  if (dom.bubble) dom.bubble.dataset.step = String(step);
  SFX.sfxSelect && SFX.sfxSelect('honey');
}

function setSubText(text, tip) {
  if (dom.text && dom.text.textContent !== text) dom.text.textContent = text;
  if (tip !== undefined && dom.tip && dom.tip.textContent !== tip) dom.tip.textContent = tip;
}

function logMistake(now, why) {
  const T = S.tut; if (!T) return;
  T.mistakes = (T.mistakes || 0) + 1;
  T.log.push({ step: T.step, t: Math.round(now), mistake: why });
  if (T.log.length > 40) T.log.shift();
}

// 실패(탐·사라짐) 시 1단계로 되돌린다
function recoverToPlace(now, why) {
  const T = S.tut;
  const it = T.itemId ? engine.itemById(T.itemId) : null;
  if (it) engine.discardItem(it, 'tut');
  T.itemId = null; T.placed0 = S.stats.placed; T.tray0 = S.tray.length; T.sub = 'place';
  logMistake(now, why || 'reset');
  paintStep(1, now);
  setSubText('앗, 호떡이 사라졌어요! 다시 도마 생반죽을 철판으로 끌어다 놓아 볼까요?', '빈 철판을 톡톡 두 번 탭해도 돼요');
}

// ---------- 프레임 갱신 ----------
export function update(now) {
  if (!S.tut || !S.tut.active) {
    if (dom.layer && !dom.layer.hidden && S.screen !== 'game') hideUI();
    return;
  }
  if (S.screen !== 'game') { hideUI(); return; }
  if (!dom.layer || dom.layer.hidden) showLayer(true);
  const T = S.tut;
  scriptState(now);
  if (now - rafLast < 16) return;
  rafLast = now;

  if (T.completed) { positionBubble(); return; }

  const it = T.itemId ? engine.itemById(T.itemId) : null;

  if (T.step === 1) {
    if (S.stats.placed > T.placed0) {
      // 방금 올린 반죽 찾기
      let id = null;
      for (let i = S.craftLog.length - 1; i >= 0; i--) { const c = S.craftLog[i]; if (c.type === 'place') { id = c.item; break; } }
      T.itemId = id || (S.items[S.items.length - 1] && S.items[S.items.length - 1].id) || null;
      T.sub = 'flip';
      paintStep(2, now);
    }
  } else if (T.step === 2) {
    if (!it) { recoverToPlace(now, 'item-lost'); }
    else if (it.stage === 'burnt') { recoverToPlace(now, 'burnt'); }
    else if (it.round >= 1 && (it.stage === 'back' || it.stage === 'front')) {
      T.sub = 'flip2'; paintStep(3, now);
    } else if (it.stage === 'press') {
      if (it.pressing) {
        const q = it.pressQ || 0;
        const pct = Math.round(q * 100);
        if (q > PRESS_ZONE_OVER) setSubText('⚠ 과압! 바늘이 빨간 구간이에요 — 지금 떼세요! (' + pct + '%)', '85%를 넘겼어요. 100%까지 가면 속이 터져요');
        else if (q >= PRESS_ZONE_GOOD) setSubText('👌 딱 좋음! 지금이에요 — 바늘을 떼세요! (' + pct + '%)', '이 구간(55~85%)에서 떼면 완벽 압착!');
        else setSubText('꾹 누르는 중… 압력 바늘이 👌 딱 좋음! 구간(55~85%)에 오면 떼세요 (' + pct + '%)', '연두 → 황금 구간으로 올 때까지 꾹!');
      } else if (it.pressDone === 'under') {
        setSubText('🤏 조금 더! 다시 꾹 누르고 바늘이 👌 딱 좋음! 구간일 때 떼세요', '55% 미만에서 떼면 덜 눌려요 — 이어서 다시 누르면 돼요');
      } else {
        setSubText('🪵 이제 누르개로 호떡을 꾹 누르세요! 압력 바가 👌 딱 좋음! 구간일 때 떼세요', '꾹 누르고 있으면 반죽이 납작해지며 게이지가 올라가요');
      }
    } else {
      T.sub = it.cook >= GOLD_START ? 'flip-ready' : 'cook';
      if (it.cook >= GOLD_START) setSubText('✨ 지금! 황금 링이 찼어요 — 호떡을 톡 탭해서 뒤집으세요!', '링이 황금 구간(66~90%)에 오면 "띡띡!" 소리가 나요');
      else setSubText('⏳ 지금은 굽는 중… 황금 링이 차면 호떡을 톡! 뒤집어요', '가운데 강불 화구에서 링이 차오르고 있어요');
    }
  } else if (T.step === 3) {
    if (!it) {
      if (S.tray.length > T.tray0) { T.sub = 'serve'; paintStep(4, now); }
      else recoverToPlace(now, 'item-gone');
    } else if (it.stage === 'burnt') { recoverToPlace(now, 'burnt'); }
    else if (it.round <= 2 && it.cook >= GOLD_START) {
      T.sub = 'flip-ready';
      setSubText('✨ 지금! 황금 링이 찼어요 — 호떡을 톡 탭해서 ' + (it.round === 1 ? '뒤집기 2/3' : '뒤집기 3/3') + '!', '한 번 더 뒤집어 앞·뒤를 골고루 구워요');
    } else if (it.round <= 2) {
      T.sub = 'cook';
      setSubText('⏳ ' + (it.round === 1 ? '뒤집기 2/3' : '뒤집기 3/3') + ' — 황금 링이 차면 톡! 탭해서 뒤집어요', '링이 황금 구간에 오면 "띡띡!" 소리가 나요');
    } else if (it.cook >= GOLD_START) {
      T.sub = 'lift-ready';
      setSubText('🔥 마지막 면이 노릇해졌어요 — 지금 탭해서 보온 쟁반으로 건져요!', '마지막 면이 83% 이상이면 🔥 바삭! 배지가 붙어요');
    } else {
      T.sub = 'lift-cook';
      setSubText('⏳ 마지막 면 굽는 중… 🔥 바삭! 이 되면 탭해서 보온 쟁반으로 건져요', '배지가 "건져내기!" → "🔥 바삭!" 으로 바뀌면 탭!');
    }
  } else if (T.step === 4) {
    if (S.stats.served > T.served0) { completeTutorial(now); return; }
    if (!S.tray.some((t) => t.ing === 'honey')) {
      // 쟁반에서 사라졌으면(다른 손님? 불가능) 다시
      T.tray0 = S.tray.length; recoverToPlace(now, 'tray-empty');
    }
  }

  drawGuides(now, it);
  positionBubble();
}

function showLayer(on) {
  if (dom.layer) dom.layer.hidden = !on;
  if (!on) { if (dom.ring) dom.ring.hidden = true; if (dom.arrow) dom.arrow.hidden = true; }
}

// ---------- 하이라이트 링 · 화살표 · 말풍선 위치 ----------
function stageRect() { const st = $('stage'); return st ? st.getBoundingClientRect() : null; }
function rectFromClient(x0, y0, x1, y1, pad) {
  pad = pad || 0;
  return { x: x0 - pad, y: y0 - pad, w: (x1 - x0) + pad * 2, h: (y1 - y0) + pad * 2 };
}
function targetRect(step, it) {
  const st = stageRect(); if (!st) return null;
  if (step === 1) {
    const b = R.G.bench && R.G.bench.board;    // canvas-local box (cx,cy,w,h)
    if (b) {
      const a = R.canvasToClient(b.x, b.y), c = R.canvasToClient(b.x + b.w, b.y + b.h);
      return rectFromClient(a.x, a.y, c.x, c.y, 6);
    }
    return rectFromClient(st.left + st.width * 0.2, st.top + st.height * 0.68, st.left + st.width * 0.38, st.top + st.height * 0.92, 6);
  }
  if (step === 2 || step === 3) {
    if (it) {
      const p = R.itemCenter(it.id), info = R.G.itemR || 20;
      const r = Math.max(26, info * 1.35);
      return rectFromClient(p.x - r, p.y - r * 0.85, p.x + r, p.y + r * 0.85, 4);
    }
    if (step === 3 && S.tray.length) {   // 건져낸 뒤 쟁반
      const T = R.G.bench && R.G.bench.tray;
      if (T) { const a = R.canvasToClient(T.x, T.y), c = R.canvasToClient(T.x + T.w, T.y + T.h); return rectFromClient(a.x, a.y, c.x, c.y, 4); }
    }
    return null;
  }
  if (step === 4) {
    const card = document.getElementById('cust0');
    if (card) { const r = card.getBoundingClientRect(); return rectFromClient(r.left, r.top, r.right, r.bottom, 4); }
    return null;
  }
  return null;
}

function drawGuides(now, it) {
  const T = S.tut; if (!T) return;
  const rect = targetRect(T.step, it);
  const st = stageRect();
  if (!rect || !st) { if (dom.ring) dom.ring.hidden = true; if (dom.arrow) dom.arrow.hidden = true; T.ring = null; T.arrow = null; return; }
  // 화면 밖으로 나간 링은 잘라 넣음
  const x = Math.max(2, rect.x), y = Math.max(2, rect.y);
  const w = Math.min(rect.w - (x - rect.x), (window.innerWidth || 999) - x - 2), h = rect.h - (y - rect.y);
  if (w > 8 && h > 8) {
    if (dom.ring) {
      dom.ring.hidden = false;
      dom.ring.style.left = Math.round(x) + 'px'; dom.ring.style.top = Math.round(y) + 'px';
      dom.ring.style.width = Math.round(w) + 'px'; dom.ring.style.height = Math.round(h) + 'px';
      const cls = (T.step === 4 && !T.sub.includes('done')) ? 'tutring on-cust' : 'tutring';
      dom.ring.className = cls;
    }
    T.ring = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
  }
  // 화살표 — 링 바로 아래(공간이 없으면 위)
  if (dom.arrow) {
    const below = y + h + 20 <= (window.innerHeight || 800) - 4;
    const ax = Math.round(x + w / 2), ay = Math.round(below ? y + h + 18 : y - 18);
    dom.arrow.hidden = false;
    dom.arrow.style.left = ax + 'px'; dom.arrow.style.top = ay + 'px';
    dom.arrow.style.transform = below ? 'translate(-50%,-50%) rotate(180deg)' : 'translate(-50%,-50%)';
    T.arrow = { x: ax, y: ay, dir: below ? 'up' : 'down' };
  }
  // 링이 말풍선과 겹치지 않게: 말풍선은 스테이지 상단/하단 중 링에서 먼 쪽
}

function positionBubble() {
  if (!dom.bubble) return;
  const st = stageRect(); if (!st) return;
  const T = S.tut;
  const bw = Math.max(240, Math.min(440, st.width - 16));
  dom.bubble.style.width = Math.round(bw) + 'px';
  dom.bubble.style.maxWidth = 'calc(100vw - 12px)';
  dom.bubble.style.left = Math.round(st.left + st.width / 2) + 'px';
  // 기본: 스테이지 상단 안쪽. 링이 상단을 가리면 말풍선을 링 아래로 내린다
  let top = st.top + 6;
  const r = T && T.ring;
  if (r && r.y < top + 90 && r.y + r.h < st.bottom - 96) {
    top = Math.min(st.bottom - 92, r.y + r.h + 10);
  }
  dom.bubble.style.top = Math.round(top) + 'px';
  const br = dom.bubble.getBoundingClientRect();
  if (T) T.bubble = { x: Math.round(br.left), y: Math.round(br.top), w: Math.round(br.width), h: Math.round(br.height) };
}

// ---------- 테스트/디버그 ----------
export function state() {
  const T = S.tut || {};
  return {
    active: !!T.active, step: T.step || 0, completed: !!T.completed, sub: T.sub || '', itemId: T.itemId || null,
    title: dom.title ? dom.title.textContent : '', text: dom.text ? dom.text.textContent : '', tip: dom.tip ? dom.tip.textContent : '',
    layerHidden: !dom.layer || !!dom.layer.hidden, bubbleHidden: !dom.bubble || !!dom.bubble.hidden, doneHidden: !dom.done || !!dom.done.hidden,
    doneText: dom.doneText ? dom.doneText.textContent : '', ring: T.ring || null, arrow: T.arrow || null, bubble: T.bubble || null,
    flag: tutFlag(), autoBlocked: isE2EQuery() || !!S.skipTut, e2eQuery: isE2EQuery(), total: TUT_STEPS.length,
    mistakes: T.mistakes || 0, log: (T.log || []).slice(), source: T.source || '' };
}
