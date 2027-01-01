// 달콤 바삭 호떡 타이쿤 — DOM UI 오케스트레이터 (v10: 로비·대기실은 lobbyUi.js, 결과·정산·상점은 overUi.js 로 분리)
// 인게임 HUD · 3D 스테이지 제스처 · 캔버스 오버레이/효과 연결 · 화면 전환을 담당한다.
import {
  BUILD, TARGET, ING, ING_ORDER, ATTACKS, ATTACK_ORDER, CUST, CUST_SLOTS, TENSION_MAX, FEVER_MS, TRAY_CAP,
  fmtWon, clamp, cleanName, cleanChat, cleanCode, rndCode, AI, lsGet, DRAG_THRESH_PX,
  SIM_DAY_MS, NET_TARGET, DUEL_TIME_MS, UPGRADES, UPGRADE_ORDER, TRAY_CAP_UPG, MAX_ITEMS_UPG, SAMPLE_MAX, SAMPLE_GAIN_NORMAL,
  EXT_RANGE_PX, GREET_EXT_MS, starsOf, NEW_MENU, simEventOfDay,
  PLATE_DBL_MS, PLATE_DBL_PX, PLATE_TOAST_CD_MS,
  // v24: 시뮬 일일 목표 · 특제 토핑
  SPECIAL, SPECIAL_ORDER, simDailyGoal,
  // v28: 멀티 개편 — 대결 모드 3종 · 게임 시간 · 견제 쿨타임/피격 보호
  MULTI_RULES, MULTI_RULE_ORDER, MULTI_DURATIONS, RACE_TARGET, COOP_TARGET_PER, SURVIVAL_HEARTS,
  // v29: 6종 메뉴 · 장비 다단계 쟁반 칸 수
  ALL_MENU, NEW_MENU as NEW_MENUS, TRAY_CAP_BY_LV, upgLv,
} from '../config.js';
import { custLabel, custEmoji } from '../game/extras.js';
import { S, el, ui, net, loadCfg, saveCfg, saveName, saveBest } from '../state.js';
import { pauseClock, resumeClock, clockPaused } from '../clock.js';
import * as engine from '../game/engine.js';
import * as SFX from '../audio/sfx.js';
import { startBgm, stopBgm, isBgmOn } from '../audio/bgm.js';
import * as R from './render.js';
import { initExtrasUi } from './extrasUi.js';
import { FX } from './fx.js';
import { OverFX } from './overfx.js';
import * as RoomNet from '../net/room.js';
import * as Lobby from '../net/lobby.js';
import * as LobbyUi from './lobbyUi.js';
import * as OverUi from './overUi.js';
import * as PwaUi from './pwaUi.js';
import * as Tut from './tutorial.js';
import * as Orient from './orient.js';

const $ = (id) => document.getElementById(id);

let lastCustKey = ['', '', ''];
let lastTrayKey = '';
let lastOppKey = '';
let closePauseRef = null;
let myMoneyPopT = 0;
let atkFlashT = {};
let trayFlashT = 0;
let custReactT = [0, 0, 0];   // 5차: 손님 리액션 말풍선 타이머
let custReactUntil = [0, 0, 0]; // 리액션 말풍선이 떠 있는 동안 빈 카드로 덮지 않기 위한 만료 시각
let helpMissionAt = 0;        // v18: 도움말이 열린 동안 미션 진행도 갱신 간격
// 4차: 캔버스 포인터 제스처 상태 — 짧은 탭(뒤집기/건지기) · 홀드(누르개) · 드래그(반죽 밀기) · 재료통 드래그
let ptr = null;
let dragSt = null;
// v17: 빈 철판 오터치 차단 — 1회 탭으로는 반죽을 올리지 않고, 더블탭(또는 도마 생반죽 드래그)만 올린다
// v18: 더블탭 판정 320ms → 400ms 여유 · 같은 오터치 안내 토스트는 4.5초에 1회만(기름·화재 알림을 덮지 않게)
let lastPlateTap = { t: 0, x: 0, y: 0 };
let lastBoardTap = { t: 0, x: 0, y: 0 };   // v25: 도마 톡톡(2단계에서 ✨ 속 듬뿍) 판정
let lastPlateToastAt = -99999, plateToastCount = 0;
export function plateTapState() { return { last: lastPlateTap, dblMs: PLATE_DBL_MS, dblPx: PLATE_DBL_PX, toastCdMs: PLATE_TOAST_CD_MS, lastToastAt: lastPlateToastAt, toastCount: plateToastCount }; }
// v32: 보온 쟁반 칸 → 손님 카드 직접 드래그 서빙 상태
let trayDrag = null, trayDragSuppressUntil = 0;

