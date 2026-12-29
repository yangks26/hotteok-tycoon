// 가게 꾸미기 · 장사 자리 · 오늘의 미션 · 단골 수첩 화면과 정산 카드 저장·공유
import * as THREE from '../../vendor/three.module.min.js';
import { fmtWon, starsOf, ING, EXTRA_TITLES, MISSIONS } from '../config.js';
import { S, el } from '../state.js';
import * as X from '../game/extras.js';
import { makeDalia, animDalia } from './dalia.js';

let D = null;   // deps: { toast, applyShop, renderLobby, sfx }
const enc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (id) => document.getElementById(id);
const BRAND = '🥞 호떡 타이쿤';

export function initExtrasUi(deps) {
  D = deps;
  $('btnShop').addEventListener('click', () => { D.sfx(); openShop(); });
  $('btnShopClose').addEventListener('click', () => { D.sfx(); $('pShop').hidden = true; D.renderLobby(); });
  // 화면 전체를 다시 그리지 않는다 — 이름을 쓰고 바로 다른 버튼을 눌러도 첫 탭이 사라지지 않게
  $('shopName').addEventListener('input', (e) => { X.setShopName(e.target.value); renderBrand(); D.applyShop(); });
  $('shopArtFile').addEventListener('change', onArtFile);
  $('btnArtClear').addEventListener('click', () => { D.sfx(); X.setShopArt(''); refreshShop(); });
  $('shopSpots').addEventListener('click', onSpot);
  $('overSpots').addEventListener('click', onSpot);
  $('btnShareCard').addEventListener('click', () => { D.sfx(); openCard(S.result); });
  $('btnCardClose').addEventListener('click', () => { D.sfx(); $('pShare').hidden = true; });
  $('btnCardShare').addEventListener('click', () => shareCard());
  $('btnCardSave').addEventListener('click', () => saveCard());
  renderBrand();
  // 낮은 가로 화면은 세로 공간이 없어 '내 가게' 버튼을 이름 줄로 옮긴다
  const low = window.matchMedia('(orientation: landscape) and (max-height: 440px)');
  const place = () => {
    const to = document.querySelector(low.matches ? '#pLobby .nickrow' : '#pLobby .shoprow');
    if (to) to.insertBefore(btn, low.matches ? null : to.firstChild);
    syncShopRow();
  };
  const btn = $('btnShop');
  low.addEventListener('change', place);
  place();
}
function syncShopRow() {
  const row = document.querySelector('#pLobby .shoprow');
  if (row) row.hidden = !Array.from(row.children).some((c) => !c.hidden);
}

function onSpot(e) {
  const b = e.target.closest('[data-spot]');
  if (!b) return;
  D.sfx();
  X.setSpot(b.dataset.spot);
  renderSpots($('shopSpots')); renderSpots($('overSpots'));
  renderLobbyButton();
}
function renderSpots(box) {
  if (!box) return;
  box.innerHTML = X.SPOT_ORDER.map((id) => {
    const s = X.SPOTS[id], on = X.spotId() === id;
    return `<button type="button" class="spot${on ? ' on' : ''}" data-spot="${id}" aria-pressed="${on}"><b>${s.emoji} ${enc(s.name)}</b><small>${enc(s.desc)}</small></button>`;
  }).join('');
}

export function renderBrand() {
  const brand = document.querySelector('header.top .brand');
  if (!brand) return;
  const name = X.shopName(), art = X.shopArt();
  brand.innerHTML = (art ? `<img class="brandart" src="${enc(art)}" alt="">` : '🥞 ') + enc(name || '호떡 타이쿤');
  if (!name && !art) brand.textContent = BRAND;
}
export function renderLobbyButton() {
  const b = $('btnShop');
  if (!b) return;
  const s = X.spot(), list = X.dailyList(), done = list.filter((m) => m.done).length;
  b.innerHTML = `🏮 내 가게 <small>${s.emoji} ${enc(s.name)} · 📅 오늘의 미션 ${done}/${list.length}</small>`;
  syncShopRow();
}

export function openShop() {
  $('pShop').hidden = false;
  $('shopName').value = X.shopName();
  refreshShop();
}
function refreshShop() {
  const art = X.shopArt();
  $('shopArtView').innerHTML = art ? `<img src="${enc(art)}" alt="내 가게 그림">` : '<span>그림 없음</span>';
  $('btnArtClear').hidden = !art;
  renderSpots($('shopSpots'));
  $('dailyList').innerHTML = X.dailyList().map((m) =>
    `<li class="${m.done ? 'done' : ''}"><span>${m.emoji} ${enc(m.text)}<small>보상 ${fmtWon(m.reward)}원</small></span><b>${m.done ? '✅ 완료' : m.progress + '/' + m.goal}</b></li>`).join('');
  const rows = X.REGULAR_ORDER.map((id) => {
    const r = X.REGULARS[id], n = X.friendCount(id), lv = X.friendLevel(id);
    const next = lv < 2 ? `다음 사연까지 ${X.FRIEND_LV[lv + 1] - n}번` : '특별 주문 열림';
    return `<li><span>${r.emoji} ${n ? enc(r.name) : '???'} ${'❤️'.repeat(lv)}<small>${n ? '“' + enc(r.lines[lv]) + '”' : '아직 만나지 않았어요'}</small></span><b>${n ? n + '번 · ' + next : ''}</b></li>`;
  });
  const dv = X.data().daliaVisits;
  rows.push(`<li><span>🐻 달리아<small>${dv ? '“구독자분들, 여기 호떡 맛집이에요!”' : '가끔 놀러 와서 큰 팁을 줘요'}</small></span><b>${dv ? dv + '번 방문' : ''}</b></li>`);
  $('friendList').innerHTML = rows.join('');
  renderBrand();
  renderLobbyButton();
  D.applyShop();
}

async function onArtFile(e) {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const url = URL.createObjectURL(file);
    const img = await loadImage(url);
    URL.revokeObjectURL(url);
    const c = document.createElement('canvas'); c.width = c.height = 320;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 320, 320);
    const k = Math.max(320 / img.width, 320 / img.height);   // 가운데를 정사각형으로 자른다
    g.drawImage(img, (320 - img.width * k) / 2, (320 - img.height * k) / 2, img.width * k, img.height * k);
    if (!X.setShopArt(c.toDataURL('image/jpeg', 0.86))) throw new Error('저장 공간 부족');
    D.toast('내 그림을 간판과 포장에 넣었어요', 'ok');
  } catch (err) {
    D.toast('그림을 불러오지 못했어요. 다른 사진으로 해 주세요', 'warn');
  }
  refreshShop();
}
export function loadImage(src) {
  return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
}

// ---------- 정산서: 다음 장사 자리 · 정산 카드 버튼 ----------
export function renderSettleExtras(isSim) {
  const box = $('overExtras');
  if (!box) return;
  box.hidden = !isSim;
  if (isSim) renderSpots($('overSpots'));
}

// ---------- 정산 카드 (1080×1350) ----------
let cardBlob = null, cardName = '호떡 정산.png';
function daliaSnapshot() {
  let r = null;
  try {
    r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    r.setSize(520, 640, false);
    r.outputColorSpace = THREE.SRGBColorSpace;
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xdfe4ff, 0x4a3550, 1.5));
    const k = new THREE.DirectionalLight(0xfff0e0, 1.6); k.position.set(1.5, 2.5, 2.5); sc.add(k);
    const d = makeDalia(); animDalia(d, 1000, { happy: true }); d.rotation.y = -0.28; sc.add(d);
    const cam = new THREE.PerspectiveCamera(24, 520 / 640, 0.1, 30);
    cam.position.set(0, 1.25, 4.3); cam.lookAt(0, 0.82, 0);
    r.render(sc, cam);
    const out = document.createElement('canvas'); out.width = 520; out.height = 640;
    out.getContext('2d').drawImage(r.domElement, 0, 0);
    return out;
  } catch (e) {
    return null;
  } finally {
    if (r) { r.dispose(); r.forceContextLoss(); }
  }
}