export function initUI() {
  loadCfg();

  // ---------- DOM 캐시 ----------
  const ids = ['pLobby', 'pRoom', 'pGame', 'pCount', 'cnt', 'pOver', 'overTitle', 'overSub', 'overBest', 'overStats',
    'btnAgain', 'btnMenu', 'btnEndless', 'pCreate', 'rTitle', 'rMax', 'errCreate', 'btnMake', 'btnCreateCancel',
    'rRule', 'rDur', 'rRuleDesc', 'roomRule', 'teamLine', 'teamNet', 'teamTarget', 'teamBar', 'heartLine', 'heartTag', 'heartNote', 'shieldTag',
    'pHelp', 'btnHelpClose', 'nick', 'lobbyStat', 'bestInfo', 'btnSolo', 'btnAiEasy', 'btnAiHard',
    'btnCreate', 'btnQuick', 'joinCode', 'btnJoin', 'rooms', 'roomsEmpty', 'roomsSub', 'lchatLog', 'lchatIn', 'btnLchat',
    'roomTitle', 'roomCode', 'btnCopy', 'roomSub', 'plist', 'rchatLog', 'rchatIn', 'btnRchat', 'roomHint',
    'btnReady', 'btnStart', 'btnLeaveRoom', 'modeTag', 'myName', 'myMoney', 'targetLabel', 'timer', 'myBar', 'oppRow',
    'custs', 'stage', 'stove', 'fxcv', 'comboTag', 'feverBanner', 'fireTag', 'toastBar', 'toastBox', 'tgauge', 'tensionLabel', 'tensionFill',
    'atkbtns', 'trayHead', 'trayCount', 'trayslots', 'btnQuit', 'keyHint', 'verChip', 'btnSfx', 'btnBgm', 'btnHelp',
    'btnSim', 'simChip', 'netLine', 'myNet', 'netSub', 'alley', 'alleyCv', 'rivalChip', 'rivalNet', 'extBtn', 'gust', 'pest',
    'simShop', 'simBank', 'simShopList', 'alleyN', 'ovcv', 'fxcvs', 'tubRow', 'eventBanner', 'franchiseBanner',
    'installBar', 'btnInstall', 'installHint', 'pInstall', 'installCard', 'installTitle', 'installLead', 'installSteps', 'installNote', 'btnInstallClose', 'btnInstallOk',
    'pwaShareLine', 'shareBar', 'btnShare', 'shareHint', 'btnOri', 'oriPop', 'oriAuto', 'oriPortrait', 'oriLandscape',
    'oilQuick', 'topRow', 'extraFill', 'cookBar', 'btnGreet', 'greetCount',
    // v33: 로비 하단 3탭(홈·멀티·내 가게) + AI 난이도 선택 모달
    'btnAi', 'pAiPick', 'btnAiCancel', 'soloBest', 'lobbyNav', 'multiDot', 'shopBadge', 'shopNow', 'missionCount', 'missionBar',
    'lpageHome', 'lpageMulti', 'lpageShop'];
  for (const id of ids) el[id] = $(id);
  // v12: PWA 앱 설치 버튼 · 홈 화면에 추가 안내 (beforeinstallprompt · iOS 2단계 모달 · standalone 표시)
  PwaUi.initPwaUi({ btnInstall: el.btnInstall, installHint: el.installHint, installBar: el.installBar, pInstall: el.pInstall, installCard: el.installCard,
    installTitle: el.installTitle, installLead: el.installLead, installSteps: el.installSteps, installNote: el.installNote,
    btnInstallClose: el.btnInstallClose, btnInstallOk: el.btnInstallOk }, { sfxUi: SFX.sfxUi });
  // v15: 친구에게 공유하기 버튼 (Web Share API → 클립보드 폴백)
  PwaUi.initShareUi({ btnShare: el.btnShare, shareHint: el.shareHint }, { sfxUi: SFX.sfxUi, toast });
  // v23: 화면 방향 모드(자동 / 세로 고정 / 가로 고정) — 저장된 모드 복원 + 상단 툴바 팝오버 UI
  const oriToastEl = document.getElementById('oriToast');
  let oriToastT = 0;
  const showOriToast = (msg) => {
    if (!oriToastEl) return;
    oriToastEl.textContent = msg; oriToastEl.hidden = false;
    clearTimeout(oriToastT); oriToastT = setTimeout(() => { oriToastEl.hidden = true; }, 3400);
  };
  Orient.initOrientation({ toast: (msg, kind) => { toast(msg, kind); showOriToast(msg); } });
  const oriOpts = [['auto', el.oriAuto], ['portrait', el.oriPortrait], ['landscape', el.oriLandscape]];
  const syncOriUi = () => {
    const os = Orient.oriState();
    if (el.btnOri) {
      el.btnOri.textContent = os.text;
      el.btnOri.setAttribute('aria-label', '화면 방향: ' + os.label);
      el.btnOri.classList.toggle('on', os.mode !== 'auto');
      el.btnOri.setAttribute('aria-expanded', os.popOpen ? 'true' : 'false');
    }
    if (el.oriPop) el.oriPop.hidden = !os.popOpen;
    for (const [m, b] of oriOpts) {
      if (!b) continue;
      const on = os.mode === m;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  };
  const setOriPop = (v) => { Orient.setOriPopOpen(v); syncOriUi(); };
  if (el.btnOri) {
    el.btnOri.addEventListener('click', (e) => {
      e.stopPropagation();
      SFX.ensureAudio(); SFX.sfxUi();
      setOriPop(!Orient.oriState().popOpen);
    });
  }
  for (const [m, b] of oriOpts) {
    if (!b) continue;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      SFX.ensureAudio(); SFX.sfxUi();
      toast(Orient.ORI_TOAST[m], 'info');            // 모드 안내 → (미지원·거부 시) orient.js 가 폴백 토스트로 덮어쓴다
      showOriToast(Orient.ORI_TOAST[m]);
      Orient.applyOrientation(m, { fromUser: true });
      setOriPop(false); syncOriUi();
      // 방향 잠금·전체 화면 전환 뒤 브라우저가 크기를 확정하는 데 시간이 걸릴 수 있어 곧바로·지연으로 다시 맞춘다
      try { R.resize('ori-mode'); FX.resize(); OverFX.resize(); } catch (err) {}
      setTimeout(() => { try { R.resize('ori-mode+150'); } catch (err) {} }, 150);
      setTimeout(() => { try { R.resize('ori-mode+420'); FX.resize(); OverFX.resize(); } catch (err) {} }, 420);
    });
  }
  document.addEventListener('click', (e) => {
    if (!Orient.oriState().popOpen) return;
    const t = e.target;
    if (t && t.closest && (t.closest('#oriPop') || t.closest('#btnOri'))) return;
    setOriPop(false);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && Orient.oriState().popOpen) setOriPop(false); });
  syncOriUi();

  // 분리된 UI 모듈에 의존성 주입
  LobbyUi.initLobbyUi({ toast, showScreen, updateHud, saveName });
  OverUi.initOverUi({ showScreen, startSolo, startAi, startSim, syncSroom: LobbyUi.syncSroom, renderRoom: LobbyUi.renderRoom,
    renderLobby: LobbyUi.renderLobby, toast, leaveToLobby: LobbyUi.leaveToLobby });
  initExtrasUi({ toast, applyShop: R.applyShop, renderLobby: LobbyUi.renderLobby, sfx: () => { SFX.ensureAudio(); SFX.sfxUi(); } });

  // 방해 공격 버튼 4종 + 6차 시식 버튼(5번째 칸)
  el.atkbtns.innerHTML = ATTACK_ORDER.map((id) => {
    const a = ATTACKS[id];
    return `<button class="atkbtn" type="button" data-kind="${id}" title="${esc(a.desc)}" aria-label="${esc(a.name)}"><span class="ae">${a.emoji}</span><span class="an">${esc(a.name.replace(' 테러', '').replace(' 폭탄', ''))}</span><span class="acd"></span></button>`;
  }).join('') + `<button class="samplebtn" id="btnSample" type="button" title="🥨 호떡 시식 돌리기 — 게이지가 차면 잘 구운 호떡으로 손님을 끌어와요" aria-label="호떡 시식 돌리기"><span class="ae">🥨</span><span class="an">시식</span><span class="sg"><b id="sampleFill"></b></span></button>`;
  el.atkbtns.classList.add('five');
  el.atkbtns.querySelectorAll('.atkbtn').forEach((b) => b.addEventListener('click', () => { engine.fireAttack(b.dataset.kind); }));
  const btnSample = document.getElementById('btnSample');
  if (btnSample) btnSample.addEventListener('click', () => { SFX.ensureAudio(); engine.giveSample(); });

  // 손님 슬롯 3개 — 카드(div) (이벤트 위임) · v27: 카드 안 개별 인사 버튼 제거 → 내 쪽 일괄 👋 인사 버튼(#btnGreet)
  el.custs.innerHTML = '';
  for (let i = 0; i < CUST_SLOTS; i++) {
    const b = document.createElement('div');
    b.className = 'cust empty'; b.dataset.slot = String(i); b.id = 'cust' + i; b.setAttribute('role', 'button'); b.tabIndex = 0;
    el.custs.appendChild(b);
  }
  el.custs.addEventListener('click', (e) => {
    const card = e.target.closest ? e.target.closest('.cust') : null;
    if (!card) return;
    const slot = Number(card.dataset.slot);
    SFX.ensureAudio();
    engine.tapCustomer(slot);
  });
  // 보온 쟁반 10칸 (기본 8칸 + 업그레이드 2칸은 잠금) — v29: 쟁반 Lv.2→11칸 · Lv.3→12칸은 syncTraySlots 가 다시 만든다
  el.trayslots.innerHTML = '';
  for (let i = 0; i < 10; i++) {
    const d = document.createElement('div'); d.className = 'trayslot' + (i >= TRAY_CAP ? ' locked' : ''); d.dataset.slot = String(i); d.id = 'trayslot' + i;
    el.trayslots.appendChild(d);
  }
  // v24: 보온 쟁반 칸 ↔ 손님 원터치 매칭 — 해당 칸을 탭하면 기다리는 손님에게 즉시 서빙
  el.trayslots.addEventListener('click', (e) => {
    if (performance.now() < trayDragSuppressUntil) return;   // v32: 드래그 서빙 뒤 따라오는 click 무시
    const slot = e.target && e.target.closest ? e.target.closest('.trayslot') : null;
    if (!slot) return;
    SFX.ensureAudio();
    engine.tapTraySlot(Number(slot.dataset.slot));
  });
  // v32: 보온 쟁반 칸 → 원하는 손님 카드로 직접 드래그 서빙 (12px 이상 끌면 고스트 + 손님 카드 하이라이트 · 짧은 탭은 기존 자동 매칭 서빙)
  {
    const trayGhost = $('trayGhost');
    const custCardAt = (x, y) => {
      for (let i = 0; i < CUST_SLOTS; i++) {
        const card = document.getElementById('cust' + i);
        if (!card) continue;
        const r = card.getBoundingClientRect();
        if (r.width > 0 && x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2) return i;
      }
      return -1;
    };
    const clearTrayDragUi = () => {
      if (trayGhost) { trayGhost.hidden = true; trayGhost.textContent = ''; }
      document.querySelectorAll('#custs .cust.drag-over, #custs .cust.drag-bad').forEach((c) => c.classList.remove('drag-over', 'drag-bad'));
      document.querySelectorAll('#trayslots .trayslot.tray-dragging').forEach((s2) => s2.classList.remove('tray-dragging'));
      R.G.trayDragServe = null;
    };
    const updateTrayDragUi = (e) => {
      if (!trayDrag) return;
      const ci = custCardAt(e.clientX, e.clientY);
      const cup = S.tray && S.tray[trayDrag.slot];
      const c = ci >= 0 && S.customers ? S.customers[ci] : null;
      const ok = !!(c && cup && c.ing === cup.ing);
      document.querySelectorAll('#custs .cust.drag-over, #custs .cust.drag-bad').forEach((x) => x.classList.remove('drag-over', 'drag-bad'));
      if (ci >= 0) { const card = document.getElementById('cust' + ci); if (card) card.classList.add(ok ? 'drag-over' : 'drag-bad'); }
      if (trayGhost) {
        const ing = cup && ING[cup.ing] ? ING[cup.ing] : null;
        trayGhost.textContent = (ing ? ing.emoji + ' ' + ing.name + ' 호떡' : '🥞 호떡') + ' → ' + (ci >= 0 ? (ok ? '서빙!' : '다른 맛!') : '손님에게');
        trayGhost.style.left = Math.round(e.clientX) + 'px';
        trayGhost.style.top = Math.round(e.clientY) + 'px';
        trayGhost.hidden = false;
      }
      R.G.trayDragServe = { slot: trayDrag.slot, ci, ok, x: e.clientX, y: e.clientY };
    };
    el.trayslots.addEventListener('pointerdown', (e) => {
      if (S.phase !== 'play') return;
      const slotEl = e.target && e.target.closest ? e.target.closest('.trayslot') : null;
      if (!slotEl || !slotEl.classList.contains('filled')) return;
      trayDrag = { slot: Number(slotEl.dataset.slot), x0: e.clientX, y0: e.clientY, pid: e.pointerId, moved: false, el: slotEl };
      try { slotEl.setPointerCapture(e.pointerId); } catch (err) {}
    });
    el.trayslots.addEventListener('pointermove', (e) => {
      if (!trayDrag || e.pointerId !== trayDrag.pid) return;
      if (!trayDrag.moved && Math.hypot(e.clientX - trayDrag.x0, e.clientY - trayDrag.y0) > 12) {
        trayDrag.moved = true; trayDrag.el.classList.add('tray-dragging');
      }
      if (trayDrag.moved) updateTrayDragUi(e);
    });
    const endTrayDrag = (e, cancel) => {
      if (!trayDrag || e.pointerId !== trayDrag.pid) return;
      const d = trayDrag; trayDrag = null;
      if (cancel) { clearTrayDragUi(); return; }
      if (!d.moved) return;   // 짧은 탭 — click 핸들러가 기존 자동 매칭 서빙
      const ci = custCardAt(e.clientX, e.clientY);
      clearTrayDragUi();
      trayDragSuppressUntil = performance.now() + 420;
      SFX.ensureAudio();
      if (ci >= 0) engine.serveTraySlotTo(ci, d.slot);
      else if (S.tray && S.tray[d.slot]) toast('손님 카드 위에 끌어다 놓아 서빙하세요!', 'info');
    };
    el.trayslots.addEventListener('pointerup', (e) => endTrayDrag(e, false));
    el.trayslots.addEventListener('pointercancel', (e) => endTrayDrag(e, true));
  }
  // v24: 원터치 기름 보충 버튼 (35% 미만일 때만 표시) · 원터치 특제 토핑 버튼 2종
  if (el.oilQuick) el.oilQuick.addEventListener('click', (e) => {
    e.stopPropagation(); SFX.ensureAudio();
    engine.pourOil();
  });
  // v25: '✨ 속 듬뿍' — 도마 2단계(속 넣음)에서 한 스푼 더 (단가 +400원 · 과압 구간 78%)
  if (el.extraFill) el.extraFill.addEventListener('click', (e) => {
    e.stopPropagation(); SFX.ensureAudio();
    engine.extraFill();
  });
  if (el.topRow) {
    el.topRow.querySelectorAll('.topbtn').forEach((b) => {
      if (b.dataset.top === 'extraHoney') {
        // v32: 🍯 꿀+ 도 시나몬 병처럼 도구형 토핑 — 미리 켜기 없이 톡 누르면 원터치 뿌리기, 끌어다 놓으면 드롭한 호떡/쟁반에 바로 뿌리기
        let hpress = null;
        b.addEventListener('pointerdown', (e) => {
          SFX.ensureAudio();
          if (S.phase !== 'play') return;
          hpress = { x: e.clientX, y: e.clientY, pid: e.pointerId, moved: false };
          try { b.setPointerCapture(e.pointerId); } catch (err) {}
        });
        b.addEventListener('pointermove', (e) => {
          if (!hpress) return;
          if (!hpress.moved && Math.hypot(e.clientX - hpress.x, e.clientY - hpress.y) > DRAG_THRESH_PX) hpress.moved = true;
          if (hpress.moved) updateHoneyDrag(e.clientX, e.clientY);
        });
        const endHoneyBtn = (e, cancel) => {
          if (!hpress) return;
          const hp = hpress; hpress = null;
          const tgt = cancel ? null : cinnaDropTargetAt(e.clientX, e.clientY);
          clearHoneyDrag();
          if (cancel) return;
          if (!hp.moved) { engine.honeyTap('button'); return; }
          engine.honeyDrop(tgt);
        };
        b.addEventListener('pointerup', (e) => endHoneyBtn(e, false));
        b.addEventListener('pointercancel', (e) => endHoneyBtn(e, true));
        b.addEventListener('click', (e) => { e.stopPropagation(); SFX.ensureAudio(); if (e.detail === 0) engine.honeyTap('button'); });
        return;
      }
      b.addEventListener('click', (e) => {
        e.stopPropagation(); SFX.ensureAudio();
        engine.toggleTopping(b.dataset.top);
      });
    });
  }
  // v27: 내 쪽 일괄 '👋 인사' 버튼 — 한 번 누르면 앞에 있는 미인사 손님 전부에게 인사
  if (el.btnGreet) el.btnGreet.addEventListener('click', (e) => {
    e.stopPropagation(); SFX.ensureAudio();
    engine.greetAllCustomers();
  });

  // v26: 상단 보조 압력 미니 게이지(#pressHud) 제거 — 압력 표시는 가로형 압력 바 하나로 통일(중복·충돌 제거)

  // ---------- 캔버스 (v7: 통합 1인칭 3D WebGL 스테이지 + 2D 오버레이 + 2D FX) ----------
  R.initRender(el.stove, el.ovcv);
  FX.init(el.fxcvs);
  OverFX.init(el.fxcv);
  const canvasPos = (e) => {
    const rc = el.stove.getBoundingClientRect();
    return { x: (e.clientX - rc.left) * (R.G.W / (rc.width || R.G.W)), y: (e.clientY - rc.top) * (R.G.H / (rc.height || R.G.H)) };
  };
  // (4차) 자유 철판 포인터 제스처 — 짧은 탭(뒤집기/건지기) / 홀드(누르개) / 드래그(반죽 밀기) / v17: 빈 철판은 더블탭만 빚기(1회 탭 오터치 차단) · 도마 생반죽 드래그 / 재료통 드래그
  // v31: 🧂 시나몬 병 드래그-드롭 대상 판정 — 하단/옆 쟁반 칸(.trayslot) · 3D 쟁반 · 철판 호떡(다 구워진 호떡 포함 · 엔진이 상태 판정)
  function cinnaDropTargetAt(clientX, clientY) {
    try {
      const e2 = document.elementFromPoint(clientX, clientY);
      const slot = e2 && e2.closest ? e2.closest('.trayslot') : null;
      if (slot && slot.dataset && slot.dataset.ing) {
        const m = /^trayslot(\d+)$/.exec(slot.id || '');
        return { kind: 'cup', slot: m ? parseInt(m[1], 10) : -1 };
      }
    } catch (err) {}
    const rc = el.stove.getBoundingClientRect();
    if (clientX >= rc.left && clientX <= rc.right && clientY >= rc.top && clientY <= rc.bottom) {
      const cv = R.clientToCanvas(clientX, clientY);
      const id = R.hitItem(cv.x, cv.y);
      if (id >= 0) return { kind: 'item', id };
      if (R.hitBench(cv.x, cv.y) === 'tray') return { kind: 'tray' };
    }
    return null;
  }
  function updateCinnaDrag(clientX, clientY) {
    const rc = el.stove.getBoundingClientRect();
    const cv = R.clientToCanvas(clientX, clientY);
    const tgt = cinnaDropTargetAt(clientX, clientY);
    document.querySelectorAll('#trayslots .trayslot.cinna-drop').forEach((s2) => s2.classList.remove('cinna-drop'));
    let tItem = -1, tTray = false, tSlot = -1;
    if (tgt && tgt.kind === 'cup') { tSlot = tgt.slot; const s2 = document.getElementById('trayslot' + tSlot); if (s2) s2.classList.add('cinna-drop'); }
    else if (tgt && tgt.kind === 'item') tItem = tgt.id;
    else if (tgt && tgt.kind === 'tray') tTray = true;
    const inCanvas = clientX >= rc.left && clientX <= rc.right && clientY >= rc.top && clientY <= rc.bottom;
    R.G.cinnaDrag = inCanvas ? { x: cv.x, y: cv.y, targetItem: tItem, targetTray: tTray } : null;
    R.G.cinnaUi = Object.assign(R.G.cinnaUi || {}, { dragging: true, x: clientX, y: clientY, targetItem: tItem, targetTray: tTray, targetSlot: tSlot, inCanvas });
  }
  function clearCinnaDrag() {
    try { document.querySelectorAll('#trayslots .trayslot.cinna-drop').forEach((s2) => s2.classList.remove('cinna-drop')); } catch (err) {}
    R.G.cinnaDrag = null;
    if (R.G.cinnaUi) R.G.cinnaUi = Object.assign({}, R.G.cinnaUi, { dragging: false, targetItem: -1, targetTray: false, targetSlot: -1 });
  }
  // v32: 🍯 꿀+ 버튼 드래그 — 쟁반 칸/3D 쟁반/철판 호떡 위로 끌어다 놓으면 바로 꿀+ 토핑 완료
  function updateHoneyDrag(clientX, clientY) {
    const rc = el.stove.getBoundingClientRect();
    const cv = R.clientToCanvas(clientX, clientY);
    const tgt = cinnaDropTargetAt(clientX, clientY);
    document.querySelectorAll('#trayslots .trayslot.honey-drop').forEach((s2) => s2.classList.remove('honey-drop'));
    let tItem = -1, tTray = false, tSlot = -1;
    if (tgt && tgt.kind === 'cup') { tSlot = tgt.slot; const s2 = document.getElementById('trayslot' + tSlot); if (s2) s2.classList.add('honey-drop'); }
    else if (tgt && tgt.kind === 'item') tItem = tgt.id;
    else if (tgt && tgt.kind === 'tray') tTray = true;
    const inCanvas = clientX >= rc.left && clientX <= rc.right && clientY >= rc.top && clientY <= rc.bottom;
    R.G.honeyDrag = inCanvas ? { x: cv.x, y: cv.y, targetItem: tItem, targetTray: tTray } : null;
    R.G.honeyUi = Object.assign(R.G.honeyUi || {}, { dragging: true, x: clientX, y: clientY, targetItem: tItem, targetTray: tTray, targetSlot: tSlot, inCanvas });
  }
  function clearHoneyDrag() {
    try { document.querySelectorAll('#trayslots .trayslot.honey-drop').forEach((s2) => s2.classList.remove('honey-drop')); } catch (err) {}
    R.G.honeyDrag = null;
    if (R.G.honeyUi) R.G.honeyUi = Object.assign({}, R.G.honeyUi, { dragging: false, targetItem: -1, targetTray: false, targetSlot: -1 });
  }
  el.stove.addEventListener('pointerdown', (e) => {
    SFX.ensureAudio();
    if (S.phase !== 'play') return;
    const p = canvasPos(e);
    // v31: 🧂 상시 시나몬 병 — 톡 누르면 원터치로 가장 알맞은 쟁반 호떡에 뿌리고, 끌면 쟁반/철판 호떡 위로 드래그-드롭
    if (R.cinnaHit) {
      const ch = R.cinnaHit(p.x, p.y);
      if (ch === 'bottle') {
        ptr = { kind: 'cinnaBottle', x0: p.x, y0: p.y, pid: e.pointerId, moved: false };
        try { el.stove.setPointerCapture(e.pointerId); } catch (err) {}
        return;
      }
    }
    // (v11: 길고양이·비둘기 방해 동물 제거 — 탭 쫓기 제스처 없음)
    // 6차: 철판에 불이 났을 때 불 위를 누르고 있으면 빨간 미니 소화기로 진화 (S.ext 좌표 = 클라이언트 px)
    if (S.fire && S.fire.active) {
      const fp = engine.firePx();
      if (fp && Math.hypot(e.clientX - fp.x, e.clientY - fp.y) <= Math.max(EXT_RANGE_PX, R.G.itemR * 2.2)) {
        ptr = { kind: 'ext', pid: e.pointerId };
        engine.extinguisherDown(); engine.extinguisherMove(e.clientX, e.clientY);
        try { el.stove.setPointerCapture(e.pointerId); } catch (err) {}
        return;
      }
    }
    const id = R.hitItem(p.x, p.y);
    if (id >= 0) {
      const it = engine.itemById(id);
      if (it && it.frozenUntil > S.now) { engine.tapItem(id); return; }      // 얼음은 탭 즉시 깨기
      if (it && it.smokeUntil > S.now) { engine.tapItem(id); return; }        // 연기는 탭 즉시 닦기
      if (it && it.stage === 'press' && !it.pressing) {
        if (engine.pressDown(id)) { ptr = { kind: 'press', id, x0: p.x, y0: p.y, pid: e.pointerId, moved: false }; try { el.stove.setPointerCapture(e.pointerId); } catch (err) {} }
        return;
      }
      ptr = { kind: 'item', id, x0: p.x, y0: p.y, pid: e.pointerId, moved: false };
      try { el.stove.setPointerCapture(e.pointerId); } catch (err) {}
      return;
    }
    if (R.hitPlate(p.x, p.y)) {
      ptr = { kind: 'plate', x0: p.x, y0: p.y, pid: e.pointerId, moved: false };
      try { el.stove.setPointerCapture(e.pointerId); } catch (err) {}
      return;
    }
    const bk = R.hitBench(p.x, p.y);
    if (bk) {
      if (bk === 'board') {
        // v17: 도마 생반죽을 드래그해 빈 철판에 놓기 — 생반죽이 있으면 드래그 시작(짧은 탭은 기존처럼 생반죽 안내/보충)
        if (S.bench.dough) {
          dragSt = { id: 'board', x0: p.x, y0: p.y, moved: false, pid: e.pointerId };
          try { el.stove.setPointerCapture(e.pointerId); } catch (err) {}
        } else engine.tapTub('dough');
        return;
      }
      // v34: 속재료 그릇 — 톡 하면 스푼으로 떠 넣기, 도마로 끌어다 놓아도 떠 넣는다
      if (bk === 'bowl') {
        dragSt = { id: 'bowl', x0: p.x, y0: p.y, moved: false, pid: e.pointerId };
        try { el.stove.setPointerCapture(e.pointerId); } catch (err) {}
        return;
      }
      // v10: 3D 보온 쟁반 소품 탭 → 맞는 주문에 서빙 / 없으면 하단 🧺 쟁반 칸 반짝 안내
      if (bk === 'tray') { engine.tapTray(); return; }
      dragSt = { id: bk, x0: p.x, y0: p.y, moved: false, pid: e.pointerId };
      try { el.stove.setPointerCapture(e.pointerId); } catch (err) {}
      return;
    }
    // v7: 창밖 3D 손님을 직접 탭 → 주문 서빙/인사 (HUD 카드와 동일)
    const cslot = R.hitCustomer ? R.hitCustomer(e.clientX, e.clientY) : -1;
    if (cslot >= 0) {
      ptr = { kind: 'cust', slot: cslot, x0: p.x, y0: p.y, pid: e.pointerId, moved: false };
      try { el.stove.setPointerCapture(e.pointerId); } catch (err) {}
      return;
    }
  });
  el.stove.addEventListener('pointermove', (e) => {
    const p = canvasPos(e);
    if (!ptr && !dragSt) {
      // v11: 손님 앞 보온 쟁반·3D 소품 호버 안내 (커서 포인터 + 쟁반 하이라이트/탭 가이드)
      if (R.cinnaHit && R.cinnaHit(p.x, p.y) === 'bottle') { el.stove.style.cursor = 'pointer'; return; }
      const bk = S.phase === 'play' ? R.hitBench(p.x, p.y) : null;
      const hv = R.G.hover || (R.G.hover = { bench: null, tray: false });
      if (hv.bench !== (bk || null)) { hv.bench = bk || null; hv.tray = bk === 'tray'; }
      el.stove.style.cursor = (bk === 'tray' || bk === 'oil' || bk === 'board' || bk === 'trash' || bk === 'bowl') ? 'pointer' : '';
      return;
    }
    if (ptr) {
      if (ptr.kind === 'ext') { engine.extinguisherMove(e.clientX, e.clientY); return; }
      if (ptr.kind === 'cust') { if (Math.hypot(p.x - ptr.x0, p.y - ptr.y0) > DRAG_THRESH_PX) ptr.moved = true; return; }
      // v31: 🧂 시나몬 병을 끌면 드래그 고스트 + 대상 하이라이트 (직접 탭이면 pointerup 에서 원터치 뿌리기)
      if (ptr.kind === 'cinnaBottle') {
        if (!ptr.moved && Math.hypot(p.x - ptr.x0, p.y - ptr.y0) > DRAG_THRESH_PX) ptr.moved = true;
        if (ptr.moved) updateCinnaDrag(e.clientX, e.clientY);
        return;
      }
      const dist = Math.hypot(p.x - ptr.x0, p.y - ptr.y0);
      // v7: 호떡을 위로 살짝 스와이프해도 뒤집기 (탭과 같은 동작)
      if (!ptr.moved && ptr.kind === 'item' && (p.y - ptr.y0) < -16 && Math.abs(p.y - ptr.y0) > Math.abs(p.x - ptr.x0) * 1.4) {
        const iid = ptr.id; ptr = null; engine.tapItem(iid); return;
      }
      if (!ptr.moved && dist > DRAG_THRESH_PX) {
        ptr.moved = true;
        if (ptr.kind === 'item' || ptr.kind === 'press') {
          const it = engine.itemById(ptr.id);
          if (it && it.stage !== 'reserved') {   // 6차: 탄 호떡도 쓰레기통으로 끌어다 버릴 수 있다
            if (ptr.kind === 'press') engine.cancelPress(ptr.id);   // 누르개를 꾹 누르다 끌면 밀기로 전환
            const n0 = R.pxToNorm(ptr.x0, ptr.y0);
            ptr.grabDx = it.x - n0.x; ptr.grabDy = it.y - n0.y;
            ptr.kind = 'drag';
            engine.dragStart(ptr.id);
          }
        }
      }
      if (ptr.kind === 'drag') {
        const n = R.pxToNorm(p.x, p.y);
        engine.dragMove(ptr.id, n.x + ptr.grabDx, n.y + ptr.grabDy);
      }
      return;
    }
    if (!dragSt) return;
    if (!dragSt.moved && Math.hypot(p.x - dragSt.x0, p.y - dragSt.y0) > 12) dragSt.moved = true;
    if (dragSt.moved) {
      const n = R.pxToNorm(p.x, p.y);
      const fromBoard = dragSt.id === 'board';
      const fromBowl = dragSt.id === 'bowl';
      const bsh = S.bench && S.bench.shape;
      const boardIng = (fromBoard && bsh && bsh.step > 0 && bsh.ing) ? bsh.ing : (S.fill || 'honey');
      R.G.drag = { ing: fromBoard ? boardIng : (fromBowl ? (S.fill || 'honey') : dragSt.id), fromBoard, fromBowl, src: dragSt.id, x: p.x, y: p.y, target: R.hitBench(p.x, p.y), targetPlate: R.hitPlate(p.x, p.y), nx: n.x, ny: n.y,
        shapedStep: fromBoard && bsh ? (bsh.step || 0) : 0, extra: !!(fromBoard && bsh && bsh.step > 0 && bsh.extra) };
    }
  });
  const finishPointer = (e, cancel) => {
    const p = canvasPos(e);
    if (ptr) {
      const g2 = ptr; ptr = null;
      if (cancel) {
        if (g2.kind === 'press') engine.cancelPress(g2.id);
        else if (g2.kind === 'drag') engine.dragEnd(g2.id);
        else if (g2.kind === 'ext') engine.extinguisherUp();
        else if (g2.kind === 'cinnaBottle') clearCinnaDrag();
        return;
      }
      if (g2.kind === 'press') { engine.pressUp(g2.id); return; }
      if (g2.kind === 'ext') { engine.extinguisherUp(); return; }
      if (g2.kind === 'cust') { if (!g2.moved) engine.tapCustomer(g2.slot); return; }
      // v31: 🧂 시나몬 병 — 톡 누르면 원터치 뿌리기, 끌어다 놓았으면 그 자리(쟁반 칸/쟁반/철판 호떡)에 뿌리기
      if (g2.kind === 'cinnaBottle') {
        const tgt = g2.moved ? cinnaDropTargetAt(e.clientX, e.clientY) : null;
        clearCinnaDrag();
        if (!g2.moved) engine.cinnaTap('bottle'); else engine.cinnaDrop(tgt);
        return;
      }
      if (g2.kind === 'item') { engine.tapItem(g2.id); return; }
      if (g2.kind === 'drag') {
        const n = R.pxToNorm(p.x, p.y);
        engine.dragMove(g2.id, n.x + g2.grabDx, n.y + g2.grabDy);
        engine.dragEnd(g2.id, { trash: R.hitTrash(p.x, p.y) });
        return;
      }
      if (g2.kind === 'plate') {
        const n = R.pxToNorm(p.x, p.y);
        const nowT = performance.now();
        const dt = nowT - lastPlateTap.t;
        const dist = Math.hypot(p.x - lastPlateTap.x, p.y - lastPlateTap.y);
        S.plateTapLog = S.plateTapLog || [];
        if (dt <= PLATE_DBL_MS && dist <= PLATE_DBL_PX) {
          // v17/v18: 더블탭(400ms 이내) → 그 자리에 선택한 재료로 반죽 올리기
          lastPlateTap = { t: 0, x: 0, y: 0 };
          const okp = engine.requestCraft(S.fill, { x: n.x, y: n.y });
          S.plateTapLog.push({ type: okp ? 'double' : 'double-fail', x: +n.x.toFixed(3), y: +n.y.toFixed(3), t: Math.round(nowT) });
          if (S.plateTapLog.length > 60) S.plateTapLog.shift();
          if (okp) SFX.sfxUi();
        } else {
          // v17: 빈 철판 1회 탭으로는 반죽을 절대 올리지 않는다(오터치 차단) — 두 번 톡톡 또는 도마 생반죽 드래그 안내
          lastPlateTap = { t: nowT, x: p.x, y: p.y };
          // v18: 같은 빈 철판 오터치 안내 토스트는 쿨다운(4.5초에 1회) — 기름 부족·화재 같은 중요한 알림을 덮지 않는다
          // v32: 안내 토스트는 판당 2회까지만(쿨다운은 유지) — 2회 이후에는 토스트 없이 조용히 넘어간다
          const showToast = plateToastCount < 2 && (nowT - lastPlateToastAt) >= PLATE_TOAST_CD_MS;
          S.plateTapLog.push({ type: 'single', x: +n.x.toFixed(3), y: +n.y.toFixed(3), t: Math.round(nowT), toast: showToast, toastCount: plateToastCount });
          if (S.plateTapLog.length > 60) S.plateTapLog.shift();
          if (showToast) { lastPlateToastAt = nowT; plateToastCount++; toast('빈 철판은 두 번 톡톡! 또는 도마 생반죽을 철판으로 끌어다 놓으세요', 'info'); }
        }
        return;
      }
    }
    if (!dragSt) return;
    const d = dragSt; dragSt = null; R.G.drag = null;
    if (cancel) return;
    if (!d.moved) {
      if (d.id === 'board') {
        // v25: 도마를 톡 → 반죽 펴기 → 속 넣기 → 오므리기 3단계 (빠른 톡톡은 2단계에서 ✨ 속 듬뿍)
        const nowT = performance.now();
        const dtb = nowT - lastBoardTap.t, distb = Math.hypot(p.x - lastBoardTap.x, p.y - lastBoardTap.y);
        const dblb = dtb <= PLATE_DBL_MS && distb <= PLATE_DBL_PX;
        if (dblb) lastBoardTap = { t: 0, x: 0, y: 0 }; else lastBoardTap = { t: nowT, x: p.x, y: p.y };
        engine.tapBoard({ dbl: dblb });
      } else if (ING[d.id]) engine.pickFilling(d.id, 'button');
      else if (d.id === 'bowl') engine.tapBowl('bowl');
      else engine.tapTub(d.id);
      return;
    }
    const bk = R.hitBench(p.x, p.y);
    const onPlate = R.hitPlate(p.x, p.y);
    if (d.id === 'oil') {
      if (onPlate) engine.pourOil();   // 기름병을 철판 위로 드래그해도 기름을 붓는다
      return;
    }
    if (d.id === 'bowl') {
      // v34: 속재료 그릇을 도마 위 반죽으로 끌어다 놓기 → 스푼으로 떠 넣기
      if (bk === 'board') engine.tapBowl('bowl-drag');
      else toast('🥣 속재료 통은 도마 위 반죽에 톡 놓아 주세요', 'info');
      return;
    }
    if (d.id === 'board') {
      // v25: 도마 반죽을 빈 철판에 끌어다 놓기 — 3단계로 빚은 반죽이면 그 모양(✨ 속 듬뿍 포함) 그대로, 아직이면 기존 빠른 경로
      // v34: 도마 반죽을 쓰레기통에 끌어다 놓으면 버린다(잘못 넣은 속도 여기서 바꿀 수 있다)
      if (onPlate) { const n = R.pxToNorm(p.x, p.y); engine.placeShapedBoard(n.x, n.y); }
      else if (bk === 'trash') engine.discardBoard('drag');
      else if (bk === 'board') engine.tapTub('dough');
      return;
    }
    if (d.id === 'dough') {
      if (bk === 'board' || onPlate) engine.tapTub('dough');
      return;
    }
    if (onPlate) {
      const n = R.pxToNorm(p.x, p.y);
      engine.selectIng(d.id); engine.requestCraft(d.id, { x: n.x, y: n.y });
    } else if (bk === 'board') { if (ING[d.id]) engine.pickFilling(d.id); else engine.tapTub(d.id); }
  };
  el.stove.addEventListener('pointerup', (e) => finishPointer(e, false));
  el.stove.addEventListener('pointercancel', (e) => finishPointer(e, true));
  window.addEventListener('pointerup', (e) => { if (ptr && ptr.kind === 'press') { const id = ptr.id; ptr = null; engine.pressUp(id); } });
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(() => { R.resize('resize-observer'); });
    ro.observe(el.stage);
  }
  window.addEventListener('resize', () => { R.resize('window-resize'); FX.resize(); OverFX.resize(); });
  // v14: 가로↔세로 회전(orientationchange) — 일부 모바일 브라우저는 회전 직후 한 박자 늦게 크기가 확정된다
  // v16: iOS Safari 가로 회전 직후 주소창·하단바 애니메이션으로 가용 높이(innerHeight/visualViewport)가 150~350ms 뒤에야 확정되는 문제 대비 —
  //      150ms·350ms 지연 resize 를 함께 예약하고, visualViewport resize 도 같은 방식으로 따라간다
  const settleResize = (src) => {
    R.resize(src); FX.resize(); OverFX.resize();
    setTimeout(() => { R.resize(src + '+150'); }, 150);
    setTimeout(() => { R.resize(src + '+350'); FX.resize(); OverFX.resize(); }, 350);
  };
  window.addEventListener('orientationchange', () => {
    settleResize('orientationchange');
    setTimeout(() => { R.resize('orientationchange+160'); FX.resize(); OverFX.resize(); }, 160);
    setTimeout(() => { R.resize('orientationchange+420'); }, 420);
  });
  if (window.screen && window.screen.orientation && window.screen.orientation.addEventListener) {
    window.screen.orientation.addEventListener('change', () => { R.resize('so-change'); setTimeout(() => R.resize('so-change+180'), 180); });
  }
  if (window.visualViewport && window.visualViewport.addEventListener) {
    window.visualViewport.addEventListener('resize', () => { settleResize('vv-resize'); });
  }

  // ---------- 상단/로비 버튼 ----------
  el.verChip.textContent = 'v34 · ' + BUILD;
  el.nick.value = S.name;
  el.nick.addEventListener('input', () => {
    S.name = cleanName(el.nick.value);
    saveName();
    if (RoomNet.ROOM.isHost && RoomNet.ROOM.players.length) {
      const hp = RoomNet.ROOM.players.find((p) => p.id === 'host');
      if (hp) hp.n = S.name || '사장님';
      if (S.screen === 'room' || S.screen === 'game') LobbyUi.renderRoom();
      Lobby.publishLobby(true);
    }
  });
  el.btnSfx.setAttribute('aria-pressed', S.cfg.snd ? 'true' : 'false');
  el.btnSfx.addEventListener('click', () => {
    S.cfg.snd = !S.cfg.snd; saveCfg();
    el.btnSfx.setAttribute('aria-pressed', S.cfg.snd ? 'true' : 'false');
    if (S.cfg.snd) { SFX.ensureAudio(); SFX.sfxUi(); }
  });
  el.btnBgm.setAttribute('aria-pressed', S.cfg.bgm ? 'true' : 'false');
  el.btnBgm.addEventListener('click', () => {
    S.cfg.bgm = !S.cfg.bgm; saveCfg();
    el.btnBgm.setAttribute('aria-pressed', S.cfg.bgm ? 'true' : 'false');
    if (S.cfg.bgm) startBgm(); else stopBgm();
  });
  el.btnHelp.addEventListener('click', () => { SFX.sfxUi(); try { renderHelpMissions(); } catch (e) {} el.pHelp.hidden = false; });
  el.btnHelpClose.addEventListener('click', () => { SFX.sfxUi(); el.pHelp.hidden = true; });

  el.btnSolo.addEventListener('click', () => { SFX.ensureAudio(); SFX.sfxUi(); startSolo(); });
  // v33: AI 대결 → 난이도 선택 모달(보통·어려움) → 선택한 난이도로 바로 시작
  const closeAiPick = () => { if (el.pAiPick) el.pAiPick.hidden = true; };
  if (el.btnAi) el.btnAi.addEventListener('click', () => { SFX.ensureAudio(); SFX.sfxUi(); if (el.pAiPick) el.pAiPick.hidden = false; });
  if (el.btnAiCancel) el.btnAiCancel.addEventListener('click', () => { SFX.sfxUi(); closeAiPick(); });
  if (el.pAiPick) el.pAiPick.addEventListener('click', (e) => { if (e.target === el.pAiPick) closeAiPick(); });
  el.btnAiEasy.addEventListener('click', () => { SFX.ensureAudio(); SFX.sfxUi(); closeAiPick(); startAi('easy'); });
  el.btnAiHard.addEventListener('click', () => { SFX.ensureAudio(); SFX.sfxUi(); closeAiPick(); startAi('hard'); });
  if (el.btnSim) el.btnSim.addEventListener('click', () => { SFX.ensureAudio(); SFX.sfxUi(); startSim(); });
  // v33: 하단 3탭 (홈 · 멀티 · 내 가게) 전환
  document.querySelectorAll('.lntab').forEach((b) => b.addEventListener('click', () => { SFX.ensureAudio(); SFX.sfxUi(); LobbyUi.setLobbyTab(b.dataset.lpage); }));

  // ---------- 6차: 빨간 미니 소화기 (v10: 탭=즉시 소화기 모드/안내 · 불 있으면 자동 조준 홀드로 0.75초 진화) ----------
  if (el.extBtn) {
    el.extBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault(); SFX.ensureAudio();
      if (S.fire && S.fire.active) {
        engine.extinguisherAutoDown();               // 불 쪽으로 자동 조준하며 분사
        el.extBtn.classList.add('aim');
        try { el.extBtn.setPointerCapture(e.pointerId); } catch (err) {}
      } else {
        engine.extinguisherDown(); engine.extinguisherUp();
        toast('🧯 소화기는 불이 났을 때! 불 위를 꾹 누르거나 🧯 버튼을 꾹 누르고 있으면 0.75초 만에 꺼져요', 'info');
      }
    });
    el.extBtn.addEventListener('pointermove', (e) => { if (S.ext && S.ext.down && !S.ext.auto) engine.extinguisherMove(e.clientX, e.clientY); });
    const extEnd = () => { engine.extinguisherUp(); el.extBtn.classList.remove('aim'); };
    el.extBtn.addEventListener('pointerup', extEnd);
    el.extBtn.addEventListener('pointercancel', extEnd);
    el.extBtn.addEventListener('lostpointercapture', extEnd);
  }
  // ---------- v7: 하단 재료통 HUD (탭 → 자동 자리 빚기 · 철판으로 드래그 드롭 → 그 자리에 빚기) ----------
  //  v10: 고구마 호떡 해금 시 5번째 버튼을 같은 핸들러로 붙인다
  let tubDrag = null;
  const bindTubBtn = (b) => {
    if (!b || b._bound) return; b._bound = true;
    b.addEventListener('pointerdown', (e) => {
      SFX.ensureAudio();
      if (S.phase !== 'play') return;
      const id = b.dataset.tub;
      tubDrag = { id, x0: e.clientX, y0: e.clientY, moved: false, pid: e.pointerId, btn: b };
      // v24: 재료(맛) 버튼을 누르자마자 해당 맛으로 선택 — 꾹 누르거나 바로 끌어도 그 맛으로 빚는다
      if (id !== 'dough' && ING[id]) {
        if (!(id === 'honey' && engine.boardHoneyReady())) engine.selectIng(id);   // 꿀 더 넣기는 선택 맛을 바꾸지 않는다
        S.tubDragLog = S.tubDragLog || [];
        S.tubDragLog.push({ id, phase: 'down', n: 0, t: Math.round(performance.now()) });
        if (S.tubDragLog.length > 60) S.tubDragLog.shift();
      }
      try { b.setPointerCapture(e.pointerId); } catch (err) {}
    });
    b.addEventListener('pointermove', (e) => {
      if (!tubDrag || tubDrag.pid !== e.pointerId) return;
      if (!tubDrag.moved && Math.hypot(e.clientX - tubDrag.x0, e.clientY - tubDrag.y0) > 12) {
        tubDrag.moved = true;
        S.tubDragLog = S.tubDragLog || [];
        S.tubDragLog.push({ id: tubDrag.id, phase: 'drag', n: S.tubDragLog.length, t: Math.round(performance.now()) });
        if (S.tubDragLog.length > 60) S.tubDragLog.shift();
      }
      if (tubDrag.moved && R.G && R.G.W) {
        const p = R.clientToCanvas(e.clientX, e.clientY);
        const n = R.pxToNorm(p.x, p.y);
        const fromBoard = tubDrag.id === 'dough';
        R.G.drag = { ing: fromBoard ? (S.fill || 'honey') : tubDrag.id, fromBoard, fromTub: !fromBoard, src: tubDrag.id, x: p.x, y: p.y, target: R.hitBench(p.x, p.y), targetPlate: R.hitPlate(p.x, p.y), nx: n.x, ny: n.y };
      }
    });
    const tubEnd = (e) => {
      if (!tubDrag || tubDrag.pid !== e.pointerId) return;
      const d = tubDrag; tubDrag = null; R.G.drag = null;
      if (e.type === 'pointercancel') return;
      if (!d.moved) { if (ING[d.id]) engine.pickFilling(d.id); else engine.tapTub(d.id); return; }
      const p = R.clientToCanvas(e.clientX, e.clientY);
      const onPlate = R.hitPlate(p.x, p.y);
      S.tubDragLog = S.tubDragLog || [];
      const n = R.pxToNorm(p.x, p.y);
      S.tubDragLog.push({ id: d.id, phase: onPlate ? 'drop' : 'outside', nx: +n.x.toFixed(3), ny: +n.y.toFixed(3), t: Math.round(performance.now()) });
      if (S.tubDragLog.length > 60) S.tubDragLog.shift();
      if (onPlate) {
        if (d.id === 'oil') engine.pourOil();
        else if (d.id === 'dough') engine.requestCraft(S.fill || 'honey', { x: n.x, y: n.y });   // v17: 반죽 버튼도 철판으로 끌어다 놓으면 빚기
        else { engine.selectIng(d.id); engine.requestCraft(d.id, { x: n.x, y: n.y }); }
      }
    };
    b.addEventListener('pointerup', tubEnd);
    b.addEventListener('pointercancel', tubEnd);
  };
  document.querySelectorAll('.tubbtn').forEach(bindTubBtn);
  el.bindTubBtn = bindTubBtn;
  // 찬바람 돌풍 천막 배너 닫기
  if (el.gust) el.gust.addEventListener('click', () => { SFX.ensureAudio(); engine.closeGust(); });
  // (v11: 길고양이·비둘기 방해 동물 제거 — #pest 버튼 없음)
  // 업그레이드 상점 구매 버튼 (위임)
  if (el.simShopList) el.simShopList.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('.ubuy') : null;
    if (!b || b.disabled) return;
    SFX.ensureAudio();
    if (engine.buyUpgrade(b.dataset.upg)) { OverUi.renderSimShop(); if (OverUi.refreshFranchise) OverUi.refreshFranchise(); if (S.result) S.result.settle = S.result.settle || {}; }
  });

  // v28: 방 만들기 — 대결 방식 설명 · 레이스는 시간 제한 없음(게임 시간 비활성)
  const syncRuleUi = () => {
    const rl = el.rRule ? el.rRule.value : 'duel';
    const R = MULTI_RULES[rl] || MULTI_RULES.duel;
    if (el.rRuleDesc) el.rRuleDesc.textContent = R.desc;
    if (el.rDur) { el.rDur.disabled = rl === 'race'; el.rDur.title = rl === 'race' ? '레이스는 시간 제한이 없어요' : ''; }
  };
  if (el.rRule) el.rRule.addEventListener('change', syncRuleUi);
  syncRuleUi();
  // 방 만들기
  el.btnCreate.addEventListener('click', () => {
    SFX.sfxUi(); LobbyUi.readName();
    el.rTitle.value = S.name ? S.name + '의 호떡집' : '영통 호떡대첩';
    el.errCreate.textContent = '';
    syncRuleUi();
    el.pCreate.hidden = false;
  });
  el.btnCreateCancel.addEventListener('click', () => { el.pCreate.hidden = true; });
  el.btnMake.addEventListener('click', () => { LobbyUi.makeRoom(); });
  document.getElementById('btnSimReset').addEventListener('click', () => { SFX.sfxUi(); LobbyUi.resetSimFromLobby(); });
  el.btnQuick.addEventListener('click', () => { LobbyUi.quickJoin(); });
  el.btnJoin.addEventListener('click', () => { LobbyUi.joinByCode(); });
  el.joinCode.addEventListener('keydown', (e) => { if (e.key === 'Enter') LobbyUi.joinByCode(); });
  el.btnLchat.addEventListener('click', () => { const v = el.lchatIn.value; el.lchatIn.value = ''; Lobby.sendLobbyChat(v); });
  el.lchatIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const v = el.lchatIn.value; el.lchatIn.value = ''; Lobby.sendLobbyChat(v); } });
  document.querySelectorAll('.ltab').forEach((b) => b.addEventListener('click', () => LobbyUi.setLtab(b.dataset.ltab)));

  // 방 화면 버튼
  el.btnCopy.addEventListener('click', () => {
    try { navigator.clipboard && navigator.clipboard.writeText(RoomNet.ROOM.code); } catch (e) {}
    toast('방 코드 ' + RoomNet.ROOM.code + ' 를 복사했어요', 'info');
  });
  el.btnRchat.addEventListener('click', () => { const v = el.rchatIn.value; el.rchatIn.value = ''; LobbyUi.sendRoomChat(v); });
  el.rchatIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const v = el.rchatIn.value; el.rchatIn.value = ''; LobbyUi.sendRoomChat(v); } });
  el.btnReady.addEventListener('click', () => {
    const me = RoomNet.ROOM.players.find((p) => p.id === RoomNet.ROOM.myId);
    const cur = !!(me && me.ready);
    if (RoomNet.ROOM.isHost) return;
    RoomNet.guestSetReady(!cur);
    el.btnReady.disabled = true; setTimeout(() => { el.btnReady.disabled = false; }, 350);
  });
  el.btnStart.addEventListener('click', () => {
    if (!RoomNet.ROOM.isHost) return;
    SFX.sfxUi();
    RoomNet.hostStart();
  });
  el.btnLeaveRoom.addEventListener('click', () => { SFX.sfxUi(); LobbyUi.leaveToLobby(true); });
  // ---------- 일시정지 · 나가기 확인 ----------
  const pPause = document.getElementById('pPause');
  const running = () => S.screen === 'game' && (S.phase === 'play' || S.phase === 'count' || S.phase === 'judging');
  const openPause = () => {
    if (!running() || !pPause.hidden) return;
    const multi = S.mode === 'multi';
    document.getElementById('pauseTitle').textContent = multi ? '게임에서 나갈까요?' : '⏸ 일시정지';
    document.getElementById('pauseDesc').textContent = multi ? '대결 중에는 시간이 멈추지 않아요. 나가면 이번 판은 포기예요.' : '타이머와 손님이 모두 멈췄어요.';
    document.getElementById('btnPauseQuit').textContent = multi ? '나가기' : '그만 굽기';
    if (!multi) { pauseClock(); SFX.stopSizzle(); }
    pPause.hidden = false;
  };
  const closePause = () => {
    if (pPause.hidden) return;
    pPause.hidden = true;
    if (clockPaused()) { resumeClock(); if (running()) SFX.startSizzle(); }
  };
  closePauseRef = closePause;
  document.getElementById('btnResume').addEventListener('click', () => { SFX.sfxUi(); closePause(); });
  document.getElementById('btnPauseQuit').addEventListener('click', () => {
    SFX.sfxUi(); closePause();
    if (S.mode === 'multi') { toast('방에서 나왔어요', 'info'); LobbyUi.leaveToLobby(); return; }
    engine.quitGame();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && S.mode !== 'multi' && !(S.tut && S.tut.active)) openPause();
  });
  el.btnQuit.addEventListener('click', () => {
    SFX.sfxUi();
    if (S.tut && S.tut.active) { Tut.skipTutorial(); return; }
    openPause();
  });

  // 오버레이 버튼
  el.btnAgain.addEventListener('click', () => { SFX.sfxUi(); OverUi.againFromOver(); });
  el.btnMenu.addEventListener('click', () => { SFX.sfxUi(); OverUi.toMenuFromOver(); });
  el.btnEndless.addEventListener('click', () => { SFX.sfxUi(); engine.continueEndless(); });

  // ---------- 키보드 ----------
  window.addEventListener('keydown', (e) => {
    if (!pPause.hidden) { if (e.key === 'Escape') closePause(); return; }
    if (e.key === 'Escape') {
      if (S.tut && S.tut.active && !S.tut.completed) { Tut.skipTutorial(); return; }
      if (el.pInstall && !el.pInstall.hidden) { PwaUi.closeGuide(); return; }
      if (el.pAiPick && !el.pAiPick.hidden) { el.pAiPick.hidden = true; return; }
      if (!el.pHelp.hidden) el.pHelp.hidden = true;
      if (!el.pCreate.hidden) el.pCreate.hidden = true;
      openPause();
      return;
    }
    if (S.screen === 'lobby' && e.key === 'Enter' && document.activeElement === el.joinCode) return;
    if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'SELECT')) return;
    if (!el.pHelp.hidden) { if (e.key === 'Enter' || e.key === ' ') el.pHelp.hidden = true; return; }
    if (S.screen !== 'game' || S.phase !== 'play') return;
    const k = e.key.toLowerCase();
    SFX.ensureAudio();
    // v32: 1~6 → ALL_MENU 6종 메뉴 선택 (잠긴 메뉴는 안내 토스트)
    if (k >= '1' && k <= '6') {
      const ingId = ALL_MENU[Number(k) - 1];
      if (!ingId) return;
      if (!menuUnlocked(ingId)) {
        const ing = ING[ingId];
        toast(`${ing.emoji} ${ing.name} 호떡은 아직 잠겨 있어요 — 혼자 장사 시뮬 업그레이드 상점에서 해금하세요!`, 'info');
        return;
      }
      engine.selectIng(ingId);
      return;
    }
    if (k === ' ' || k === 'spacebar') { e.preventDefault(); if (!e.repeat) if (engine.boardHoneyReady()) engine.placeShapedBoard(null, null); else engine.pickFilling(S.fill); }   // 도마에 담기 → 한 번 더 누르면 철판
    else if ('zxc'.includes(k)) { if (!e.repeat) engine.tapCustomer('zxc'.indexOf(k)); e.preventDefault(); }
    else if (k === 'g') { if (!e.repeat) engine.greetAllCustomers(); e.preventDefault(); }   // v27: G = 손님 모두에게 인사
    else if (k === 'o') { if (!e.repeat) engine.pourOil(); e.preventDefault(); }
    else if ('qwer'.includes(k)) { if (!e.repeat) engine.fireAttack(ATTACK_ORDER['qwer'.indexOf(k)]); e.preventDefault(); }   // v32: 1~6 메뉴 확장에 따라 공격 단축키는 Q W E R
  });

  // ---------- RoomNet 이벤트 ----------
  RoomNet.onRoom('state', () => {
    LobbyUi.syncSroom();
    if (S.screen === 'room') LobbyUi.renderRoom();
    if (S.screen === 'game') LobbyUi.syncOthers();
    if (RoomNet.ROOM.isHost) Lobby.publishLobby();
  });
  RoomNet.onRoom('players', () => { LobbyUi.syncSroom(); if (S.screen === 'room') LobbyUi.renderRoom(); if (RoomNet.ROOM.isHost) Lobby.publishLobby(); });
  RoomNet.onRoom('chat', (m) => { LobbyUi.pushRoomChat(m); });
  RoomNet.onRoom('attack', (m) => {
    if (S.screen === 'game' && S.phase === 'play') engine.receiveAttack(m.kind, m.n || '친구');
  });
  RoomNet.onRoom('start', () => { if (S.screen === 'room') beginMultiGame(); });
  RoomNet.onRoom('win', (m) => {
    const rule = RoomNet.ROOM.rule || 'duel';
    if (m.id === RoomNet.ROOM.myId) {
      // v28: 서바이벌 '마지막 생존자'는 호스트가 선언 → 내 화면이 아직 play 이면 승리 처리
      if (S.screen === 'game' && S.mode === 'multi') {
        engine.youWon({ reason: m.reason || (rule === 'survival' ? 'survival' : 'win'), winner: m.n || '', rule });
      }
      return;
    }
    if (S.screen === 'game') engine.opponentWon(m.reason === 'allDead' ? '' : (m.n || '친구'), m.m || 0, { rule, dead: m.reason === 'allDead' });
    else if (S.screen === 'room') toast(m.reason === 'allDead' ? '모두 탈락했어요!' : (m.n || '친구') + '님이 먼저 우승했어요!', 'info');
  });
  RoomNet.onRoom('result', (m) => { if (S.screen === 'game') engine.applyResult(m, RoomNet.ROOM.myId); });
  RoomNet.onRoom('notice', (text) => { if (text) toast(text, 'info'); });
  RoomNet.onRoom('sample', (m) => {
    if (S.screen === 'game' && S.phase === 'play') engine.receiveSample(m.ing, m.n || '친구');
  });
  RoomNet.onRoom('closed', () => {
    if (S.screen === 'room' || S.screen === 'game' || S.screen === 'over') {
      engine.abortGame();
      S.screen = 'lobby';
      RoomNet.ROOM.code = '';
      showScreen('lobby');
      toast('방이 닫혔어요 (방장이 나갔어요)', 'warn');
      Lobby.publishLobby(true);
    }
  });

  // engine → ui 콜백
  ui.toast = toast;
  ui.showCount = OverUi.showCount;
  ui.showOver = OverUi.showOver;
  ui.hideOver = OverUi.hideOver;
  ui.onPlayStart = onPlayStart;
  ui.onFever = onFever;
  ui.itemXY = (id) => R.itemCenter(id);
  ui.plateGeom = () => R.plateGeom();
  ui.benchXY = (key) => R.benchCenter(key);            // v7: 3D 투영(도마·기름병·쓰레기통) + HUD 재료통 버튼
  ui.plateXY = () => R.plateCenter();
  ui.oilXY = () => { const p = R.plateCenter(); return p ? { x: p.x, y: p.y } : null; };
  ui.normPx = (nx, ny) => R.normCenter(nx, ny);        // v7: 클라이언트 px — firePx 가 FX·소화기 거리 판정에 공통 사용
  ui.itemRPx = () => R.G.itemR;
  ui.canvasToClient = (x, y) => R.canvasToClient(x, y);
  ui.clientToCanvas = (x, y) => R.clientToCanvas(x, y);
  ui.resetOverFx = () => { OverFX.clear(); };
  // v36: 골목 행인 ↔ 엔진 자연 방문 파이프라인 훅
  ui.requestWalkIn = (slot, remainMs) => R.requestWalkIn(slot, remainMs);
  ui.cancelWalkIn = (slot, why) => R.cancelWalkIn(slot, why);
  ui.arriveCustomer = (slot, via) => engine.arriveCustomer(slot, via);
  ui.pulseHole = () => {};
  ui.flashAtk = flashAtk;
  ui.fxAttackOut = fxAttackOut;
  ui.onServe = onServe;
  ui.onPack = onPack;
  ui.onTrayAdd = onTrayAdd;
  // v31: 🧂 시나몬 상시 병 도구 이벤트 콜백
  ui.onCinnaSprinkle = onCinnaSprinkle;
  ui.onCinnaDone = onCinnaDone;
  ui.onCinnaForce = onCinnaForce;
  // v32: 🍯 꿀+ 즉시 토핑 이벤트 콜백
  ui.onHoneySprinkle = onHoneySprinkle;
  ui.onHoneyDone = onHoneyDone;
  ui.onHoneyForce = onHoneyForce;
  ui.onGreet = onGreet;
  ui.onGreetAll = onGreetAll;
  ui.onLobbyUpdate = () => LobbyUi.renderLobby();
  ui.saveBest = saveBest;
  ui.flashTray = flashTray;

  // net → engine 훅
  net.publishScore = (m) => {
    if (S.mode !== 'multi' || !RoomNet.ROOM.code) return;
    if (RoomNet.ROOM.isHost) RoomNet.hostSetScore(m); else RoomNet.guestSetScore(m);
  };
  net.reportWin = (m) => {
    if (S.mode !== 'multi' || !RoomNet.ROOM.code) return;
    if (RoomNet.ROOM.isHost) RoomNet.hostDeclareWin('host', S.name || '나', m);
    else RoomNet.guestSendWin(m);
  };
  net.sendAttack = (kind) => {
    if (!RoomNet.ROOM.code) return;
    if (RoomNet.ROOM.isHost) RoomNet.hostSendAttack(kind, S.targetId); else RoomNet.guestSendAttack(kind, S.targetId);
  };
  net.sendSample = (ing) => {
    if (!RoomNet.ROOM.code) return;
    if (RoomNet.ROOM.isHost) RoomNet.hostSendSample(ing, S.targetId); else RoomNet.guestSendSample(ing, S.targetId);
  };
  net.hostAlive = () => S.mode === 'multi' && RoomNet.hostLinked();
  net.timeUp = (score) => { if (RoomNet.ROOM.isHost) RoomNet.hostTimeUp(score); else RoomNet.guestSendFinal(score); };
  net.coopDone = () => { if (S.mode === 'multi' && RoomNet.ROOM.isHost) { RoomNet.hostSetScore(S.net || 0); RoomNet.hostJudge(); } };
  // 3인 이상 대결: 상대 점수 칸을 눌러 견제 대상을 고른다(다시 누르면 무작위)
  el.oppRow.addEventListener('click', (e) => {
    const box = e.target.closest && e.target.closest('.opp[data-oid]');
    if (!box || S.mode !== 'multi' || S.multiRule === 'coop' || S.others.length < 2) return;
    S.targetId = S.targetId === box.dataset.oid ? '' : box.dataset.oid;
    toast(S.targetId ? '🎯 ' + ((S.others.find((o) => o.id === S.targetId) || {}).n || '친구') + '님을 견제 대상으로 골랐어요' : '견제 대상: 무작위', 'info');
    updateHud(performance.now());
  });

  // v28: ❤️ 서바이벌 — 내가 탈락하면 호스트에게 알려 남은 생존자 우승 판정
  net.reportDead = () => {
    if (!RoomNet.ROOM.code) return;
    if (RoomNet.ROOM.isHost) RoomNet.hostMarkDead(); else RoomNet.guestSendDead();
  };

  // v17: 인터랙티브 튜토리얼 — 로비/도움말 📖 버튼 · 최초 접속 자동 1회 안내
  Tut.initTutorial({
    toast,
    startTutorialGame,
    startSim,
    toLobby: () => { el.pOver.hidden = true; if (el.simShop) el.simShop.hidden = true; showScreen('lobby'); },
  });

  Lobby.startLobby();
  LobbyUi.renderLobby();
  showScreen('lobby');
  // 최초 접속이면 잠시 뒤 자동으로 한 번 튜토리얼 시작(?e2e=1 · S.skipTut 이면 건너뜀)
  setTimeout(() => { try { Tut.maybeAutoStart(); } catch (e) {} }, 500);
}

// ================= 화면 전환 =================
export function showScreen(name) {
  if (name !== 'game' && closePauseRef) closePauseRef();
  S.screen = name === 'room' || name === 'game' ? name : 'lobby';
  document.body.dataset.screen = S.screen;
  if (S.screen !== 'game') document.body.dataset.rule = '';
  el.pLobby.hidden = S.screen !== 'lobby';
  el.pRoom.hidden = S.screen !== 'room';
  el.pGame.hidden = S.screen !== 'game';
  if (S.screen === 'lobby') { el.pOver.hidden = true; el.pCount.hidden = true; LobbyUi.renderLobby(); }
  if (S.screen === 'game') requestAnimationFrame(() => R.resize());
  try { Tut.onScreen(S.screen); } catch (e) {}
}

// ================= 게임 시작 =================
function startSolo() {
  LobbyUi.readName();
  engine.resetGame('solo');
  showScreen('game');
  el.pOver.hidden = true;
  prepareGameDom();
  engine.startCountdown();
}
// v17: 튜토리얼 전용 게임 시작 — 자유 연습(solo) 판을 카운트다운 없이 바로 play 상태로 (마련한 손님·돌풍·화재는 tutorial.js 가 통제)
function startTutorialGame() {
  LobbyUi.readName();
  engine.resetGame('solo');
  showScreen('game');
  el.pOver.hidden = true;
  el.pOver.classList.remove('settle', 'win', 'lose');
  if (el.simShop) el.simShop.hidden = true;
  prepareGameDom();
  engine.beginPlay();
  R.resize();
}
// 6차: 혼자 장사 시뮬 (1일차~) — 하루 90초 영업 → 일일 정산서 → 업그레이드 상점 → 다음 영업일
function startSim() {
  LobbyUi.readName();
  engine.resetGame('sim');
  showScreen('game');
  el.pOver.hidden = true; el.pOver.classList.remove('settle', 'win', 'lose');
  if (el.simShop) el.simShop.hidden = true;
  prepareGameDom();
  engine.startCountdown();
}
function startAi(diff) {
  LobbyUi.readName();
  engine.resetGame('ai', { diff });
  showScreen('game');
  el.pOver.hidden = true;
  prepareGameDom();
  engine.startCountdown();
}
function beginMultiGame() {
  S.targetId = '';
  LobbyUi.syncSroom();
  engine.resetGame('multi');
  showScreen('game');
  el.pOver.hidden = true;
  prepareGameDom();
  engine.startCountdown();
}
// v32: 메뉴 해금 판정 — 기본 3종(꿀·씨앗·치즈)은 항상, 신메뉴(고구마·초코 바나나·아이스크림)는 혼자 장사 시뮬 업그레이드로 해금
function menuUnlocked(id) {
  if (!NEW_MENUS.includes(id)) return true;
  return S.mode === 'sim' && !!(S.upg && S.upg[id]);
}
// v10: 신메뉴(고구마 호떡) 해금 시 하단 재료통에 5번째 버튼 추가 / 미해금이면 제거
// v29: 초코 바나나·아이스크림까지 6종 메뉴 — 해금된 메뉴만 버튼이 생기고, 5종= five / 6종= six 클래스
function syncMenuButtons() {
  if (!el.tubRow) return;
  const unlocked = (S.mode === 'sim' && S.upg) ? NEW_MENUS.filter((id) => !!S.upg[id]) : [];
  for (const id of NEW_MENUS) {
    const ing = ING[id];
    let btn = el.tubRow.querySelector('.tubbtn[data-tub="' + id + '"]');
    const on = unlocked.includes(id);
    if (on && !btn) {
      btn = document.createElement('button');
      btn.className = 'tubbtn menu-new' + (id === 'choco' || id === 'icecream' ? ' menu-premium' : ''); btn.type = 'button'; btn.dataset.tub = id;
      btn.setAttribute('aria-label', ing.name + ' 호떡 빚기');
      btn.innerHTML = `<span class="te">${ing.emoji}</span><span class="tt2"><b>${ing.short || ing.name}</b><small>${fmtWon(ing.price)}원</small></span>`;
      el.tubRow.appendChild(btn);
      if (el.bindTubBtn) el.bindTubBtn(btn);
    } else if (!on && btn) {
      btn.remove();
    }
  }
  const total = 4 + unlocked.length;   // 반죽 버튼 1 + 기본 3맛 + 해금된 신메뉴 (4~7)
  el.tubRow.classList.toggle('five', total === 5);
  el.tubRow.classList.toggle('six', total === 6);
  el.tubRow.classList.toggle('seven', total >= 7);
  el.tubRow.dataset.menu = String(total - 1);   // 해금된 메뉴 수 (3~6)
}
// v29: 장비 다단계(보온 쟁반 Lv.0~3) — 칸 수 8/10/11/12 에 맞춰 #trayslots 를 다시 만든다
function syncTraySlots() {
  if (!el.trayslots) return;
  const lv = (S.mode === 'sim' && S.upg) ? upgLv(S.upg, 'tray') : 0;
  const total = [10, 10, 11, 12][Math.max(0, Math.min(3, lv))];   // Lv.0/1 → 10칸(8칸 사용 + 예고 잠금 2칸) · Lv.2 → 11칸 · Lv.3 → 12칸
  if (el.trayslots.children.length === total) return;
  el.trayslots.innerHTML = '';
  for (let i = 0; i < total; i++) {
    const d = document.createElement('div'); d.className = 'trayslot' + (i >= (S.trayCap || TRAY_CAP) ? ' locked' : ''); d.dataset.slot = String(i); d.id = 'trayslot' + i;
    el.trayslots.appendChild(d);
  }
  el.trayslots.classList.toggle('cap12', total >= 12);
  el.trayslots.classList.toggle('cap11', total === 11);
  lastTrayKey = '';
}
function prepareGameDom() {
  lastCustKey = ['', '', '']; lastTrayKey = ''; lastOppKey = '';
  lastPlateTap = { t: 0, x: 0, y: 0 }; lastPlateToastAt = -99999; plateToastCount = 0;   // v18: 판마다 오터치 쿨다운 초기화
  // v32: 판마다 쟁반→손님 드래그 서빙 상태·고스트 정리
  trayDrag = null; trayDragSuppressUntil = 0;
  { const tg = document.getElementById('trayGhost'); if (tg) { tg.hidden = true; tg.textContent = ''; } }
  try { document.querySelectorAll('#custs .cust.drag-over, #custs .cust.drag-bad').forEach((c) => c.classList.remove('drag-over', 'drag-bad')); } catch (err) {}
  el.overTitle.textContent = '';
  el.comboTag.hidden = true; el.feverBanner.hidden = true; el.fireTag.hidden = true;
  el.toastBox.innerHTML = ''; el.toastBox.textContent = '';
  if (el.toastBar) { el.toastBar.dataset.kind = 'info'; el.toastBar.classList.remove('pop'); }
  el.pCount.hidden = true;
  syncMenuButtons();
  syncTraySlots();
  if (el.eventBanner) el.eventBanner.hidden = true;
  R.resize();
  updateHud(S.now || performance.now(), true);
}