export async function drawCard(result) {
  const st = (result && result.settle) || {};
  const W = 1080, H = 1350;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const FONT = 'Jua, "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#3a1f6e'); bg.addColorStop(1, '#120a2a');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(230,210,255,${0.15 + (i % 5) * 0.08})`; g.beginPath(); g.arc((i * 397) % W, (i * 233) % H, 2 + (i % 3), 0, 7); g.fill(); }
  g.strokeStyle = '#c79bff'; g.lineWidth = 10; g.strokeRect(26, 26, W - 52, H - 52);
  const text = (t, x, y, size, color, align, maxW) => {
    let s = size;
    do { g.font = `900 ${s}px ${FONT}`; s -= 2; } while (maxW && g.measureText(t).width > maxW && s > 18);
    g.fillStyle = color; g.textAlign = align || 'left'; g.textBaseline = 'alphabetic'; g.fillText(t, x, y);
  };
  const art = X.shopArt();
  let left = 80;
  if (art) {
    try {
      const img = await loadImage(art);
      g.fillStyle = '#fff'; g.fillRect(72, 72, 216, 216);
      g.drawImage(img, 80, 80, 200, 200);
      left = 320;
    } catch (e) {}
  }
  const spot = X.SPOTS[st.spot] || X.SPOTS.alley;
  text(X.shopName() || '달콤 바삭 호떡', left, 165, 76, '#fff2c8', 'left', W - left - 80);
  text(`${st.day || result.day || 1}일차 정산 · ${spot.emoji} ${spot.name}`, left, 225, 38, '#d9c4ff', 'left', W - left - 80);
  text(X.todayKey(), left, 275, 30, '#a993d6');
  text('오늘의 순수익', 80, 400, 42, '#d9c4ff');
  text(fmtWon(st.net != null ? st.net : (result.net || 0)) + '원', 80, 520, 120, '#ffd45e', 'left', W - 160);
  text(st.goalMet ? '✅ 목표 달성!' : `목표 ${fmtWon(st.goal || 0)}원`, 80, 578, 36, st.goalMet ? '#8ff0b0' : '#c9b6ee');
  const best = st.bestIng && ING[st.bestIng.ing] ? `${ING[st.bestIng.ing].emoji} ${ING[st.bestIng.ing].name} ${st.bestIng.sold}개` : '-';
  const rows = [['판 호떡', `${st.served || 0}개`], ['완벽', `${st.perfect || 0}개`], ['효자 메뉴', best],
    ['단골 손님', `${st.regularsServed || 0}명`], ['평판', '★ ' + Number(st.stars != null ? st.stars : starsOf(S.sim.rep)).toFixed(1)]];
  if (st.daliaServed) rows.push(['🐻 달리아', '다녀감!']);
  rows.forEach(([k, v], i) => {
    const y = 690 + i * 78;
    text(k, 80, y, 38, '#c9b6ee');
    text(v, 590, y, 42, '#ffffff', 'right', 320);
  });
  const titles = (S.titles || []).map((id) => { const m = MISSIONS.find((x) => x.id === id); return m ? m.title : EXTRA_TITLES[id]; }).filter(Boolean);
  if (titles.length) text('내 칭호  ' + titles.slice(-3).join(' · '), 80, 1215, 32, '#ffe6a3', 'left', W - 160);
  const fig = daliaSnapshot();
  if (fig) g.drawImage(fig, 600, 590, 440, 542);
  text('달콤 바삭 호떡 타이쿤', W / 2, 1285, 32, '#a993d6', 'center');
  return c;
}

export async function openCard(result) {
  if (!result || !result.settle) return;
  const c = await drawCard(result);
  cardName = `호떡 정산 ${result.settle.day || 1}일차.png`;
  cardBlob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
  $('cardImg').src = c.toDataURL('image/png');
  $('btnCardShare').hidden = !canShare();
  $('pShare').hidden = false;
}
const cardFile = () => new File([cardBlob], cardName, { type: 'image/png' });
function canShare() {
  try { return !!(cardBlob && navigator.canShare && navigator.canShare({ files: [cardFile()] })); } catch (e) { return false; }
}
async function shareCard() {
  try { await navigator.share({ files: [cardFile()], title: '호떡 정산 카드' }); }
  catch (e) { if (!e || e.name !== 'AbortError') D.toast('공유가 안 되면 그림을 길게 눌러 저장해 주세요', 'info'); }
}
function saveCard() {
  if (!cardBlob) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(cardBlob); a.download = cardName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  D.toast('저장이 안 되면 그림을 길게 눌러 저장해 주세요', 'info');
}