function onPlayStart() {
  document.body.dataset.screen = 'game';
  el.pCount.hidden = true;
  lastOppKey = '';
  R.resize();
  R.resetWalkers();   // v36: 영업 시작 — 골목 행인을 현재 화면 폭에 맞춰 새로 배치
}

function onFever() { flashStage('fever'); }

// ================= HUD =================
export function updateHud(now, force) {
  if (S.screen !== 'game') return;
  const duel = S.mode === 'ai' || S.mode === 'multi';
  const isSim = S.mode === 'sim';
  // v28: 멀티 대결 모드(duel | race | coop | survival)
  const isMulti = S.mode === 'multi';
  const mRule = isMulti ? (MULTI_RULES[S.multiRule] ? S.multiRule : 'duel') : '';
  const mR = mRule ? MULTI_RULES[mRule] : null;
  document.body.dataset.rule = isMulti ? mRule : '';
  // v32: 연습(solo)·시뮬(sim)·멀티 협동(coop)에서는 견제 게이지/공격 버튼(#tgauge · #atkbtns)을 숨긴다 — 대결(ai · 비협동 multi)에서만 표시
  const showAtkHud = duel && !(isMulti && mRule === 'coop');
  const noAtkNow = !showAtkHud;
  if (document.body.classList.contains('noatk') !== noAtkNow) {
    document.body.classList.toggle('noatk', noAtkNow);
    requestAnimationFrame(() => { try { R.resize('atk-hud'); } catch (err) {} });
  }
  const net = S.net || 0;
  const l = S.ledger || { gross: 0, tips: 0, ingCost: 0, oilCost: 0, waste: 0 };
  const remain = isSim && S.simDay && S.simDay.endsAt ? Math.max(0, S.simDay.endsAt - now)
    : (duel && S.timeLimit ? Math.max(0, S.timeLimit - S.elapsed) : 0);
  // 매출(자유 연습·시뮬) 또는 순수익(골목 대결) / 진행 바 / 타이머
  if (duel) {
    el.myMoney.textContent = fmtWon(net) + '원';
    const tgt = S.netTarget || NET_TARGET;
    el.myBar.style.width = Math.min(100, Math.max(0, (net / tgt) * 100)) + '%';
    if (isMulti && mRule === 'race') el.targetLabel.textContent = '/ 🏁 목표 ' + fmtWon(tgt) + '원';
    else if (isMulti && mRule === 'coop') el.targetLabel.textContent = '/ 🤝 팀 목표 ' + fmtWon(tgt) + '원';
    else if (isMulti && mRule === 'survival') el.targetLabel.textContent = '/ ❤️ 생존 경쟁';
    else el.targetLabel.textContent = '/ 순수익 ' + fmtWon(tgt) + '원';
    el.targetLabel.classList.remove('goal-met'); delete el.targetLabel.dataset.goal;
    el.timer.textContent = (isMulti && mRule === 'race') ? '🏁 선착순 레이스' : '⏱ ' + Math.ceil(remain / 1000) + '초';
  } else if (isSim) {
    // v24: 일차별 목표 순수익 — HUD 표시 + 진행 바 · 달성 시 황금색
    const goal = S.simGoal || simDailyGoal(S.sim.day || 1);
    const met = net >= goal;
    el.myMoney.textContent = fmtWon(S.money) + '원';
    el.myBar.style.width = Math.min(100, Math.max(0, (net / Math.max(1, goal)) * 100)) + '%';
    el.targetLabel.textContent = '🎯 ' + (S.sim.day || 1) + '일차 목표 ' + fmtWon(goal) + '원';
    el.targetLabel.dataset.goal = String(goal);
    el.targetLabel.classList.toggle('goal-met', met);
    el.timer.textContent = '남은 ' + Math.ceil(remain / 1000) + '초';
  } else {
    el.myMoney.textContent = fmtWon(S.money) + '원';
    el.myBar.style.width = Math.min(100, (S.money / S.target) * 100) + '%';
    el.targetLabel.textContent = '/ ' + fmtWon(S.target) + '원';
    el.targetLabel.classList.remove('goal-met'); delete el.targetLabel.dataset.goal;
    el.timer.textContent = (S.elapsed / 1000).toFixed(1) + '초';
  }
  const modeName = S.mode === 'solo' ? (S.endless ? '혼자 연습 · 무한' : '자유 연습')
    : S.mode === 'sim' ? '🚚 장사 시뮬 ' + (S.sim.day || 1) + '일차'
    : S.mode === 'ai' ? 'AI 골목 대결 ' + AI[S.diff].label
    : '친구와 ' + (mR ? mR.emoji + ' ' + mR.short : '골목 대결');
  el.modeTag.textContent = modeName;
  el.myName.textContent = S.mode === 'multi' ? (S.name || '나') : '🥞 나';
  // v10: 대결 중에는 rivalChip(좌하단) · comboTag(좌상단) · pressHud(좌상단 아래) 겹침 없이 배치
  el.stage.classList.toggle('duel', duel);
  // v10: 시뮬레이터 일차별 이벤트 배너
  if (el.eventBanner) {
    const ev = isSim ? S.simEvent : null;
    if (ev) {
      const txt = ev.emoji + ' ' + (S.sim.day || 1) + '일차 이벤트 · ' + ev.name + ' — ' + ev.desc;
      el.eventBanner.hidden = false;
      if (el.eventBanner.dataset.ev !== ev.id) { el.eventBanner.dataset.ev = ev.id; el.eventBanner.textContent = txt; }
    } else if (!el.eventBanner.hidden) { el.eventBanner.hidden = true; el.eventBanner.dataset.ev = ''; }
  }

  // 6차: 순수익 줄 (총 매출 − 재료·기름 원가 − 폐기 손실 + 단골 팁)
  if (el.myNet) el.myNet.textContent = fmtWon(net) + '원';
  if (el.netLine) el.netLine.classList.toggle('neg', net < 0);
  if (el.netSub) el.netSub.textContent = '매출 ' + fmtWon(S.money) + ' · 원가 ' + fmtWon(l.ingCost + l.oilCost) + ' · 폐기 ' + fmtWon(l.waste) + ' · 팁 ' + fmtWon(l.tips) + (l.wage ? ' · 알바 ' + fmtWon(l.wage) : '');

  // 상대 줄
  const oppKey = S.mode === 'ai' ? 'ai-' + S.diff : S.mode === 'multi' ? 'mp-' + S.others.map((o) => o.id + ':' + o.n).join(',') : '';
  if (oppKey !== lastOppKey || force) {
    lastOppKey = oppKey;
    if (S.mode === 'ai') {
      const lb = AI[S.diff].label;
      el.oppRow.innerHTML = `<div class="opp" id="oppAi"><span class="on">🤖 AI 사장님(${lb})</span><span class="om">0원</span><div class="obar"><i></i></div><span class="botdots">${'<span></span>'.repeat(6)}</span></div>`;
    } else if (S.mode === 'multi') {
      el.oppRow.innerHTML = S.others.map((o) =>
        `<div class="opp" data-oid="${esc(o.id)}"><span class="on">${esc(o.n)}</span>${mRule === 'survival' ? '<span class="oh"></span>' : ''}<span class="om">0원</span><div class="obar"><i></i></div></div>`).join('');
    } else {
      el.oppRow.innerHTML = '';
    }
  }
  let rivalBest = 0;
  if (S.mode === 'ai' && S.opp) {
    const onet = S.opp.net ? S.opp.net() : S.opp.money;
    rivalBest = onet;
    const box = el.oppRow.querySelector('#oppAi');
    if (box) {
      box.querySelector('.om').textContent = fmtWon(onet) + '원';
      box.querySelector('.obar i').style.width = Math.min(100, Math.max(0, onet / (S.netTarget || NET_TARGET) * 100)) + '%';
      const dots = box.querySelectorAll('.botdots span');
      dots.forEach((d, i) => {
        const h = S.opp.items ? S.opp.items[i] : null;
        let cls = '';
        if (!h) cls = '';
        else if (h.stage === 'front') cls = h.cook >= 66 ? 'front gold' : 'front';
        else if (h.stage === 'back') cls = h.cook >= 66 ? 'back gold' : 'back';
        else if (h.stage === 'press') cls = 'front gold';
        else if (h.stage === 'held') cls = 'front gold';
        else if (h.frozenUntil > now) cls = '';
        d.className = cls;
        d.style.height = !h ? '3px' : (4 + Math.round(clamp(h.cook, 0, 100) / 100 * 8)) + 'px';
      });
    }
  } else if (S.mode === 'multi') {
    el.oppRow.querySelectorAll('.opp').forEach((box) => {
      const o = S.others.find((x) => x.id === box.dataset.oid) || { m: 0, n: '친구' };
      rivalBest = Math.max(rivalBest, o.m || 0);
      box.querySelector('.om').textContent = fmtWon(o.m || 0) + '원';
      box.querySelector('.obar i').style.width = Math.min(100, Math.max(0, (o.m || 0) / (S.netTarget || NET_TARGET) * 100)) + '%';
      box.classList.toggle('target', box.dataset.oid === S.targetId);
      // v28: ❤️ 서바이벌 — 상대 남은 하트 표시(탈락 시 💀)
      if (mRule === 'survival') {
        const oh = box.querySelector('.oh');
        if (oh) oh.textContent = o.alive === false ? '💀' : '❤️'.repeat(Math.max(0, o.h || 0)) + '🖤'.repeat(Math.max(0, SURVIVAL_HEARTS - (o.h || 0)));
        box.classList.toggle('dead', o.alive === false);
      }
    });
  }
  // 6차: 맞은편 경쟁 트럭 순수익 칩 (골목 창밖 뷰 위)
  if (el.rivalChip) el.rivalChip.hidden = !duel;
  if (el.rivalNet && duel) el.rivalNet.textContent = fmtWon(rivalBest) + '원';

  // v28: 🤝 협동전 팀 합산 게이지 · ❤️ 서바이벌 하트 HUD
  const isCoop = isMulti && mRule === 'coop';
  const isSurv = isMulti && mRule === 'survival';
  if (el.teamLine) {
    el.teamLine.hidden = !isCoop;
    if (isCoop) {
      let team = net; for (const o of S.others || []) team += (o.m || 0);
      S.teamNet = team;
      const tg = S.coopTarget || S.netTarget || 0;
      el.teamNet.textContent = fmtWon(team) + '원';
      el.teamTarget.textContent = '/ 🤝 팀 목표 ' + fmtWon(tg) + '원';
      el.teamBar.style.width = Math.min(100, Math.max(0, tg ? (team / tg) * 100 : 0)) + '%';
      el.teamLine.classList.toggle('met', tg > 0 && team >= tg);
    }
  }
  if (el.heartLine) {
    el.heartLine.hidden = !isSurv;
    if (isSurv) {
      const h = Math.max(0, S.hearts || 0), hm = S.heartsMax || SURVIVAL_HEARTS;
      const txt = '❤️'.repeat(h) + '🖤'.repeat(Math.max(0, hm - h));
      if (el.heartNote) el.heartNote.textContent = h > 0 ? ('목숨 ' + h + '/' + hm + ' · 손님 이탈·호떡 폐기 시 −1') : '💀 탈락';
      if (el.heartTag.textContent !== txt) {
        el.heartTag.textContent = txt;
        el.heartLine.classList.remove('hit'); void el.heartLine.offsetWidth; el.heartLine.classList.add('hit');
      }
    }
  }

  // 손님
  for (let i = 0; i < CUST_SLOTS; i++) {
    const btn = document.getElementById('cust' + i);
    const c = S.customers[i];
    if (!c) {
      if (performance.now() < custReactUntil[i]) continue;   // 서빙 직후 리액션 말풍선이 떠 있는 동안 카드를 비우지 않는다
      const k = 'empty';
      if (lastCustKey[i] !== k) {
        lastCustKey[i] = k;
        btn.className = 'cust empty'; btn.dataset.type = ''; btn.dataset.ing = ''; btn.dataset.pref = '';
        btn.innerHTML = `<span class="c-emoji">…</span><span class="c-label">다음 손님</span>`;
      }
      continue;
    }
    const cu = CUST[c.type], ing = ING[c.ing];
    const spx = c.extra && SPECIAL[c.extra] ? SPECIAL[c.extra] : null;
    const k = `${c.id}|${c.type}|${c.ing}|${c.need}|${c.pref || ''}|${c.extra || ''}|${c.who || ''}`;
    if (lastCustKey[i] !== k) {
      lastCustKey[i] = k;
      btn.className = 'cust ' + c.type + (c.pref === 'crispy' ? ' pref-crispy' : '') + (spx ? ' has-extra' : '') + (c.who ? ' named' + (c.who === 'dalia' ? ' dalia' : '') : '');
      btn.dataset.who = c.who || '';
      btn.dataset.type = c.type; btn.dataset.ing = c.ing; btn.dataset.pref = c.pref || ''; btn.dataset.extra = c.extra || '';
      const tag = c.who === 'dalia' ? '🐻 큰 팁' : c.order ? '📝 특별 주문' : c.who ? '❤️ 단골' : c.type === 'busy' ? '팁 2배' : c.type === 'gourmet' ? '완벽 +50%' : c.type === 'group' ? '단체' : c.type === 'bomb' ? '폭탄!' : c.type === 'vip' ? '👑 VIP · 팁 2배' : '';
      // 5차(리얼리티): '🔥 바삭하게' 단골 취향 주문 배지 + v24: 특제 토핑 요청 배지 (v27: 카드 안 개별 인사 버튼 제거)
      const prefBadge = c.pref === 'crispy' ? `<span class="c-pref">🔥 바삭하게</span>` : '';
      const extraBadge = spx ? `<span class="c-extra">${esc(spx.badge)}</span>` : '';
      const luredBadge = c.lured ? `<span class="c-pref c-lured" style="background:rgba(90,40,130,0.85);border-color:#c59bff">🥨 시식</span>` : '';
      // c-main(누가·무엇) / c-sub(요청·태그·안내): 세로에서는 display:contents, 가로에서는 두 줄로 나눠 겹치지 않게 한다
      btn.innerHTML = extraBadge +
        `<span class="c-main"><span class="c-emoji">${custEmoji(c)}</span><span class="c-label">${custLabel(c)}</span>` +
        `<span class="c-order">${ing.emoji}<span style="font-size:11px">×</span><span class="need">${c.need}</span></span></span>` +
        `<span class="c-sub">` + (tag ? `<span class="c-tag">${tag}</span>` : '') + prefBadge + luredBadge +
        `<span class="c-trayhint"></span></span><span class="c-pbar"><i></i></span>`;
    }
    const ratio = clamp((c.until - now) / c.patience, 0, 1);
    const bar = btn.querySelector('.c-pbar i'); if (bar) bar.style.width = (ratio * 100) + '%';
    btn.classList.toggle('danger', ratio < 0.25);
    btn.classList.toggle('warn', ratio >= 0.25 && ratio < 0.5);
    btn.classList.toggle('impatient', ratio <= 0.30);
    // v27/v31/v32: 서빙 안내 힌트 — 특제 요청 손님은 해당 토핑이 완성된 호떡/도구 사용을 바로 안내한다 (미리 켜기 armed 없음)
    const has = S.tray.some((t) => t.ing === c.ing && !t.cinnaPending);
    const hasCinna = S.tray.some((t) => t.ing === c.ing && t.cinna);
    const hasHoney = S.tray.some((t) => t.ing === c.ing && t.honeyPlus);
    const hint = btn.querySelector('.c-trayhint');
    if (hint) {
      let ht = '', hcls = 'c-trayhint';
      if (c.extra === 'cinnamon' && hasCinna) { ht = '👆 ✨ 시나몬 호떡 서빙!'; hcls += ' sp-now'; }
      else if (c.extra === 'cinnamon' && has) { ht = '🧂 시나몬 병을 톡!'; hcls += ' sp-now'; }
      else if (c.extra === 'cinnamon') { ht = '🧂 시나몬 뿌려 주세요!'; hcls += ' sp-tip'; }
      else if (c.extra === 'extraHoney' && hasHoney) { ht = '👆 🍯 꿀+ 호떡 서빙!'; hcls += ' sp-now'; }
      else if (c.extra === 'extraHoney' && has) { ht = '🍯 꿀+ 버튼을 톡!'; hcls += ' sp-now'; }
      else if (c.extra === 'extraHoney') { ht = '🍯 도마에서 꿀+ 넣기!'; hcls += ' sp-tip'; }
      else if (has) { ht = '👆 탭! 서빙'; }
      if (hint.dataset.t !== ht) { hint.dataset.t = ht; hint.textContent = ht; }
      if (hint.className !== hcls) hint.className = hcls;
      hint.classList.toggle('show', !!ht);
      hint.hidden = !ht;
    }
    btn.classList.toggle('greeted', !!c.greeted);
    btn.classList.toggle('greet', !!(c.greetAt && now - c.greetAt < 1900));
    if (c.shakeT && now - c.shakeT < 240) btn.classList.add('shake'); else btn.classList.remove('shake');
  }

  // 보온 쟁반 (기본 8칸 + 업그레이드 다단계 10/11/12칸)
  // v32: 미리 켜기(armed) 폐지 — ✨ 시나몬(cinna)·🍯 꿀+(honeyPlus) 모두 완성된 호떡에만 배지가 붙는다
  const trayKey = (S.trayCap || TRAY_CAP) + '|' + S.tray.map((c) => c.ing + (c.perfect ? '*' : '') + (c.crispy ? '!' : '') + (c.cold ? 'c' : '') + (c.cinna ? 'C' : '') + (c.cinnaPending ? 'P' : '') + (c.honeyPlus ? 'H' : '') + ':' + c.fid).join(',');
  const trayN = el.trayslots ? el.trayslots.children.length : TRAY_CAP_UPG;
  if (trayKey !== lastTrayKey || force) {
    lastTrayKey = trayKey;
    for (let i = 0; i < trayN; i++) {
      const slot = document.getElementById('trayslot' + i);
      if (!slot) continue;
      if (i >= (S.trayCap || TRAY_CAP)) { slot.className = 'trayslot locked'; slot.innerHTML = ''; slot.dataset.crispy = ''; delete slot.dataset.cinna; delete slot.dataset.honeyPlus; slot.removeAttribute('title'); continue; }
      const c = S.tray[i];
      if (!c) { slot.className = 'trayslot'; slot.innerHTML = ''; slot.dataset.crispy = ''; delete slot.dataset.cinna; delete slot.dataset.honeyPlus; slot.removeAttribute('title'); continue; }
      slot.className = 'trayslot filled' + (c.perfect ? ' perfect golden' : '') + (c.crispy ? ' crispy' : '') + (c.cold ? ' cold' : '') + (now - c.fresh < 260 ? ' fresh' : '') + (c.cinna ? ' cinna' : '') + (c.cinnaPending ? ' cinna-pending' : '') + (c.honeyPlus ? ' honeyplus' : '');
      // 5차(리얼리티): crispy 호떡은 쟁반 아이콘에도 작은 🔥 마크 / v18: 올 퍼펙트 호떡은 👑 황금 마크 + 황금빛 펄스
      // v31: ✨ 시나몬 토핑 완료 배지(✨) / v32: 🍯 꿀+ 토핑 완료 배지(🍯)
      slot.innerHTML = ING[c.ing].emoji + (c.perfect ? '<span class="pstar">✦</span><span class="goldmark">👑</span>' : '') + (c.crispy ? '<span class="crispmark">🔥</span>' : '') + (c.cold ? '<span class="crispmark" style="left:1px;right:auto;filter:none">🥶</span>' : '')
        + (c.cinna ? '<span class="cinnamark">✨</span>' : (c.cinnaPending ? '<span class="cinnamark">🧂</span>' : ''))
        + (c.honeyPlus ? '<span class="honeymark">🍯</span>' : '');
      slot.dataset.ing = c.ing; slot.dataset.crispy = c.crispy ? '1' : '';
      if (c.cinna) { slot.dataset.cinna = 'cinnamon'; slot.title = '✨ 시나몬 토핑 완료'; slot.setAttribute('aria-label', '✨ 시나몬 토핑 완료'); }
      else if (c.cinnaPending) { slot.dataset.cinna = 'pending'; slot.title = '🧂 시나몬 톡톡 중'; slot.setAttribute('aria-label', '🧂 시나몬 톡톡 중'); }
      else { delete slot.dataset.cinna; if (!c.honeyPlus) { slot.removeAttribute('title'); slot.removeAttribute('aria-label'); } }
      if (c.honeyPlus) { slot.dataset.honeyPlus = 'extraHoney'; slot.title = (c.cinna ? '✨ 시나몬 + ' : '') + '🍯 꿀+ 토핑 완료'; slot.setAttribute('aria-label', slot.title); }
      else delete slot.dataset.honeyPlus;
      delete slot.dataset.armed;
    }
  }
  // v24: 보온 쟁반 칸 ↔ 손님 원터치 매칭 — 주문이 맞는 칸에 초록/황금 하이라이트
  // v31/v32: ✨ 시나몬(cinna) · 🍯 꿀+(honeyPlus) 완료 호떡이 요청 손님과 매칭되면 황금 하이라이트
  for (let i = 0; i < trayN; i++) {
    const slot = document.getElementById('trayslot' + i);
    if (!slot) continue;
    const c = S.tray[i];
    let mci = -1, mGold = false;
    if (c && (S.phase === 'play' || S.phase === 'count')) {
      let bestRemain = Infinity;
      for (let k = 0; k < S.customers.length; k++) {
        const cu = S.customers[k];
        if (!cu || cu.ing !== c.ing) continue;
        const remain = cu.until - now - (cu.pref === 'crispy' ? 4000 : 0);
        if (remain < bestRemain) { bestRemain = remain; mci = k; }
        if (cu.extra === 'cinnamon' && !!c.cinna) mGold = true;
        if (cu.extra === 'extraHoney' && !!c.honeyPlus) mGold = true;
      }
      if (mci >= 0) {
        const cu = S.customers[mci];
        mGold = !!c.perfect || cu.type === 'vip' || (cu.pref === 'crispy' && !!c.crispy) || (cu.extra === 'cinnamon' && !!c.cinna) || (cu.extra === 'extraHoney' && !!c.honeyPlus) || ((cu.until - now) / Math.max(1, cu.patience)) <= 0.35;
      }
    }
    slot.classList.toggle('match', mci >= 0);
    slot.classList.toggle('match-gold', mci >= 0 && mGold);
    slot.classList.remove('armed');
    slot.classList.remove('armed-match');
    slot.classList.toggle('cinna', !!c && !!c.cinna);
    slot.classList.toggle('cinna-pending', !!c && !!c.cinnaPending);
    slot.classList.toggle('honeyplus', !!c && !!c.honeyPlus);
    if (mci >= 0) slot.dataset.match = String(mci); else delete slot.dataset.match;
  }
  el.trayCount.textContent = S.tray.length + '/' + (S.trayCap || TRAY_CAP);
  el.trayHead.classList.toggle('full', S.tray.length >= (S.trayCap || TRAY_CAP));

  // 견제 게이지/공격 버튼 (v28: 🤝 협동전 숨김 · 개인 쿨타임 15초 · 피격 보호 10초)
  const ten = clamp(S.tension, 0, TENSION_MAX);
  el.tensionFill.style.width = ten + '%';
  const noAtk = isMulti && mRule === 'coop';
  const cdLeft = Math.max(0, (S.attackCooldownUntil || 0) - now);
  const shieldLeft = Math.max(0, (S.attackShieldUntil || 0) - now);
  const canAtk = duel && !noAtk && ten >= TENSION_MAX && S.phase === 'play' && cdLeft <= 0;
  el.tgauge.classList.toggle('full', ten >= TENSION_MAX && cdLeft <= 0);
  if (!duel) el.tensionLabel.textContent = '견제 없음(연습)';
  else if (noAtk) el.tensionLabel.textContent = '🤝 협동전 — 견제 없음';
  else if (shieldLeft > 0) el.tensionLabel.textContent = '🛡️ 피격 보호 ' + Math.ceil(shieldLeft / 1000) + '초';
  else if (cdLeft > 0) el.tensionLabel.textContent = '⏳ 공격 쿨타임 ' + Math.ceil(cdLeft / 1000) + '초';
  else el.tensionLabel.textContent = ten >= TENSION_MAX ? '견제 준비 완료!' : '견제 게이지 ' + Math.floor(ten) + '%';
  el.atkbtns.querySelectorAll('.atkbtn').forEach((b) => {
    b.disabled = !canAtk;
    b.classList.toggle('cooling', cdLeft > 0);
    const cd = b.querySelector('.acd'); if (cd) cd.textContent = cdLeft > 0 ? Math.ceil(cdLeft / 1000) + 's' : '';
  });
  if (el.shieldTag) {
    el.shieldTag.hidden = !(duel && S.phase === 'play' && shieldLeft > 0);
    if (shieldLeft > 0) el.shieldTag.textContent = '🛡️ 피격 보호 ' + Math.ceil(shieldLeft / 1000) + '초';
  }
  // 6차: 🥨 시식 버튼
  const sb = document.getElementById('btnSample');
  if (sb) {
    const sf = document.getElementById('sampleFill');
    const smp = clamp(S.sample || 0, 0, SAMPLE_MAX);
    if (sf) sf.style.width = (smp / SAMPLE_MAX * 100) + '%';
    const ready = duel && !noAtk && S.phase === 'play' && smp >= SAMPLE_MAX;
    sb.classList.toggle('ready', ready);
    sb.disabled = !ready;
  }

  // v7: 하단 재료통 HUD 선택 표시
  if (el.tubRow) {
    el.tubRow.querySelectorAll('.tubbtn').forEach((b) => {
      const id = b.dataset.tub;
      b.classList.toggle('sel', id !== 'dough' && S.fill === id);
      if (id === 'honey') {
        // 도마에 속 넣은 반죽이 있으면 꿀 버튼이 '꿀 더'로 바뀐다
        const more = engine.boardHoneyReady() && !S.bench.shape.honey;
        b.classList.toggle('want', more && S.customers.some((c) => c && c.extra === 'extraHoney'));   // 꿀+ 손님이 있을 때만 반짝
        if (b.classList.contains('more') !== more) {
          b.classList.toggle('more', more);
          b.querySelector('b').textContent = more ? '꿀 더!' : (ING.honey.short || '꿀');
          b.querySelector('small').textContent = more ? '도마에 넣기' : fmtWon(ING.honey.price) + '원';
          b.setAttribute('aria-label', more ? '도마 반죽에 꿀 더 넣기' : '꿀 호떡 빚기');
        }
      }
    });
  }
  // 6차: 소화기 · 불길 · 찬바람 (v11: 길고양이·비둘기 HUD 제거)
  if (el.extBtn) el.extBtn.classList.toggle('hot', !!(S.fire && S.fire.active));
  if (el.gust) {
    const gOn = !!(S.gust && !S.gust.closed) && S.phase === 'play';
    el.gust.hidden = !gOn;
    el.stage.classList.toggle('gusting', gOn);
  }
  if (S.fire && S.fire.active) { el.stage.classList.add('burning'); } else if (el.stage.classList.contains('burning')) el.stage.classList.remove('burning');

  // 콤보/피버/강불
  if (S.combo >= 2) { el.comboTag.hidden = false; el.comboTag.textContent = (S.combo >= 5 ? '🔥 ' : '✨ ') + S.combo + '콤보'; el.comboTag.classList.toggle('hot', S.combo >= 5); }
  else el.comboTag.hidden = true;
  if (now < S.feverUntil) {
    el.feverBanner.hidden = false;
    el.feverBanner.textContent = `🔥 골든 피버! 타지 않음 · 매출 2배 · ${((S.feverUntil - now) / 1000).toFixed(1)}초`;
  } else el.feverBanner.hidden = true;
  if (now < S.effects.fireUntil) {
    el.fireTag.hidden = false; el.fireTag.textContent = `🔥 강불 테러! ${((S.effects.fireUntil - now) / 1000).toFixed(1)}초`;
  } else el.fireTag.hidden = true;

  // v26: 상단 보조 압력 미니 게이지(#pressHud) 제거 — 압력 게이지 바(#pressBar) 하나로 통일(중복·충돌 제거)
  // v24: 원터치 기름 보충 버튼(35% 미만) · 특제 토핑 버튼 줄 — 3D 스테이지 빈 자리(HUD 슬롯)에 배치
  if (el.oilQuick) {
    const g = R.G.oilGauge;
    const showOil = (S.phase === 'play' || S.phase === 'count') && !!(g && g.refill && g.refillBadge);
    el.oilQuick.hidden = !showOil;
    el.oilQuick.classList.toggle('show', showOil);
    if (showOil) {
      setStagePx(el.oilQuick, g.refillBadge);
      el.oilQuick.dataset.mode = g.mode || '';
      el.oilQuick.dataset.pct = String(g.pct == null ? '' : g.pct);
      el.oilQuick.style.fontSize = (g.refillBadge.w >= 80 ? 13 : 12) + 'px';
    }
  }
  // v27/v32: 특제 토핑 버튼(#topRow)은 스테이지 밖 내 쪽 조리 바(#cookBar)에 고정 — ✨ 시나몬 버튼은 제거(상시 3D 병), 🍯 꿀+ 도 미리 켜기 없음
  if (el.topRow) {
    const showTop = (S.phase === 'play' || S.phase === 'count');
    el.topRow.hidden = !showTop;
    el.topRow.querySelectorAll('.topbtn').forEach((b) => {
      b.classList.remove('on');
      b.removeAttribute('aria-pressed');
    });
  }
  // v27: 일괄 '👋 인사' 버튼 — 미인사 손님이 있을 때만 활성(카운트 강조), 없으면 비활성
  if (el.btnGreet) {
    const inPlay = S.phase === 'play' || S.phase === 'count';
    let ungreeted = 0;
    if (S.phase === 'play' && S.customers) for (let i = 0; i < S.customers.length; i++) { const c = S.customers[i]; if (c && !c.greeted) ungreeted++; }
    el.btnGreet.hidden = !inPlay;
    el.btnGreet.disabled = !(S.phase === 'play' && ungreeted > 0);
    el.btnGreet.classList.toggle('ready', S.phase === 'play' && ungreeted > 0);
    el.btnGreet.dataset.count = String(ungreeted);
    el.btnGreet.classList.remove('fired');
    if (el.greetCount) {
      if (el.greetCount.textContent !== String(ungreeted)) el.greetCount.textContent = String(ungreeted);
      el.greetCount.hidden = ungreeted === 0;
    }
    const lbl = ungreeted > 0 ? `손님 ${ungreeted}명에게 한 번에 인사하기` : '인사할 손님이 없어요';
    if (el.btnGreet.getAttribute('aria-label') !== lbl) el.btnGreet.setAttribute('aria-label', lbl);
  }
  // v25: 도마 2단계(속 넣음)에서만 보이는 '✨ 속 듬뿍' 버튼 — 도마 옆 빈 자리(G.hudSlots.extraFill)
  if (el.extraFill) {
    const sh = S.bench && S.bench.shape;
    const slot = R.G.hudSlots && R.G.hudSlots.extraFill;
    const showEx = S.phase === 'play' && !!sh && sh.step === 2 && !sh.extra && !!slot;
    el.extraFill.hidden = !showEx;
    el.extraFill.classList.toggle('show', showEx);
    if (showEx) {
      setStagePx(el.extraFill, slot);
      el.extraFill.style.fontSize = (slot.w >= 100 ? 12.5 : 11) + 'px';
      el.extraFill.dataset.step = String(sh.step);
      el.extraFill.dataset.ing = sh.ing || '';
      el.extraFill.dataset.bonus = String(R.G.boardShape ? R.G.boardShape.extraPrice || 400 : 400);
    }
  }
  // v18: 도움말이 열려 있으면 장사 미션·칭호 진행도를 0.5초마다 갱신
  if (el.pHelp && el.pHelp.hidden === false && now - helpMissionAt > 500) { helpMissionAt = now; try { renderHelpMissions(); } catch (e) {} }
}

// v24: 캔버스 px 사각형 → #stage 내부 절대좌표(px)로 배치
function setStagePx(node, r) {
  if (!node || !r || !el.stage || !R.canvasToClient) return;
  const st = el.stage.getBoundingClientRect();
  const c = R.canvasToClient(r.x, r.y);
  const c2 = R.canvasToClient(r.x + r.w, r.y + r.h);
  node.style.left = Math.round(c.x - st.left - el.stage.clientLeft) + 'px';
  node.style.top = Math.round(c.y - st.top - el.stage.clientTop) + 'px';
  node.style.width = Math.round(c2.x - c.x) + 'px';
  node.style.height = Math.round(c2.y - c.y) + 'px';
}

// v18: 장사 미션 · 달성 칭호 목록(도움말 안 + 게임 중 실시간 확인용)
function renderHelpMissions() {
  const box = document.getElementById('helpMissions');
  if (!box) return;
  const ms = engine.missionState();
  const titles = ms.titles.map((id) => { const f = ms.list.find((x) => x.id === id); return f ? esc(f.title) : ''; }).filter(Boolean);
  const list = ms.list.map((m) => `<li class="${m.done ? 'done' : (m.failed ? 'failed' : '')}">${m.done ? '✅' : (m.failed ? '💥' : '⬜')} <b>${esc(m.emoji)} ${esc(m.name)}</b> — ${esc(m.desc)}${m.failed ? ' · 폐기 발생!' : ''} <span class="hmp">${m.progress}/${m.goal}</span>${m.hadTitle ? ` <span class="hmt">🏅 ${esc(m.title)}</span>` : ''}</li>`).join('');
  box.innerHTML = `<div class="hmhead">🏅 장사 미션 <b>${ms.doneCount}/${ms.total}</b>${ms.doneCount === ms.total ? ' · 🏆 올 클리어!' : ''} <span class="hmttl">${titles.length ? '내 칭호: ' + titles.map(esc).join(' · ') : '아직 칭호 없음'}</span></div><ul class="hmlist">${list}</ul>`;
}

// ---------- FX / 토스트 ----------
// 3차: 토스트는 철판을 절대 가리지 않는 "손님 카드 ↔ 철판 사이 1줄 상태바"(#toastBar)에 띄운다
export function toast(text, kind) {
  const k = kind || 'info';
  if (el.toastBox) el.toastBox.textContent = text;
  if (el.toastBar) {
    el.toastBar.dataset.kind = k;
    el.toastBar.classList.remove('pop');
    void el.toastBar.offsetWidth;
    el.toastBar.classList.add('pop');
  }
}

// v10: 하단 🧺 보온 쟁반 칸 반짝 — 3D 쟁반 탭과 하단 쟁반을 직관적으로 연결
function flashTray(kind) {
  if (!el.trayslots) return;
  el.trayslots.classList.remove('flash', 'flash-serve', 'flash-miss');
  void el.trayslots.offsetWidth;
  el.trayslots.classList.add('flash', kind === 'serve' ? 'flash-serve' : 'flash-miss');
  clearTimeout(trayFlashT);
  trayFlashT = setTimeout(() => { try { el.trayslots.classList.remove('flash', 'flash-serve', 'flash-miss'); } catch (e) {} }, 900);
}

function flashStage(cls) {
  el.stage.classList.remove('flash-fire', 'flash-smoke', 'flash-freeze', 'flash-rush');
  void el.stage.offsetWidth;
  el.stage.classList.add('flash-' + cls);
  clearTimeout(atkFlashT[cls]);
  atkFlashT[cls] = setTimeout(() => el.stage.classList.remove('flash-' + cls), 520);
}
function flashAtk(kind) { flashStage(kind); }

function fxAttackOut(kind) {
  const a = ATTACKS[kind]; if (!a || !R.G.W) return;
  const from = R.canvasToClient(R.G.W / 2, R.G.H * 0.78);
  FX.spawnFly(a.emoji, from.x, from.y, window.innerWidth - 30, 44);
}

function onServe(ci, cup, amount, perfect, info) {
  const btn = document.getElementById('cust' + ci);
  if (btn) {
    btn.classList.remove('shake'); void btn.offsetWidth; btn.classList.add('shake', 'served');
    setTimeout(() => { try { btn.classList.remove('served'); } catch (e) {} }, 420);
    // 5차(리얼리티): 손님 리액션 말풍선 — '호호~ 뜨끈!' / '꿀맛!' / 취향 맞춤이면 '바삭해서 최고!'
    const react = (info && info.reactText) || '호호~ 뜨끈!';
    btn.dataset.react = react;
    btn.classList.remove('react', 'react-pref', 'react-regular', 'react-special'); void btn.offsetWidth;
    btn.classList.add('react');
    if (info && info.prefMatch) btn.classList.add('react-pref');
    if (info && (info.specialMatch || info.vip)) btn.classList.add('react-special');
    // v10: 단골 보너스 피드백 — 연속 완벽 서빙 3회+ 또는 취향 맞춤이면 카드에 ⭐ 표시
    if (info && info.regularKind) btn.classList.add('react-regular');
    clearTimeout(custReactT[ci]);
    custReactUntil[ci] = performance.now() + 1950;
    custReactT[ci] = setTimeout(() => { try { btn.classList.remove('react', 'react-pref', 'react-regular', 'react-special'); btn.dataset.react = ''; } catch (e) {} }, 1950);
  }
  // 매출 카운터 펄스(돈이 꽂히는 순간)
  if (el.myMoney) { el.myMoney.classList.remove('pop'); void el.myMoney.offsetWidth; el.myMoney.classList.add('pop'); }
  clearTimeout(myMoneyPopT); myMoneyPopT = setTimeout(() => { if (el.myMoney) el.myMoney.classList.remove('pop'); }, 560);
  // 2차: 손이 종이컵/봉투에 담아 건네고 동전·지폐가 매출로 날아드는 연출
  const from = btn
    ? (() => { const r = btn.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.42 }; })()
    : { x: window.innerWidth / 2, y: 200 };
  const to = el.myMoney
    ? (() => { const r = el.myMoney.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()
    : { x: window.innerWidth / 2, y: 60 };
  OverFX.spawnServe({ ci, ing: (info && info.ing) || cup.ing, amount, perfect, thick: !!(info && info.thick), crispy: !!(info && info.crispy), prefMatch: !!(info && info.prefMatch), react: (info && info.reactText) || '호호~ 뜨끈!', from, to, cupExtra: !!(info && info.cupExtra), shaped: !!(info && cup.shaped),
    topping: (info && info.topping) || null, specialMatch: !!(info && info.specialMatch) });
  // v27: 서빙 순간 특제 토핑이 실제로 뿌려지는 파티클 — 시나몬 가루 톡톡 · 꿀 방울 줄줄
  if (info && info.topping) {
    const tsp = SPECIAL[info.topping];
    FX.spawnTopping(info.topping, from.x, from.y - 8);
    if (tsp && !info.specialMatch) FX.spawnText(from.x, Math.max(70, from.y - 30), tsp.emoji + ' ' + tsp.short + ' 뿌려서 서빙!', '#ffd98e', 13);
  }
  // v11: 알바가 포장·서빙하면 알바 머리 위로 짧은 대사 말풍선 ("포장 완료요!" 등)
  if (info && info.staff && R.staffClientXY) {
    const sp = R.staffClientXY();
    if (sp) FX.spawnText(sp.x, sp.y - 18, '🧑‍🍳 "' + (info.staffQuote || '포장 완료요!') + '"', '#ffe6ac', 13);
  }
  // v10: 단골 보너스 피드백 강화 — 칭찬 문구·반짝 스파크·골드 토스트
  if (info && info.regularKind) {
    const msg = info.regularKind === 'pref'
      ? '⭐ 단골 보너스! 🔥 바삭 취향 맞춤 +' + fmtWon(info.prefTip || 300) + '원 · 서빙 +' + fmtWon(amount) + '원'
      : '⭐ 단골 보너스! 완벽 ' + (info.regularStreak || 3) + '연속 서빙! · +' + fmtWon(amount) + '원';
    // v11: 알바가 서빙한 경우에는 알바 대사를 앞에 붙인다
    const msg2 = (info.staff ? '🧑‍🍳 알바: "' + (info.staffQuote || '포장 완료요!') + '" ' : '') + msg;
    FX.spawnText(from.x, Math.max(70, from.y - 30), msg2.replace(/^⭐ /, '⭐ '), '#ffe066', 15);
    FX.spawnSparks(from.x, from.y, 12, '#ffe066');
    toast(msg2, 'gold');
  }
  // v24: 특제 토핑 매칭 · VIP 단골 보너스 피드백
  if (info && info.specialMatch) {
    const sp = SPECIAL[info.extra] || SPECIAL[info.topping];
    FX.spawnText(from.x, Math.max(70, from.y - 30), (sp ? sp.emoji : '✨') + ' 특제 토핑 성공! +' + fmtWon(info.specialTip || 500) + '원', '#ffe066', 15);
    FX.spawnSparks(from.x, from.y, 10, '#ffd45e');
  }
  if (info && info.vip) {
    FX.spawnText(from.x, Math.max(70, from.y - (info.specialMatch ? 48 : 30)), '👑 VIP 단골! 팁 +' + fmtWon(info.vipTip || 0) + '원 · 평판 +' + (info.vipRep || 0), '#ffe066', 15);
    FX.spawnSparks(from.x, from.y, 10, '#ffe066');
  }
}
function onTrayAdd(cup) {
  lastTrayKey = '';
  const p = R.plateCenter() || { x: window.innerWidth / 2, y: 200 };
  FX.spawnText(p.x, p.y - 16, '쟁반 +1', '#9fe7ff', 13);
}
// v31: 🧂 시나몬 상시 병 도구 — 2D 가루 파티클 피드백 (병 입구 → 목표 호떡)
function onCinnaSprinkle(cIn) {
  lastTrayKey = '';
  const sc = R.cinnaScreen ? R.cinnaScreen() : null;
  if (!sc) return;
  if (sc.target) FX.spawnText(sc.target.x, Math.max(40, sc.target.y - 30), cIn.targetKind === 'item' ? '🧂 철판 호떡에 시나몬 솔솔~' : '🧂 시나몬 솔솔~', '#ffe0a8', 13);
}
function onCinnaDone(cIn) {
  lastTrayKey = '';
  const sc = R.cinnaScreen ? R.cinnaScreen() : null;
  if (!sc) return;
  // 화면 위 병 입구 → 목표 호떡 사이로 갈색 시나몬 가루가 쏟아진다
  if (sc.spout && sc.cupTop) FX.spawnCinnaShower(sc.spout.x, sc.spout.y, sc.cupTop.x, sc.cupTop.y, 26);
  if (sc.cupTop) {
    FX.spawnSparks(sc.cupTop.x, sc.cupTop.y, 12, '#ffcf7a');
    FX.spawnText(sc.cupTop.x, Math.max(40, sc.cupTop.y - 30), '✨ 시나몬 토핑 완료!', '#ffe066', 15);
  }
}
function onCinnaForce(cIn) { lastTrayKey = ''; }
// v32: 🍯 꿀+ 즉시 토핑 — 목표 호떡 위로 꿀 방울 파티클 + 완료 텍스트 (화면 모션은 render.js drawHoneyFx)
function onHoneySprinkle(hIn) {
  lastTrayKey = '';
  const sc = R.honeyFxScreen ? R.honeyFxScreen() : null;
  if (sc && sc.client) FX.spawnText(sc.client.x, Math.max(40, sc.client.y - 26), hIn.targetKind === 'item' ? '🍯 철판 호떡에 꿀 듬뿍~' : '🍯 꿀+ 듬뿍~', '#ffe27a', 13);
}
function onHoneyDone(hIn) {
  lastTrayKey = '';
  const sc = R.honeyFxScreen ? R.honeyFxScreen() : null;
  if (!sc || !sc.client) return;
  FX.spawnHoney(sc.client.x, sc.client.y - 6, 18);
  FX.spawnSparks(sc.client.x, sc.client.y, 10, '#ffe066');
  FX.spawnText(sc.client.x, Math.max(40, sc.client.y - 30), '🍯 꿀+ 토핑 완료!', '#ffe066', 15);
}
function onHoneyForce(hIn) { lastTrayKey = ''; }
// v27: 손님 인사 피드백 — 손님마다 카드 위로 '👋 +8초' 말풍선이 톡 뜬다(카드의 .greet 애니메이션과 같은 박자)
function onGreet(ci) {
  const btn = document.getElementById('cust' + ci);
  if (!btn) return;
  const r = btn.getBoundingClientRect();
  FX.spawnText(r.left + r.width / 2, Math.max(40, r.top + 8), '👋 +8초', '#d9e8ff', 12);
}
// v27: 일괄 인사 — 내 쪽 👋 인사 버튼 위로 몇 명에게 인사했는지 한 줄 피드백
function onGreetAll(n) {
  if (el.btnGreet) {
    el.btnGreet.classList.remove('fired'); void el.btnGreet.offsetWidth; el.btnGreet.classList.add('fired');
    const r = el.btnGreet.getBoundingClientRect();
    FX.spawnText(r.left + r.width / 2, Math.max(30, r.top - 14), '👋 ' + n + '명에게 한 번에 인사! +8초', '#bfe3ff', 13);
  }
}
// v25: 서빙 포장 마무리 — 집게로 반 접은 호떡을 종이컵에 쏙 꼽아 건네는 3D 모션 시작 (render.startPackFx)
function onPack(ci, cup, amount, info) {
  try { R.startPackFx(ci, cup, amount, info); } catch (e) {}
}

function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// 분리된 모듈의 공개 함수 래퍼 (기존 ui.js export 유지)
export const renderLobby = () => LobbyUi.renderLobby();
export const pwaState = () => PwaUi.state();
export const pwaRefresh = () => PwaUi.refresh();
export const shareState = () => PwaUi.shareState();
export const renderRoom = () => LobbyUi.renderRoom();
export const renderSimShop = () => OverUi.renderSimShop();
export const showOver = (r) => OverUi.showOver(r);
export const hideOver = () => OverUi.hideOver();
export const hideOverlayAll = () => OverUi.hideOverlayAll();
// v17: 튜토리얼 훅
export const updateTutorial = (now) => { try { Tut.update(now); } catch (e) {} };
export const tutorialState = () => Tut.state();
export const startTutorialManual = () => Tut.startTutorial('manual');
export const skipTutorial = () => Tut.skipTutorial();
export const tutorialCleanup = () => { if (S.tut && S.tut.active) { S.tut.active = false; } };
