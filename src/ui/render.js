// 달콤 바삭 호떡 타이쿤 — v7 Three.js 1인칭 3D 렌더러 (r160 로컬 번들)
// · 하나의 통합 WebGL 캔버스(#stove)가 트럭 창문 1인칭 3D 씬 전체를 렌더링:
//   무쇠 통철판·3D 호떡·누르개·도마 생반죽·식용유 병·보온 쟁반·쓰레기통·빨간 소화기
//   + 창밖 겨울 밤 골목(눈·가로등·건물·3D 손님·맞은편 경쟁 트럭·돌풍 천막)
// · 2D 오버레이 캔버스(#ovcv)에 3D→2D 투영 진행 링·배지·압력 게이지·라벨·짧은 손 로그를 그린다.
// · 포인터: Raycaster → THREE.Plane(griddle top) 교차로 정규화 철판 좌표(nx,ny) 변환.
import * as THREE from '../../vendor/three.module.min.js';
import {
  ING, ING_ORDER, NEW_MENU, GOLD_START, PERFECT_A, PERFECT_B, WARN_START, BURN_AT, FEVER_CAP,
  ATTACKS, FLIP_TOTAL, OIL_MAX, OIL_LOW, OIL_WARN, ITEM_R, CENTER_ZONE, CRISPY_COOK_MIN,
  PRESS_ZONE_GOOD, PRESS_ZONE_OVER, PRESS_BAR_UP, FLIP_ANIM_MS, clamp, staffInfo,
  // v24: 평판·업그레이드 연동 꾸미기 · 특제 토핑 · VIP 단골
  starsOf, decorLevelOf, decorLightsOf, regularHeartsOf, SPECIAL, VIP_REACT,
  // v25: 도마 직접 빚기 3단계 · ✨ 속 듬뿍 · 압착 퍼짐/기름 지글 · 종이컵 포장
  BOARD_STEP_MS, EXTRA_FILL_PRICE, pressOverZoneOf, PACK_FX_MS, PRESS_SPREAD_R, PRESS_FLAT_T, PRESS_GLOSS_MS,
  // v29: 6종 호떡 생김새 차별화 · 후반 업그레이드(트럭 3D · 골드 코팅 누르개)
  ALL_MENU, unlockedNewMenus, upgLv, GOLD_COAT_OVER_BONUS, fmtWon,
  // v31: 🧂 시나몬 상시 병 도구 — 뿌리기 모션 시간
  CINNA_SHOWER_MS,
  // v34: 속재료 그릇에서 스푼으로 떠서 반죽에 붓는 1인칭 스쿱 모션
  FILL_SCOOP_MS, FILL_POUR_K,
} from '../config.js';
import { custLabel, custEmoji } from '../game/extras.js';
import { animDalia } from './dalia.js';
import { shopArt, shopName } from '../game/extras.js';
import { S, ui } from '../state.js';
import { FX } from './fx.js';
import * as Walkers from './walkers.js';
import {
  buildWorld, makeCustomer, LAYOUT, CHAR, CHAR_HEIGHT,
  animCustomerGLB, animCustomerServed, custGiveCup, cupWorldPos, releaseCharGroup, setShopArtImage,
  rotateBoneChar, setCharClip, upgradeStaffGroup, resetCleanBones, markDirtyBones, AX_X, AX_Y, AX_Z,
  applyViewLayout, applySignLayout, widenKOf, doughTextures, doughTexStatus, makeItemToppings,
  INTERIOR, steelTexStatus, steelEnv, makeSteelMaterial,
} from './world3d.js';

// 가게 이름 · 내 그림을 3D 간판과 종이컵에 반영
let worldRef = null, shopSeq = 0;
export function applyShop() {
  const W3 = worldRef, seq = ++shopSeq;
  if (!W3 || !W3.interior || !W3.interior.setShop) return;
  const done = (img) => { if (seq !== shopSeq) return; setShopArtImage(img); W3.interior.setShop(shopName(), img); };
  const art = shopArt();
  if (!art) { done(null); return; }
  const im = new Image(); im.onload = () => done(im); im.onerror = () => done(null); im.src = art;
}

export const G = {
  W: 0, H: 0, dpr: 1, cv: null, ov: null, octx: null, rect: null,
  plate: { x: 0, y: 0, w: 0, h: 0 },
  content: { x: 0, y: 0, w: 0, h: 0, cx: 0, cy: 0 },
  itemR: 0, zoneR: 0,
  bench: null,
  trash: null,
  ext: { nozzle: { x: 0, y: 0 } },
  alley: { cv: null, ctx: null, W: 0, H: 0, dpr: 1, log: null },
  drawnBadges: [],
  handLog: [],
  drag: null,
  flipLog: [],                  // v7: 3D 뒤집기 회전 애니메이션 기록 [{id, round, t, dur, deg}]
  itemRings: new Map(),         // 이번 프레임 2D 오버레이 링 지오메트리 {id: {x,y,rx,ry,kind}}
  awningAmp: 0,                 // 천막 펄럭임 진폭(돌풍 시 커짐)
  pressGauge: null,             // 이번 프레임 누름 압력 게이지 {id,q,inGood,inOver,pressing,bar}
  pressBar: null,               // v8: 가로형 압력 게이지 바 지오메트리 {x,y,w,h,offsetY,gapY,label,...}
  oilGauge: null,               // v9: 기름 잔량 게이지 {x,y,w,h,pct,mode,label,refill,refillText,bar{x,y,w,h,cx,cy}}
  oilFx: { sheen: 0, bottleGlow: 0, emissive: 0, mode: 'ok' },   // v9: 3D 기름 반사광·기름병 발광 상태
  oilSlot: null,                // v23: 기름 게이지 바 자동 배치 캐시 {key,x,y,how}
  avoid: [],                    // v23: 기름 게이지가 피해야 할 화면 사각형 목록(도마·생반죽·기름병·쓰레기통·철판·손님·사인·소화기 버튼)
  occ: [],                      // v26: 이번 프레임에 이미 자리를 잡은 스테이지 UI 사각형(캔버스 px) — 뒤에 배치되는 칩·압력 바가 모두 피한다
  altTopRow: null,              // v26: 압력 바가 토핑 줄 자리와 겹칠 때 press 동안만 토핑 줄을 옮기는 대체 슬롯
  // ===== v24: 꾸미기·특수 HUD =====
  decor: { level: 0, stars: 1, upgCount: 0, lights: 0, hearts: 0, bannerVisible: false },
  decorBanner: null,            // '🏆 맛집 인증' 배너 화면 사각형 {x,y,w,h} (캔버스 px)
  hudSlots: { topRow: null },   // 스테이지 위 DOM 토핑 버튼 줄 배치 {x,y,w,h}
  hearts: [],                   // v24: 손님 머리 위/주변 ❤️ 단골 마크 [{slot, x, y, n}]
  feverFx: null,                // v24: 피버 타임 황금 조명 상태
  // ===== v25: 도마 빚기 3단계 · 압착 퍼짐/기름 지글 · 종이컵 포장 =====
  boardShape: null,             // 도마 위 빚기 상태 {step, ing, extra, flat, fold, roller, spoon, fillParts, sx, sy, chip}
  pressFx: null,                // 누르는 중 압착 연출 상태 {id, q, oilRich, oil, gloss, spread, flat, bubbles, sizzle, roughness}
  packFx: { active: false, phase: 'idle', k: 0, ci: -1, ing: null, cupVisible: false, tongsVisible: false, folded: false, foldK: 0, count: 0, x: 0, y: 0, z: 0 },
  packCount: 0,
  // ===== v31: 🧂 시나몬 상시 병 도구 — 조리대 시나몬 병 · 뿌리기 모션 · 드래그 고스트 =====
  cinna3d: null,                // { active, phase, via, targetKind, slot, itemId, age, tilt, pos:{x,y,z}, home, bottleRect, homeRect, spout, cupTop, powder, haloOn, visible }
  cinnaUi: { active: false },   // { active, dragging, x, y, targetItem, hoverTray }
  cinnaDrag: null,              // 드래그 중 시나몬 고스트 { x, y, targetItem, targetTray, nx, ny }
  // ===== v32: 🍯 꿀+ 즉시 토핑 — 버튼 드래그 고스트 · 화면 위 꿀 줄줄 모션 =====
  honeyUi: { active: false },   // { dragging, x, y, targetItem, targetTray, targetSlot, inCanvas }
  honeyDrag: null,              // 드래그 중 꿀+ 고스트 { x, y, targetItem, targetTray }
  honeyFx: null,                // 뿌리는 중 꿀 방울 모션 { active, targetKind, targetSlot, itemId, age, x, y, phase }
  forcePortraitSigns: false,
  // ===== v11: 손님 앞 보온 쟁반 맛 표시 · 3D 알바생 =====
  trayStrip: null,              // 이번 프레임 쟁반 위 맛 배지 스트립 { x,y,w,h,cx,cy, chips:[{id,text,x,y,w,h}], tray:{x,y,w,h}, hover }
  hover: { bench: null, tray: false },   // 포인터 호버 상태(ui.js 가 갱신)
  staff: { visible: false, level: 0, busy: false, pose: 'idle', x: 0, y: 0, headX: 0, headY: 0, badgeText: '', badge: null, armLift: 0, serveAt: 0, greetAt: 0, cup: false, kind: '', clip: '', mixT: 0, skinned: 0 },
  tray3d: { x: 0, y: 0, z: 0, w: 0, d: 0 },   // v11: 새 쟁반 위치(테스트/디버그)
  // ===== v10: 접지 그림자 · 3D 김 · 손님 모션 · 시뮬 이벤트 · 경쟁 트럭 연동 =====
  badgeRects: [],               // 이번 프레임 2D 배지 위치 [{id, slot?, x, y, w, h, text}] (겹침 검증용)
  custAnim: [null, null, null], // 3D 손님 모션 상태 [{id, mode:'enter'|'wait'|'impatient'|'served', rub, sway, stamp}]
  steam3d: { active: 0, emitted: 0 },  // 3D 김 파티클 활성 수 · 누적 배출
  oilSparks: 0,                 // 누를 때/기름 부을 때 튀는 미세 기름방울 스파크 누적
  // ===== v19: 1인칭 도구 3D 모션 · 김/기름 스파크 · 트럭 실내 소품 =====
  spatula: { active: false, phase: 'idle', itemId: 0, t: 0, x: 0, y: 0, z: 0, sx: 0, sy: 0, rotX: 0, rotZ: 0, visible: false, count: 0, peakY: 0, peakRot: 0 },
  oilPour: { active: false, phase: 'idle', k: 0, bottleTilt: 0, bottleLift: 0, bottleZ: 0, streamVisible: false, streamLen: 0, drops: 0, splash: 0, pours: 0, targetX: 0, targetZ: 0 },
  particles: { steamActive: 0, wispActive: 0, sparkActive: 0, sparks: 0, bursts: { flip: 0, press: 0, pour: 0, place: 0 } },
  doughAnim: { scale: 1, phase: 'idle' },  // 도마 생반죽 모션 {scale, phase:'idle'|'shrink'|'empty'|'grow'}
  rivalLink: { duel: false, net: 0, progress: 0, queue: 1, fever: false, bulbRate: 1, bulbOpacity: 0.5, signOpacity: 1, glow: 0, smoke: 1, attackPulse: 0, mode: '' },
  shadows: { static: 0, items: 0, customers: 0, presser: 0 },
  trayMinis: 0,                 // 3D 보온 쟁반에 보이는 미니 호떡 수
  servedBlows: 0,               // 서빙 후 손님이 종이컵에 호호 부는 김 횟수
  // ===== v36: 골목 행인 말풍선 · 손님 퇴장 연출 기록 =====
  walkerHints: [],              // 이번 프레임 행인 관심 말풍선 [{i, kind, text, x, y, w, h}]
  departLog: [],                // 손님 퇴장 연출 시작 기록 [{slot, reason, served, t, dur, dir}]
  // ===== v14: 반응형 뷰 상태 (세로 base ↔ 가로 wide) =====
  view: { t: 0, wide: false, aspect: 1, baseFov: 56, fov: 56, lowK: 0, halfW: 0.75, slabHalf: 0.83, zoneK: 1, itemK: 1 },
  // v16: 리사이즈 기록(iOS Safari 회전·주소창 애니메이션 대응 검증용) — 마지막 60회 {n, src, w, h, aspect, vvH, at}
  resizeCount: 0, resizeLog: [],
  three: { ready: false, rev: null, renderer: null, scene: null, camera: null, world: null, soft: false, lost: 0, restored: 0, frames: 0, calls: 0, triangles: 0, error: null },
  debug: { hitPlate: null, hitItem: null, hitBench: null, norm: null },
};

const CW = LAYOUT.content;
// v14: content 폭·깊이는 가로/세로 전환에 따라 달라진다 — resize() 가 갱신하고 wx/wz·plateGeom 이 매번 참조
let CWID = CW.x1 - CW.x0, CDEP = CW.z1 - CW.z0;
G.itemRWorld = ITEM_R * Math.min(CWID, CDEP);
G.contentWorld = { w: CWID, h: CDEP, x0: CW.x0, x1: CW.x1, z0: CW.z0, z1: CW.z1 };
G.zoneWorld = { x: LAYOUT.zone.x, z: LAYOUT.zone.z, r: LAYOUT.zone.r };
// v14: 와이드 뷰 전환 기준 — 스테이지 aspect 1.20(세로 base) → 1.60(완전 와이드) 사이를 부드럽게 보간
const WIDE_T0 = 1.05, WIDE_T1 = 1.40, WIDE_FOV = 49.2, WIDE_ITEM_K = 1.18;
// v16: 저높이 가로 보정 — 스테이지 aspect 1.65 초과(아이폰 Safari 가로처럼 높이가 280~340px로 줄어든 화면)부터
//      세로 시야가 지나치게 좁아 철판·손님 얼굴이 납작하게 잘리지 않도록 FOV 를 49.2° → 최대 57°까지 부드럽게 올린다
//      (aspect 1.65 이하: 변경 없음 — 1280×800 데스크톱 와이드 1.42 는 49.2° 그대로)
// v22: 3열 대칭(양쪽 날개 + 정중앙 불판)에서 844×390 스테이지 aspect 가 2.13 → 1.94 로 낮아져
//      같은 FOV 보정값(52.5°)에 닿도록 상한을 2.45 → 2.125 로 당겼다(왼쪽 벽 메뉴판·오른쪽 OPEN 네온이
//      844×390 에서도 화면 안에 온전히 들어오고, 1280×800(1.45)은 그대로 49.2°)
const LOW_FOV_T0 = 1.65, LOW_FOV_T1 = 2.125, LOW_FOV_MAX = 57;
// 저높이 보정에서 FOV 를 올리면 같은 화면 높이에 철판·호떡이 작아 보이므로 호떡 반지름(itemK)을 함께 키워 터치 크기를 지킨다
const LOW_ITEM_K = 0.30;   // v17: 0.22 → 0.30 — 저높이 가로에서 확대 후에도 호떡 터치 크기 확보 (aspect 2.45+ 에서 itemK 1.18 → 1.48)
// ===== v17: 철판·카메라 확대 =====
//  · 세로(portrait): zoom 1.08 — 철판 content 가 스테이지 폭의 87% → 94% 로 꽉 차게.
//  · 와이드 데스크톱(aspect 1.42): zoom 1.0 — 이미 content 94%, 철판이 화면을 채운다.
//  · 폰 가로(aspect 1.42 → 2.85): zoom 최대 1.14 + world3d 의 철판 좌우 확장(widenK 0..1)을 함께 적용해
//    낮고 긴 스테이지에서도 철판이 시원하게 크게 보인다(손님 얼굴·쟁반·도마·소화기는 세로 범위 안에 유지).
//  · zoom 은 "수직 FOV 를 줄여 화면을 당긴다"(fov = 2·atan(tan(rawFov/2)/zoom)) 로 구현 — 원근 왜곡은 그대로.
const ZOOM_PORTRAIT = 1.08, ZOOM_LAND_MAX = 1.09;
const ZOOM_LAND_T0 = 1.60;   // aspect 1.60 이하(데스크톱 1280×800 1.42 포함)는 zoom 1 — 기존 FOV 그대로
export function zoomOf(aspect) {
  if (aspect < 0.95) return ZOOM_PORTRAIT;
  if (aspect <= WIDE_T1) return ZOOM_PORTRAIT + (1 - ZOOM_PORTRAIT) * clamp((aspect - WIDE_T0) / (WIDE_T1 - WIDE_T0), 0, 1);
  return 1 + (ZOOM_LAND_MAX - 1) * clamp((aspect - ZOOM_LAND_T0) / (2.85 - ZOOM_LAND_T0), 0, 1);
}
export function fovFor(aspect) {
  const viewT = clamp((aspect - WIDE_T0) / (WIDE_T1 - WIDE_T0), 0, 1);
  const baseFov = aspect < 0.95 ? 56 : 52;
  const wideFov = baseFov + (WIDE_FOV - baseFov) * viewT;
  const lowK = clamp((aspect - LOW_FOV_T0) / (LOW_FOV_T1 - LOW_FOV_T0), 0, 1);
  const raw = wideFov + (LOW_FOV_MAX - wideFov) * lowK;
  const zoom = zoomOf(aspect);
  const fov = 2 * Math.atan(Math.tan(raw * Math.PI / 360) / zoom) * 180 / Math.PI;
  return { fov: +fov.toFixed(2), rawFov: +raw.toFixed(2), zoom: +zoom.toFixed(3), lowK: +lowK.toFixed(3), baseFov, viewT };
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _ray = new THREE.Raycaster();
const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -LAYOUT.plateY);
const _pt = new THREE.Vector3();
const _box = new THREE.Box3();

function wx(nx) { return CW.x0 + nx * CWID; }
function wz(ny) { return CW.z0 + ny * CDEP; }
// v14 패치: 회전(가로↔세로)으로 철판 content 폭·호떡 반지름(itemRWorld)이 바뀌면
//  철판 위 모든 호떡(S.items)이 새 content 가장자리 안쪽(가장자리에서 호떡 반지름 r 만큼 안)에 남도록 클램프한다.
//  · 가로 ±1.05 철판 끝에 밀어둔 호떡도 세로 ±0.75 로 좁아질 때 즉시 안쪽으로 들어온다.
//  · 와이드에선 itemK 로 커진 r 만큼 위아래(y) 여유도 함께 맞춘다.
//  · 엔진 물리(clampPos, 1.04r)는 다음 프레임에 한 번 더 조이므로 여기선 r(현재 itemRWorld) 기준으로만 막는다.
export function clampPlateItems() {
  const r = G.itemRWorld;
  if (!(r > 0) || !(CWID > 0) || !(CDEP > 0)) return 0;
  const padX = r / CWID, padY = r / CDEP;
  if (padX >= 0.5 || padY >= 0.5) return 0;
  let n = 0;
  for (const it of S.items) {
    if (!it) continue;
    let moved = false;
    if (it.x < padX) { it.x = padX; if (it.vx < 0) it.vx = 0; moved = true; }
    else if (it.x > 1 - padX) { it.x = 1 - padX; if (it.vx > 0) it.vx = 0; moved = true; }
    if (it.y < padY) { it.y = padY; if (it.vy < 0) it.vy = 0; moved = true; }
    else if (it.y > 1 - padY) { it.y = 1 - padY; if (it.vy > 0) it.vy = 0; moved = true; }
    if (moved) n++;
  }
  return n;
}
export function worldXZ(nx, ny) { return { x: wx(nx), z: wz(ny) }; }

// ---------------------------------------------------------------
// 초기화 · 리사이즈
// ---------------------------------------------------------------
// v14: 소프트웨어 WebGL(SwiftShader·llvmpipe 등) 감지 — 이 환경에서는 MSAA·고해상도 버퍼가 CPU 래스터화를 압도해
//      와이드 스테이지(914×645) 프레임이 5fps 로 떨어졌다. 소프트웨어 렌더러일 때만 AA 를 끄고 내부 버퍼 픽셀 예산을 캡한다.
//      (실제 GPU: AA 유지 · 풀 해상도 — 화질 변화 없음)
const SOFT_MAX_PIX = 190000;
function detectSoftGL() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : (gl.getParameter(gl.RENDERER) || ''));
    try { const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); } catch (e) {}
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(r);
  } catch (e) { return false; }
}

export function initRender(canvas, overlayCanvas) {
  G.cv = canvas;
  G.ov = overlayCanvas || null;
  G.octx = G.ov ? G.ov.getContext('2d') : null;
  if (G.three.ready) { resize(); return; }
  try {
    const soft = detectSoftGL();
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: !soft, alpha: false, powerPreference: 'high-performance',
      // 화면 픽셀을 다시 읽는 건 자동화 테스트뿐 — 실제 플레이에선 버퍼를 보존하지 않는다
      preserveDrawingBuffer: !!navigator.webdriver });
    renderer.setClearColor(0x060b18, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(LAYOUT.fov, 1, 0.05, 90);
    camera.position.set(LAYOUT.camPos[0], LAYOUT.camPos[1], LAYOUT.camPos[2]);
    camera.lookAt(LAYOUT.camLook[0], LAYOUT.camLook[1], LAYOUT.camLook[2]);
    const world = buildWorld(scene, renderer, soft);
    worldRef = world; applyShop();
    G.three.renderer = renderer; G.three.scene = scene; G.three.camera = camera; G.three.world = world;
    G.three.rev = THREE.REVISION; G.three.soft = soft; G.three.ready = true;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); G.three.lost++; }, false);
    canvas.addEventListener('webglcontextrestored', () => { G.three.restored++; try { resize(); } catch (err) {} }, false);
  } catch (err) {
    G.three.error = String(err && err.message || err);
    console.error('[render3d] WebGL 초기화 실패', err);
  }
  resize();
}

export function initAlley() { /* v7: 별도 골목 캔버스 폐기 — 3D 씬 창문 뷰가 대체 */ }

export function resize(reason) {
  if (!G.cv) return;
  const box = G.cv.parentElement ? G.cv.parentElement.getBoundingClientRect() : G.cv.getBoundingClientRect();
  const w = Math.max(160, Math.round(box.width));
  const h = Math.max(140, Math.round(box.height));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  G.W = w; G.H = h; G.dpr = dpr;
  G.rect = G.cv.getBoundingClientRect();
  if (G.ov) {
    G.ov.width = Math.round(w * dpr); G.ov.height = Math.round(h * dpr);
  }
  const T = G.three;
  // v14: 스테이지 aspect 에 따른 반응형 3D 뷰 — 세로 base(t=0) ↔ 가로 wide(t=1)
  //  · 와이드: 철판(content·slab) 좌우 확장 · 가운데 화구 살짝 확대 · 카메라 시선을 올려 골목·손님·경쟁 트럭·알바생이 한눈에
  //  · 가로/세로 전환이면 LAYOUT·3D 철판 메시·카메라·투영 지오메트리·2D 오버레이를 한 번에 동기화한다
  const aspect = w / h;
  // v21: 세로 화면 판별 — 스테이지 캔버스만의 미세한 aspect(실제 폰 세로에서 1.15~1.22로 나옴)에 흔들리지 않게
  //   CSS 레이아웃 기준으로 정한다: 가로 2열 사이드패널 @media (orientation: landscape) and (min-width: 520px) 가
  //   켜지지 않은 화면(폰 세로 · 좁은 창)이면서 세로 방향(innerWidth < innerHeight)이거나 스테이지가 정사각형~약가로(aspect<1.28)면 세로 배치.
  //   → 데스크톱(1280×800)·폰 가로(844×390·844×320)는 2열 모드라 false(기존 옆벽 배치 유지).
  const sidePanel = (typeof window !== 'undefined' && typeof window.matchMedia === 'function')
    ? window.matchMedia('(orientation: landscape) and (min-width: 520px)').matches : false;
  const iw = (typeof window !== 'undefined' && window.innerWidth) || w;
  const ih = (typeof window !== 'undefined' && window.innerHeight) || h;
  const portraitSigns = !sidePanel && (iw < ih || aspect < 1.28);
  const viewT = clamp((aspect - WIDE_T0) / (WIDE_T1 - WIDE_T0), 0, 1);
  const baseFov = aspect < 0.95 ? 56 : 52;     // 세로 모바일은 살짝 넓게(철판·호떡이 크게 보이도록)
  const wideFov = baseFov + (WIDE_FOV - baseFov) * viewT;
  // v16: 저높이 가로 보정 — aspect 1.65 → 2.45 에서 FOV 를 49.2° → 57° 로 부드럽게 올린다(상하 시야 확보)
  // v17: 그 위에 카메라 확대(zoom)를 적용한다 — fov = 2·atan(tan(raw/2)/zoom)
  const lowK = clamp((aspect - LOW_FOV_T0) / (LOW_FOV_T1 - LOW_FOV_T0), 0, 1);
  const zoom = zoomOf(aspect);
  const rawFov = wideFov + (LOW_FOV_MAX - wideFov) * lowK;
  const fov = +(2 * Math.atan(Math.tan(rawFov * Math.PI / 360) / zoom) * 180 / Math.PI).toFixed(2);
  const wk = widenKOf(aspect);
  G.resizeCount++;
  if (G.resizeLog.length >= 60) G.resizeLog.shift();
  G.resizeLog.push({ n: G.resizeCount, src: reason || '', w, h, aspect: +aspect.toFixed(3), vvH: (typeof window !== 'undefined' && window.visualViewport) ? Math.round(window.visualViewport.height) : h, at: Math.round((typeof performance !== 'undefined' ? performance.now() : 0)) });
  const itemK = 1 + (WIDE_ITEM_K - 1) * viewT + LOW_ITEM_K * lowK;
  const vl = applyViewLayout(viewT, T.ready ? T.world : null, wk);
  CWID = CW.x1 - CW.x0; CDEP = CW.z1 - CW.z0;
  G.itemRWorld = ITEM_R * Math.min(CWID, CDEP) * itemK;
  G.contentWorld = { w: CWID, h: CDEP, x0: CW.x0, x1: CW.x1, z0: CW.z0, z1: CW.z1 };
  G.zoneWorld = { x: LAYOUT.zone.x, z: LAYOUT.zone.z, r: LAYOUT.zone.r };
  G.plateClamped = clampPlateItems();   // v14 패치: 회전으로 좁아진 철판 밖으로 나간 호떡을 안쪽으로
  G.view = { t: +viewT.toFixed(3), wide: viewT >= 0.5, aspect: +aspect.toFixed(3), baseFov, fov, rawFov: +rawFov.toFixed(2), zoom: +zoom.toFixed(3), lowK: +lowK.toFixed(3), widenK: +wk.toFixed(3), halfW: vl.halfW, slabHalf: vl.slabHalf, zoneK: vl.zoneK, itemK: +itemK.toFixed(3) };
  if (T.ready) {
    // v14: 내부 렌더 버퍼 해상도 — 소프트웨어 렌더러의 큰 캔버스만 픽셀 예산으로 제한(실제 GPU·모바일은 종전 그대로)
    let pr = Math.min(1.6, dpr);
    if (T.soft && w * h * pr * pr > SOFT_MAX_PIX) pr = Math.sqrt(SOFT_MAX_PIX / (w * h));
    T.renderer.setPixelRatio(pr);
    T.renderer.setSize(w, h, false);
    const cam = T.camera;
    cam.aspect = aspect;
    cam.fov = fov;
    cam.position.set(LAYOUT.camPos[0], LAYOUT.camPos[1], LAYOUT.camPos[2]);
    cam.lookAt(LAYOUT.camLook[0], LAYOUT.camLook[1], LAYOUT.camLook[2]);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    // v20/v21: 세로(창틀 왼쪽 안쪽 빌보드) ↔ 가로·데스크톱(옆벽) 메뉴판·OPEN 네온 배치
    //   portraitSigns=true(2열 가로 모드가 아닌 세로 화면)이면 스테이지 aspect 와 무관하게 sk=1 로 세로 배치한다
    applySignLayout(viewT, T.world, cam, G.W, G.H, wk, portraitSigns);
  }
  // 3D → 2D 투영 지오메트리 (캔버스 CSS px)
  if (T.ready) {
    const cb = projectBox(CW.x0, CW.x1, CW.z0, CW.z1, LAYOUT.plateY);
    G.content = { x: cb.x0, y: cb.y0, w: cb.x1 - cb.x0, h: cb.y1 - cb.y0, cx: (cb.x0 + cb.x1) / 2, cy: (cb.y0 + cb.y1) / 2 };
    const S0 = LAYOUT.slab;
    const sb = projectBox(S0.x0 - 0.06, S0.x1 + 0.06, S0.z0 - 0.06, S0.z1 + 0.06, S0.y1);
    G.plate = { x: sb.x0, y: sb.y0, w: sb.x1 - sb.x0, h: sb.y1 - sb.y0 };
    const c0 = project(LAYOUT.zone.x, LAYOUT.plateY, LAYOUT.zone.z);
    const c1 = project(LAYOUT.zone.x + G.itemRWorld, LAYOUT.plateY, LAYOUT.zone.z);
    const c2 = project(LAYOUT.zone.x + G.zoneWorld.r, LAYOUT.plateY, LAYOUT.zone.z);
    G.itemR = Math.abs(c1.x - c0.x);
    G.zoneR = Math.abs(c2.x - c0.x);
    refreshBenchGeom();
    G.forcePortraitSigns = portraitSigns;
    refreshOverlayLayout();
  }
}

function refreshBenchGeom() {
  const B = LAYOUT.bench;
  const mk = (wx0, wy, wz0, pad) => {
    const c = project(wx0, wy, wz0);
    return { x: c.x - 18, y: c.y - 18, w: 36, h: 36, cx: c.x, cy: c.y };
  };
  const board = mk(B.board.x, B.board.y + 0.06, B.board.z);
  const oil = mk(B.oil.x, B.oil.y + 0.13, B.oil.z);
  const T = LAYOUT.tray;
  const tray = mk(T.x, T.topY + 0.03, T.z);   // v11: 손님 앞 보온 쟁반(창문 앞 선반)
  const trash = mk(B.trash.x, B.trash.y + 0.11, B.trash.z);
  // v10: 하단 재료통 HUD 버튼을 동적으로 읽는다 — 고구마 호떡 해금 시 5번째 버튼까지 포함
  const tubEls = typeof document !== 'undefined' ? Array.from(document.querySelectorAll('.tubbtn[data-tub]')) : [];
  const tubs = tubEls.map((el) => {
    const r = el.getBoundingClientRect();
    const rc = G.cv.getBoundingClientRect();
    const sx = rc.width ? (G.W / rc.width) : 1, sy = rc.height ? (G.H / rc.height) : 1;
    const x = (r.left - rc.left) * sx, y = (r.top - rc.top) * sy, w = r.width * sx, h = r.height * sy;
    return { id: el.dataset.tub, x, y, w, h, cx: x + w / 2, cy: y + h / 2, r: Math.min(w, h) * 0.34 };
  });
  G.bench = { board, oil, tray, tubs, trash, y: oil.y, h: 40 };
  G.trash = trash;
  const noz = project(B.ext.x - 0.14, B.ext.y - 0.16, B.ext.z + 0.14);
  G.ext.nozzle = { x: noz.x, y: noz.y };
}

// =============================================================
// v23: 기름 게이지 바가 절대 가리지 않을 사각형 (도마·생반죽 · 기름병 · 쓰레기통 · 철판 · 쟁반 · 손님 · 알바 · 사인 · 소화기 버튼)
//  · render.interiorMetrics 의 critical 박스와 같은 세상 좌표를 쓰고, 실제 화면 사각형으로 투영해 둔다.
// =============================================================
let _avoidVer = 0;
function _boxP(x0, x1, y0, y1, z0, z1) {
  let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
    const p = project(x, y, z);
    if (p.x < ax) ax = p.x; if (p.x > bx) bx = p.x; if (p.y < ay) ay = p.y; if (p.y > by) by = p.y;
  }
  return { x0: ax, y0: ay, x1: bx, y1: by };
}
function _objBoxP(obj, x0, x1, y0, y1, z0, z1) {
  if (!obj) return null;
  if (obj.visible === false) return null;
  obj.updateMatrixWorld(true);
  const e = obj.matrixWorld.elements;
  let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
  for (const lx of [x0, x1]) for (const ly of [y0, y1]) for (const lz of [z0, z1]) {
    const wx = e[0] * lx + e[4] * ly + e[8] * lz + e[12];
    const wy = e[1] * lx + e[5] * ly + e[9] * lz + e[13];
    const wz = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
    const p = project(wx, wy, wz);
    if (p.x < ax) ax = p.x; if (p.x > bx) bx = p.x; if (p.y < ay) ay = p.y; if (p.y > by) by = p.y;
  }
  return { x0: ax, y0: ay, x1: bx, y1: by };
}
// =============================================================
// v26: 스테이지 오버레이 겹침 방지 레이아웃 (전용 레인)
//  · 이번 프레임에 그려진/예약된 모든 UI 사각형(캔버스 px)을 G.occ 에 쌓고,
//    압력 바·안내 칩·라벨처럼 "움직일 수 있는" 요소가 먼저 놓인 것과 겹치지 않는 자리를 골라 들어간다.
//  · 고정 DOM HUD(콤보·강불·피버·돌풍·소화기·경쟁 트럭) · 3D 사인(메뉴판/OPEN) · DOM 슬롯(토핑 줄·속 듬뿍) · 꾸미기 배너가 1순위 예약이다.
// =============================================================
function occClear() { G.occ = []; G.altTopRow = null; }
function occPush(x, y, w, h, id) {
  if (x == null || y == null || !(w > 0) || !(h > 0)) return;
  (G.occ || (G.occ = [])).push({ x0: +x, y0: +y, x1: +(x + w), y1: +(y + h), id: id || '' });
}
function occHitRect(x, y, w, h, pad, skipId) {
  const p = pad || 0, x0 = x - p, y0 = y - p, x1 = x + w + p, y1 = y + h + p;
  for (const a of (G.occ || [])) {
    if (skipId && a.id === skipId) continue;
    if (!(x1 <= a.x0 || a.x1 <= x0 || y1 <= a.y0 || a.y1 <= y0)) return true;
  }
  return false;
}
function domBoxCanvas(el) {
  if (!el || !G.cv || !G.W || !G.H) return null;
  try {
    const cs = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
    if (el.hidden || (cs && (cs.display === 'none' || cs.visibility === 'hidden'))) return null;
    const r = el.getBoundingClientRect(), rc = G.cv.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || !rc.width || !rc.height) return null;
    const kx = G.W / rc.width, ky = G.H / rc.height;
    return { x: (r.left - rc.left) * kx, y: (r.top - rc.top) * ky, w: r.width * kx, h: r.height * ky };
  } catch (e) { return null; }
}
function domBoxById(id) { return (typeof document !== 'undefined') ? domBoxCanvas(document.getElementById(id)) : null; }
export function domBoxDebug(id) { const el = typeof document !== 'undefined' ? document.getElementById(id) : null; return { box: domBoxById(id), hidden: el ? el.hidden : null, disp: el ? getComputedStyle(el).display : null, rect: el ? (() => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })() : null, cv: !!G.cv, W: G.W, H: G.H }; }
// 사인(메뉴판·OPEN 네온)의 현재 화면 사각형 — 세로 빌보드/옆벽 배치 모두 실제 월드 행렬로 투영
function signBoxes() {
  const out = [];
  try {
    const Wd = G.three.ready ? G.three.world : null; if (!Wd) return out;
    const I = INTERIOR;
    const mw = I.menuL.x1 - I.menuL.x0 + 0.05, mh = I.menuL.y1 - I.menuL.y0 + 0.05;
    const nw = I.neonR.x1 - I.neonR.x0, nh = I.neonR.y1 - I.neonR.y0;
    const mLamp = !(Wd.interior && Wd.interior.menuLight && Wd.interior.menuLight.visible === false);
    const a = _objBoxP(Wd.interior && Wd.interior.menuL, -mw / 2, mw / 2, -mh / 2, mh / 2 + (mLamp ? 0.035 : 0), -0.014, 0.014);
    const b = _objBoxP(Wd.interior && Wd.interior.neonR, -nw / 2, nw / 2, -nh / 2, nh / 2, -0.006, 0.006);
    if (a) out.push({ x0: a.x0, y0: a.y0, x1: a.x1, y1: a.y1, id: 'signMenu' });
    if (b) out.push({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, id: 'signNeon' });
  } catch (e) {}
  return out;
}
// 쟁반 맛 배지 줄의 전용 수평 레인(스테이지 전체 폭 · 쟁반 위) — 다른 칩·배너·토핑 줄이 이 띠를 차지하지 않는다
export function trayStripLane() {
  if (!G.three.ready || !G.three.camera) return null;
  try {
    const T = LAYOUT.tray;
    const c0 = project(T.x - T.w / 2, T.topY, T.z - T.d / 2), c1 = project(T.x + T.w / 2, T.topY, T.z + T.d / 2);
    const ry0 = Math.min(c0.y, c1.y);
    if (!isFinite(ry0)) return null;
    const bh = G.W < 480 ? 16 : 15;
    const y = Math.round(clamp(ry0 - bh - 3, 2, Math.max(2, G.H - bh - 2)));
    return { x0: 0, y0: y - 1, x1: G.W, y1: y + bh + 1 };
  } catch (e) { return null; }
}
function refreshOilAvoid() {
  _avoidVer++;
  G.oilSlot = null;
  if (!G.three.ready) { G.avoid = []; return; }
  const B = LAYOUT.bench, Tr = LAYOUT.tray, St = LAYOUT.staff;
  const list = [];
  const add = (r, pad) => {
    if (!r) return;
    const p = pad === undefined ? 2 : pad;
    list.push({ x0: r.x0 - p, y0: r.y0 - p, x1: r.x1 + p, y1: r.y1 + p });
  };
  const rectOfBox = (r, pad) => {
    if (!r) return null;
    const p = pad === undefined ? 2 : pad;
    return { x0: r.x - p, y0: r.y - p, x1: r.x + r.w + p, y1: r.y + r.h + p };
  };
  if (G.content) list.push(rectOfBox(G.content, 2));
  if (G.plate) list.push(rectOfBox(G.plate, 0));
  add(_boxP(B.board.x - B.board.w / 2 - 0.035, B.board.x + B.board.w / 2 + 0.035, 0.92, 1.16, B.board.z - B.board.d / 2 - 0.035, B.board.z + B.board.d / 2 + 0.035), 3);
  add(_boxP(B.oil.x - 0.050, B.oil.x + 0.050, 0.92, 1.20, B.oil.z - 0.050, B.oil.z + 0.050), 1);
  add(_boxP(B.trash.x - 0.12, B.trash.x + 0.12, 0.92, 1.20, B.trash.z - 0.12, B.trash.z + 0.12), 3);
  add(_boxP(B.bowl.x - B.bowl.r, B.bowl.x + B.bowl.r, 0.92, 1.05, B.bowl.z - B.bowl.r, B.bowl.z + B.bowl.r), 2);   // v34: 속재료 그릇
  add(_boxP(B.cinna.x - 0.050, B.cinna.x + 0.050, 0.92, 1.170, B.cinna.z - 0.050, B.cinna.z + 0.050), 1);   // v31: 🧂 시나몬 병 도구
  add(_boxP(Tr.x - Tr.w / 2, Tr.x + Tr.w / 2, Tr.y, Tr.topY + 0.06, Tr.z - Tr.d / 2, Tr.z + Tr.d / 2), 2);
  for (let i = 0; i < 3; i++) add(_boxP(LAYOUT.custX[i] - 0.21, LAYOUT.custX[i] + 0.21, LAYOUT.groundY + 1.22, LAYOUT.groundY + 1.72, LAYOUT.custZ - 0.14, LAYOUT.custZ + 0.14), 2);
  add(_boxP(St.x - 0.20, St.x + 0.20, 1.10, 1.72, St.z - 0.14, St.z + 0.14), 2);
  add(_boxP(B.ext.x - 0.09, B.ext.x + 0.09, B.ext.y - 0.2, B.ext.y + 0.27, B.ext.z - 0.06, B.ext.z + 0.12), 2);
  // 2D 소화기 버튼(#extBtn) — 스테이지 안에 떠 있는 UI 사각형
  try {
    const el = typeof document !== 'undefined' ? document.getElementById('extBtn') : null;
    const rc = G.cv ? G.cv.getBoundingClientRect() : null;
    if (el && rc && rc.width > 0 && rc.height > 0) {
      const r = el.getBoundingClientRect();
      const cs = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
      if (r.width > 0 && r.height > 0 && (!cs || (cs.display !== 'none' && cs.visibility !== 'hidden'))) {
        const kx = G.W / rc.width, ky = G.H / rc.height;
        list.push({ x0: (r.left - rc.left) * kx - 3, y0: (r.top - rc.top) * ky - 3, x1: (r.right - rc.left) * kx + 3, y1: (r.bottom - rc.top) * ky + 3 });
      }
    }
  } catch (e) {}
  // 메뉴판 · '호떡 OPEN' 네온 (실제 월드 행렬 — 세로 빌보드/옆벽 배치 모두 반영)
  try {
    const Wd = G.three.world, I = INTERIOR;
    const mw = I.menuL.x1 - I.menuL.x0 + 0.05, mh = I.menuL.y1 - I.menuL.y0 + 0.05;
    const nw = I.neonR.x1 - I.neonR.x0, nh = I.neonR.y1 - I.neonR.y0;
    const mLamp = !(Wd.interior && Wd.interior.menuLight && Wd.interior.menuLight.visible === false);
    add(_objBoxP(Wd.interior && Wd.interior.menuL, -mw / 2, mw / 2, -mh / 2, mh / 2 + (mLamp ? 0.035 : 0), -0.014, 0.014), 2);
    add(_objBoxP(Wd.interior && Wd.interior.neonR, -nw / 2, nw / 2, -nh / 2, nh / 2, -0.006, 0.006), 2);
  } catch (e) {}
  G.avoid = list;
}
// 화면 안 빈 자리 찾기 — 모서리(오른쪽 아래 → 왼쪽 아래 → 오른쪽 위 → 왼쪽 위) 우선, 모자라면 3px 격자 탐색
export function oilSlot(candidates) {
  const W = G.W, H = G.H, avoid = G.avoid || [];
  const hit = (x, y, bw, bh) => {
    const r = { x0: x, y0: y, x1: x + bw, y1: y + bh };
    for (const a of avoid) if (!(r.x1 <= a.x0 || a.x1 <= r.x0 || r.y1 <= a.y0 || a.y1 <= r.y0)) return true;
    return false;
  };
  for (const [bw, bh] of candidates) {
    const m = 5;
    const key = W + 'x' + H + ':' + bw + 'x' + bh + ':' + _avoidVer;
    if (G.oilSlot && G.oilSlot.key === key) return G.oilSlot;
    const corners = [[W - bw - m, H - bh - m], [m, H - bh - m], [W - bw - m, m + 4], [m, m + 4]];
    let out = null;
    for (const [x, y] of corners) {
      if (x >= 2 && y >= 2 && x + bw <= W - 2 && y + bh <= H - 2 && !hit(x, y, bw, bh)) { out = { key, x: Math.round(x), y: Math.round(y), how: 'corner', bw, bh }; break; }
    }
    if (!out) {
      outer: for (let y = H - bh - m; y >= m; y -= 3) for (let x = W - bw - m; x >= m; x -= 3) {
        if (!hit(x, y, bw, bh)) { out = { key, x, y, how: 'scan', bw, bh }; break outer; }
      }
    }
    if (out) { G.oilSlot = out; return out; }
  }
  const [bw, bh] = candidates[candidates.length - 1];
  return { key: 'fallback', x: Math.round(W - bw - 5), y: Math.round(H - bh - 5), how: 'fallback', bw, bh };
}
function pickOilBadgeSlot(rw, rbh, gx, gy, gw, gh) {
  const W = G.W, H = G.H, avoid = G.avoid || [];
  const blocked = (x, y) => {
    const r = { x0: x, y0: y, x1: x + rw, y1: y + rbh };
    if (r.x0 < 1 || r.y0 < 1 || r.x1 > W - 1 || r.y1 > H - 1) return true;
    if (!(r.x1 <= gx + 0.5 || gx + gw <= r.x0 + 0.5 || r.y1 <= gy + 0.5 || gy + gh <= r.y0 + 0.5)) return true;
    for (const a of avoid) if (!(r.x1 <= a.x0 || a.x1 <= r.x0 || r.y1 <= a.y0 || a.y1 <= r.y0)) return true;
    for (const a of (G.occ || [])) if (!(r.x1 <= a.x0 || a.x1 <= r.x0 || r.y1 <= a.y0 || a.y1 <= r.y0)) return true;   // v26: 먼저 놓인 HUD 와도 비겹침
    return false;
  };
  const cands = [
    [gx + gw - rw, gy - rbh - 4], [gx, gy - rbh - 4], [gx + Math.round((gw - rw) / 2), gy - rbh - 4],
    [gx + gw - rw, gy - rbh], [gx, gy - rbh], [gx + Math.round((gw - rw) / 2), gy - rbh],
    [gx + gw - rw, gy + gh + 4], [gx, gy + gh + 4],
    [gx + gw + 4, gy + Math.round((gh - rbh) / 2)], [gx - rw - 4, gy + Math.round((gh - rbh) / 2)],
  ];
  for (const [x, y] of cands) if (!blocked(x, y)) return { x: Math.round(x), y: Math.round(y) };
  // v31: 빈 자리가 없으면(세로 좁은 화면) 게이지 바 위에 그대로 겹쳐 그린다 — 바의 '🛢 기름 N%' 글자는 '🛢 기름 보충!'으로 대체된다
  const ox = Math.round(Math.max(2, Math.min(W - rw - 2, gx + Math.round((gw - rw) / 2))));
  const oy = Math.round(Math.max(2, Math.min(H - rbh - 2, gy + Math.round((gh - rbh) / 2))));
  return { x: ox, y: oy, over: true };
}

// =============================================================
// v24: 평판·업그레이드 연동 트럭 꾸미기 배치 · 스테이지 HUD(토핑 버튼) 자리 잡기
//  · refreshOilAvoid(도마·반죽·기름병·쓰레기통·철판·쟁반·손님·알바·사인·소화기) 뒤에
//    '🏆 맛집 인증' 배너(레벨 2+)와 토핑 버튼 줄을 빈 자리에 놓고, 둘 다 G.avoid 에 넣어 기름 게이지가 피하게 한다.
// =============================================================
function currentDecorState() {
  const rep = S.sim ? (S.sim.rep || 0) : 0;
  const upg = (S.mode === 'sim' ? S.upg : ((S.sim && S.sim.upg) || S.upg)) || {};
  // v29: 장비 다단계(plate·press·tray Lv.1~3) + 신메뉴 6종까지 업그레이드 단계 합산
  const upgCount = ['plate', 'press', 'oil', 'tray', 'sweet', 'choco', 'icecream', 'stove', 'neon', 'stand', 'double', 'autooil'].reduce((n, k) => n + upgLv(upg, k), 0);
  const stars = starsOf(rep);
  const level = decorLevelOf(rep, upgCount);
  return { rep, upgCount, stars: +stars.toFixed(2), level, lights: decorLightsOf(level), hearts: regularHeartsOf(rep) };
}
function _decorPropRects() {
  const I = INTERIOR, out = [];
  const push = (r) => { if (r && r.x1 > r.x0 && r.y1 > r.y0 && r.x1 > 0 && r.y1 > 0 && r.x0 < G.W && r.y0 < G.H) out.push(r); };
  const B = LAYOUT.bench, St = LAYOUT.staff;
  push(_boxP(I.hood.x0, I.hood.x1, I.hood.lipY0, I.hood.lipY1, I.hood.lipZ - 0.03, I.hood.lipZ + 0.06));
  push(_boxP(B.cinna.x - 0.050, B.cinna.x + 0.050, 0.92, 1.170, B.cinna.z - 0.050, B.cinna.z + 0.050));   // v31: 🧂 시나몬 병
  push(_boxP(I.shelfL.x0, I.shelfL.x1, I.shelfL.y, I.shelfL.y + 0.20, I.shelfL.z0, I.shelfL.z1));
  for (const p of I.propsR) push(_boxP(p.x0, p.x1, p.y0, p.y1, p.z0, p.z1));
  for (const p of I.propsL) push(_boxP(p.x0, p.x1, p.y0, p.y1, p.z0, p.z1));
  push(_boxP(St.x - 0.20, St.x + 0.20, 1.10, 1.72, St.z - 0.14, St.z + 0.14));
  for (let i = 0; i < 3; i++) push(_boxP(LAYOUT.custX[i] - 0.21, LAYOUT.custX[i] + 0.21, LAYOUT.groundY + 1.22, LAYOUT.groundY + 1.72, LAYOUT.custZ - 0.14, LAYOUT.custZ + 0.14));
  return out;
}
function _decorBlockers(skipBase) {
  // 배너·HUD 자리 탐색 전용 차단 사각형 — critical + 사인 + 소화기 버튼 + 소품.
  // G.avoid 의 G.plate(무쇠 철판 전체 바운딩 박스 — 화면 아래 눈금 대부분을 덮는 과보수 상자)는 뺀다.
  // skipBase=true 면 철판(content)과 도마(board) 본체는 빼고 주변 소품·손님·사인·버튼만 차단한다(도마 위 '✨ 속 듬뿍' 버튼용).
  const B = LAYOUT.bench, Tr = LAYOUT.tray, St = LAYOUT.staff, I = INTERIOR, Wd = G.three.world;
  const list = [];
  const add = (r, pad) => { if (!r) return; const p = pad === undefined ? 2 : pad; const q = { x0: r.x0 - p, y0: r.y0 - p, x1: r.x1 + p, y1: r.y1 + p }; if (q.x1 > 0 && q.y1 > 0 && q.x0 < G.W && q.y0 < G.H) list.push(q); };
  if (!skipBase) {
    add(_boxP(CW.x0, CW.x1, LAYOUT.plateY, LAYOUT.plateY + 0.02, CW.z0, CW.z1), 2);
    add(_boxP(B.board.x - B.board.w / 2 - 0.035, B.board.x + B.board.w / 2 + 0.035, 0.92, 1.16, B.board.z - B.board.d / 2 - 0.035, B.board.z + B.board.d / 2 + 0.035), 3);
  }
  add(_boxP(B.oil.x - 0.050, B.oil.x + 0.050, 0.92, 1.20, B.oil.z - 0.050, B.oil.z + 0.050), 1);
  add(_boxP(B.trash.x - 0.12, B.trash.x + 0.12, 0.92, 1.20, B.trash.z - 0.12, B.trash.z + 0.12), 3);
  add(_boxP(B.bowl.x - B.bowl.r, B.bowl.x + B.bowl.r, 0.92, 1.05, B.bowl.z - B.bowl.r, B.bowl.z + B.bowl.r), 2);   // v34: 속재료 그릇
  add(_boxP(B.cinna.x - 0.050, B.cinna.x + 0.050, 0.92, 1.170, B.cinna.z - 0.050, B.cinna.z + 0.050), 1);   // v31: 🧂 시나몬 병 도구
  add(_boxP(Tr.x - Tr.w / 2, Tr.x + Tr.w / 2, Tr.y, Tr.topY + 0.06, Tr.z - Tr.d / 2, Tr.z + Tr.d / 2), 2);
  for (let i = 0; i < 3; i++) add(_boxP(LAYOUT.custX[i] - 0.21, LAYOUT.custX[i] + 0.21, LAYOUT.groundY + 1.22, LAYOUT.groundY + 1.72, LAYOUT.custZ - 0.14, LAYOUT.custZ + 0.14), 2);
  add(_boxP(St.x - 0.20, St.x + 0.20, 1.10, 1.72, St.z - 0.14, St.z + 0.14), 2);
  add(_boxP(B.ext.x - 0.09, B.ext.x + 0.09, B.ext.y - 0.2, B.ext.y + 0.27, B.ext.z - 0.06, B.ext.z + 0.12), 2);
  // 2D 소화기 버튼(#extBtn)
  try {
    const el = typeof document !== 'undefined' ? document.getElementById('extBtn') : null;
    const rc = G.cv ? G.cv.getBoundingClientRect() : null;
    if (el && rc && rc.width > 0 && rc.height > 0) {
      const r = el.getBoundingClientRect();
      const cs = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
      if (r.width > 0 && r.height > 0 && (!cs || (cs.display !== 'none' && cs.visibility !== 'hidden'))) {
        const kx = G.W / rc.width, ky = G.H / rc.height;
        add({ x0: (r.left - rc.left) * kx, y0: (r.top - rc.top) * ky, x1: (r.right - rc.left) * kx, y1: (r.bottom - rc.top) * ky }, 3);
      }
    }
  } catch (e) {}
  // 메뉴판 · OPEN 네온
  try {
    const mw = I.menuL.x1 - I.menuL.x0 + 0.05, mh = I.menuL.y1 - I.menuL.y0 + 0.05;
    const nw = I.neonR.x1 - I.neonR.x0, nh = I.neonR.y1 - I.neonR.y0;
    add(_objBoxP(Wd.interior && Wd.interior.menuL, -mw / 2, mw / 2, -mh / 2, mh / 2 + 0.035, -0.014, 0.014), 2);
    add(_objBoxP(Wd.interior && Wd.interior.neonR, -nw / 2, nw / 2, -nh / 2, nh / 2, -0.006, 0.006), 2);
  } catch (e) {}
  for (const r of _decorPropRects()) add(r, 2);
  // v26: 쟁반 맛 배지 줄의 전용 수평 레인 — 배너·안내 칩이 차지하지 않는다
  { const tl = trayStripLane(); if (tl) list.push(tl); }
  // v31: 세로에서는 기름 게이지의 오른쪽 아래 모서리 자리를 배너가 차지하지 않는다(기능 HUD 우선)
  if (G.forcePortraitSigns) list.push({ x0: G.W - 77 - 5 - 3, y0: G.H - 24 - 5 - 3, x1: G.W - 1, y1: G.H - 1 });
  // 피버 배너(DOM, 상단 가운데) 예약대 — 배너가 그 자리를 피하도록
  if (G.forcePortraitSigns) add({ x0: G.W * 0.5 - 120, y0: 44, x1: G.W * 0.5 + 120, y1: 75 }, 0);
  else add({ x0: G.W * 0.5 - 120, y0: 26, x1: G.W * 0.5 + 120, y1: 55 }, 0);
  return list;
}
function _slotFree(x, y, w, h, blockers) {
  for (const a of blockers) if (!(x + w <= a.x0 || a.x1 <= x || y + h <= a.y0 || a.y1 <= y)) return false;
  return true;
}
function applyDecorLayout() {
  const Wd = G.three.ready ? G.three.world : null;
  const D = Wd && Wd.decor;
  const W = G.W, H = G.H, cam = G.three.camera;
  const st = currentDecorState();
  G.decor = Object.assign({}, st, { bannerVisible: st.level >= 2 });
  G.decorBanner = null;
  if (!D) return;
  D.level = st.level;
  // 배너 숨김 상태에선 레이아웃을 계산하지 않고(avoid 미포함) — 기존 기름 게이지 배치를 건드리지 않는다
  if (st.level < 2) { D.banner.visible = false; return; }
  D.banner.visible = true;
  const blockers = _decorBlockers();
  // 후보 크기 (가로:세로 = 3.4 고정)
  const aspect = 3.4;
  const sizes = G.forcePortraitSigns ? [[82, 24], [70, 21], [58, 17], [54, 16]]
    : (W >= 800 ? [[120, 35], [96, 28], [82, 24]] : [[96, 28], [82, 24], [70, 21]]);
  let found = null;
  if (G.forcePortraitSigns) {
    // 세로: ① 손님 머리 아래 · 쟁반 위의 빈 띠(사인·소화기 사이)를 가장 큰 사이즈부터 먼저 시도
    //      ② 띠에 안 들어가면 나머지 화면 영역을 큰 사이즈부터 스캔(폴백)
    let bandTop = 0;
    for (let i = 0; i < 3; i++) {
      const cb = _boxP(LAYOUT.custX[i] - 0.21, LAYOUT.custX[i] + 0.21, LAYOUT.groundY + 1.22, LAYOUT.groundY + 1.72, LAYOUT.custZ - 0.14, LAYOUT.custZ + 0.14);
      if (cb && cb.y1 > bandTop) bandTop = cb.y1;
    }
    const y0 = Math.round(bandTop + 3);
    const x0 = Math.max(4, Math.round(G.avoid.reduce((mx, a) => (a.x1 < W * 0.35 && a.y0 < y0 && a.y1 > y0 ? Math.max(mx, a.x1) : mx), 4)) + 1);
    for (const [bw, bh] of sizes) {
      const yMax = Math.min(H - 4 - bh, y0 + 38);
      for (let y = y0; y <= yMax && !found; y += 2) {
        for (let x = x0; x + bw <= W - 4; x += 2) {
          if (_slotFree(x, y, bw, bh, blockers)) { found = { x, y, w: bw, h: bh }; break; }
        }
      }
      if (found) break;
    }
    if (!found) {
      for (const [bw, bh] of sizes) {
        for (let y = y0 + 40; y + bh <= H - 4 && !found; y += 2) {
          for (let x = 4; x + bw <= W - 4; x += 2) {
            if (_slotFree(x, y, bw, bh, blockers)) { found = { x, y, w: bw, h: bh }; break; }
          }
        }
        if (found) break;
      }
    }
  } else if (W >= 800) {
    // 데스크톱: 철판 아래 오른쪽 빈 자리 우선
    const yStart = Math.round((G.content ? (G.content.y + G.content.h) : H * 0.5) + 8);
    for (const [bw, bh] of sizes) {
      for (let y = yStart; y + bh <= H - 4 && !found; y += 2) {
        for (let x = W - bw - 6; x >= 4; x -= 4) {
          if (_slotFree(x, y, bw, bh, blockers)) { found = { x, y, w: bw, h: bh }; break; }
        }
      }
      if (found) break;
    }
  } else {
    // 폰 가로: 철판 아래 왼쪽 빈 띠 우선
    const yStart = Math.round((G.content ? (G.content.y + G.content.h) : H * 0.5) + 6);
    for (const [bw, bh] of sizes) {
      for (let y = yStart; y + bh <= H - 4 && !found; y += 2) {
        for (let x = 4; x + bw <= W - 4; x += 4) {
          if (_slotFree(x, y, bw, bh, blockers)) { found = { x, y, w: bw, h: bh }; break; }
        }
      }
      if (found) break;
    }
  }
  if (!found) found = { x: 4, y: Math.max(4, H - 32), w: Math.min(70, W - 8), h: Math.min(21, Math.round((W - 8) / aspect)) };
  found.h = +(found.w / aspect).toFixed(1);
  // 화면 사각형 → 카메라 빌보드 월드 배치 (사인과 같은 방식)
  //  · 깊이 D 는 배너가 카운터·작업대 속으로 가라앉지 않도록 화면 y에 맞춰 조절한다(월드 y ≥ 1.38m):
  //    데스크톱·폰 가로의 낮은 위치는 D ≈ 1.0 (카운터 위 앞쪽), 세로의 높은 띠는 D = 2.25 (창문 앞).
  const focal = (H / 2) / Math.tan((cam.fov * Math.PI / 180) / 2);
  const e = cam.matrixWorld.elements;
  const rx = e[0], ry = e[1], rz = e[2], ux = e[4], uy = e[5], uz = e[6], fx = -e[8], fy = -e[9], fz = -e[10];
  const cx = found.x + found.w / 2, cy = found.y + found.h / 2;
  const kY = uy * (H / 2 - cy) / focal + fy;
  let Dp = 2.25;
  if (kY < -0.05) Dp = clamp((1.38 - cam.position.y) / kY, 0.75, 2.25);
  const xc = (cx - W / 2) * Dp / focal, yc = (H / 2 - cy) * Dp / focal;
  D.banner.position.set(cam.position.x + rx * xc + ux * yc + fx * Dp, cam.position.y + ry * xc + uy * yc + fy * Dp, cam.position.z + rz * xc + uz * yc + fz * Dp);
  D.banner.quaternion.copy(cam.quaternion);
  const ws = found.w * Dp / focal;
  D.banner.scale.set(ws, ws, 1);
  D.banner.updateMatrixWorld(true);
  G.decorBanner = found;
  G.decorBannerWorld = { x: +D.banner.position.x.toFixed(3), y: +D.banner.position.y.toFixed(3), z: +D.banner.position.z.toFixed(3), depth: +Dp.toFixed(2) };
  G.decor.bannerVisible = true;
  G.avoid = G.avoid.concat([{ x0: found.x - 2, y0: found.y - 2, x1: found.x + found.w + 2, y1: found.y + found.h + 2 }]);
}
function placeTopRow() {
  // v27: 특제 토핑 버튼(#topRow)은 3D 스테이지 밖 내 쪽 조리 바(#cookBar)로 이동 — 손님 얼굴을 가리지 않도록
  //      스테이지 HUD 슬롯(G.hudSlots.topRow / altTopRow)을 더 이상 잡지 않는다(기존 참조는 null 로 호환).
  G.hudSlots = Object.assign(G.hudSlots || {}, { topRow: null });
  G.altTopRow = null;
}
// v25: 도마 2단계(속 넣음)에서 '✨ 속 듬뿍' 버튼 자리 — 도마 바로 위/옆 빈 자리를 골라 배치(다른 HUD·소품 비겹침)
function placeExtraFill() {
  const sh = S.bench && S.bench.shape;
  const show = S.phase === 'play' && !!sh && sh.step === 2 && !sh.extra;
  if (!show) { G.hudSlots = Object.assign(G.hudSlots || {}, { extraFill: null }); return; }
  const W = G.W, H = G.H;
  const bh = 24;
  const B = LAYOUT.bench;
  const br = _boxP(B.board.x - B.board.w / 2 - 0.035, B.board.x + B.board.w / 2 + 0.035, 0.92, 1.16, B.board.z - B.board.d / 2 - 0.035, B.board.z + B.board.d / 2 + 0.035);
  const bcx = br ? Math.round((br.x0 + br.x1) / 2) : Math.round(W / 2);
  // 도마 본체·철판(content)은 일부러 가리지 않고(도마 위 빨리 넣기 버튼) 주변 소품·기름병·쓰레기통·상단 HUD 는 피한다
  const blockers = _decorBlockers(true);
  const tr = G.hudSlots && G.hudSlots.topRow; if (tr) blockers.push({ x0: tr.x - 2, y0: tr.y - 2, x1: tr.x + tr.w + 2, y1: tr.y + tr.h + 2 });
  const bn = G.decorBanner; if (bn) blockers.push({ x0: bn.x - 2, y0: bn.y - 2, x1: bn.x + bn.w + 2, y1: bn.y + bn.h + 2 });
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const yTop = br ? Math.round(br.y0 + 3) : 8;
  const yBot = br ? Math.round(br.y1 - bh - 3) : 8;
  const cands = [];
  for (const bw of [108, 96, 88]) {
    const ww = Math.min(bw, W - 8);
    for (const dy of [0, -6, 6, -12, 12]) {
      for (let dx = 0; dx <= 64; dx += 4) {
        cands.push({ x: bcx - ww / 2 + dx, y: yTop + dy, w: ww });
        if (dx) cands.push({ x: bcx - ww / 2 - dx, y: yTop + dy, w: ww });
      }
    }
    for (let dx = 0; dx <= 48; dx += 8) {
      cands.push({ x: bcx - ww / 2 + dx, y: yBot, w: ww });
      if (dx) cands.push({ x: bcx - ww / 2 - dx, y: yBot, w: ww });
    }
  }
  cands.push({ x: Math.round((W - 108) / 2), y: 32, w: 108 }, { x: 4, y: Math.round(H - bh - 4), w: 108 });
  let found = null;
  for (const c of cands) {
    const x = cl(Math.round(c.x), 4, Math.max(4, W - c.w - 4)), y = cl(Math.round(c.y), 4, Math.max(4, H - bh - 4));
    if (_slotFree(x, y, c.w, bh, blockers)) { found = { x, y, w: c.w, h: bh }; break; }
  }
  if (!found) { const c = cands[0] || { x: 4, y: 4, w: 108 }; found = { x: cl(Math.round(c.x), 4, Math.max(4, W - c.w - 4)), y: cl(Math.round(c.y), 4, Math.max(4, H - bh - 4)), w: c.w, h: bh }; }
  G.hudSlots = Object.assign(G.hudSlots || {}, { extraFill: found });
  G.avoid = G.avoid.concat([{ x0: found.x - 2, y0: found.y - 2, x1: found.x + found.w + 2, y1: found.y + found.h + 2 }]);
}
export function hudLayoutInfo() {
  const b = _decorBlockers();
  return { W: G.W, H: G.H, topRow: G.hudSlots && G.hudSlots.topRow, extraFill: G.hudSlots && G.hudSlots.extraFill, banner: G.decorBanner, decor: G.decor, blockers: b.map((r) => ({ x0: Math.round(r.x0), y0: Math.round(r.y0), x1: Math.round(r.x1), y1: Math.round(r.y1) })), avoid: (G.avoid || []).map((r) => ({ x0: Math.round(r.x0), y0: Math.round(r.y0), x1: Math.round(r.x1), y1: Math.round(r.y1) })) };
}
export function refreshOverlayLayout() {
  refreshOilAvoid();
  applyDecorLayout();
  placeTopRow();
  placeExtraFill();
  G.oilSlot = null;
}

// ---------------------------------------------------------------
// 투영 헬퍼 (world → canvas-local CSS px)
// ---------------------------------------------------------------
function project(x, y, z) {
  const cam = G.three.camera;
  _v.set(x, y, z).project(cam);
  return { x: (_v.x * 0.5 + 0.5) * G.W, y: (-_v.y * 0.5 + 0.5) * G.H, z: _v.z };
}
function projectBox(x0, x1, z0, z1, y) {
  const pts = [project(x0, y, z0), project(x1, y, z0), project(x0, y, z1), project(x1, y, z1)];
  let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
  for (const p of pts) { ax = Math.min(ax, p.x); ay = Math.min(ay, p.y); bx = Math.max(bx, p.x); by = Math.max(by, p.y); }
  return { x0: ax, y0: ay, x1: bx, y1: by };
}
export function canvasToClient(x, y) {
  const rc = G.cv ? G.cv.getBoundingClientRect() : { left: 0, top: 0, width: G.W, height: G.H };
  return { x: rc.left + x * (rc.width / (G.W || rc.width || 1)), y: rc.top + y * (rc.height / (G.H || rc.height || 1)) };
}
export function clientToCanvas(cx, cy) {
  const rc = G.cv ? G.cv.getBoundingClientRect() : { left: 0, top: 0, width: G.W, height: G.H };
  return { x: (cx - rc.left) * (G.W / (rc.width || G.W || 1)), y: (cy - rc.top) * (G.H / (rc.height || G.H || 1)) };
}
export function plateGeom() {
  if (!G.itemRWorld) return null;
  const ar = CWID / CDEP;
  return { ar, rn: G.itemRWorld / CDEP, centerRn: G.zoneWorld.r / CDEP };
}
export function normToPx(nx, ny) { return project(wx(nx), LAYOUT.plateY, wz(ny)); }
export function normCenter(nx, ny) { const p = normToPx(nx, ny); return canvasToClient(p.x, p.y); }
export function plateCenter() { const p = normToPx(0.5, 0.5); return canvasToClient(p.x, p.y); }
export function oilPixel() { return normToPx(0.5, 0.5); }

// 포인터(캔버스 px) → Raycaster → THREE.Plane(철판 윗면) 교차
function rayAt(cssX, cssY) {
  const rc = G.cv.getBoundingClientRect();
  const cx = rc.left + cssX * (rc.width / (G.W || 1));
  const cy = rc.top + cssY * (rc.height / (G.H || 1));
  const nx = ((cx - rc.left) / (rc.width || 1)) * 2 - 1;
  const ny = -((cy - rc.top) / (rc.height || 1)) * 2 + 1;
  _ray.setFromCamera({ x: nx, y: ny }, G.three.camera);
  return _ray.ray;
}
export function pxToNorm(px, py) {
  if (!G.three.ready) return { x: 0.5, y: 0.5 };
  const r = rayAt(px, py);
  const hit = r.intersectPlane(_plane, _pt);
  if (!hit) return { x: 0.5, y: 0.5 };
  return { x: (_pt.x - CW.x0) / CWID, y: (_pt.z - CW.z0) / CDEP };
}
export function hitPlate(cssX, cssY) {
  if (!G.three.ready) return false;
  const r = rayAt(cssX, cssY);
  if (!r.intersectPlane(_plane, _pt)) return false;
  const m = 0.025;
  return _pt.x >= CW.x0 - m && _pt.x <= CW.x1 + m && _pt.z >= CW.z0 - m && _pt.z <= CW.z1 + m;
}

// ---------------------------------------------------------------
// 반죽 크기 · 두께 (v6 규칙 그대로 + v7 실시간 압력 유지)
// ---------------------------------------------------------------
// v25: 누르개 압착 퍼짐 — 누르는 압력 q 만큼 반지름이 넓어지고 두께가 얇아진다(0.86+0.30q · 0.40−0.36q)
//   · 압착이 끝난 뒤에도 그 압력(pressQ)만큼 눌린 넓이·납작함을 3D 형태에 유지한다(q=0.70 → 1.07 · 0.15)
function footprintOf(it) {
  if (it.stage === 'reserved') return 0.82;
  if (it.stage === 'burnt') return 0.93;
  const q = clamp(it.pressQ || 0, 0, 1);
  if (it.stage === 'press') return 0.86 + PRESS_SPREAD_R * q;
  if (it.round === 0) return 0.86;
  // 압착 후 유지 — 한번 눌려 납작해진 압착 호떡(완벽·과압·터짐)은 1.07r · 0.15r 로 퍼진 형태를 굽는 동안 계속 유지한다
  // (덜 눌림 light 는 누른 압력 q 만큼만 퍼진 두툼한 형태)
  if (it.pressDone === 'light') return 0.86 + PRESS_SPREAD_R * q;
  return 1.07;
}
function thicknessOf(it) {
  const q = clamp(it.pressQ || 0, 0, 1);
  if (it.stage === 'press') return 0.40 - PRESS_FLAT_T * q;
  if (it.round === 0) return 0.40;
  if (it.pressDone === 'light') return 0.40 - PRESS_FLAT_T * q;
  return 0.15;
}
export function visualRadiusOf(it) { return G.itemR * footprintOf(it); }
export function thicknessPxOf(it) { return G.itemR * thicknessOf(it); }

function itemProj(it) {
  const foot = footprintOf(it), thick = thicknessOf(it);
  const h = G.itemRWorld * thick * 0.9;
  const c = project(wx(it.x), LAYOUT.plateY + h * 0.9, wz(it.y));
  const c2 = project(wx(it.x) + G.itemRWorld * foot, LAYOUT.plateY + h * 0.9, wz(it.y));
  return { x: c.x, y: c.y, z: c.z, r: Math.max(6, Math.abs(c2.x - c.x)) };
}
export function itemPx(it) {
  const p = itemProj(it);
  return { x: p.x, y: p.y, r: G.itemR };   // r = 기본 반지름(표시 배율은 visualRadiusOf 로)
}
export function itemCenter(id) {
  const it = S.items.find((x) => x.id === id);
  if (!it) return null;
  const p = itemProj(it);
  return canvasToClient(p.x, p.y);
}
export function hitItem(cssX, cssY) {
  // v10: 호떡이 밀집했을 때 오터치 완화 —
  //  · 화면에 투영된 타원(가로 r×1.20 · 세로 r×0.92) 안에서만 판정하고 가장 가까운 중심을 우선
  //  · 같은 거리대라면 누름(press)·탄(burnt)·얼음/연기처럼 '지금 처리할' 상태를 살짝 우선한다
  const now = S.now || performance.now();
  let best = -1, bs = Infinity;
  for (const it of S.items) {
    const p = itemProj(it);
    const rx = Math.max(8, p.r * 1.20), ry = Math.max(7, p.r * 0.92);
    const nd = Math.hypot((cssX - p.x) / rx, (cssY - p.y) / ry);
    if (nd > 1) continue;
    let prio = 0;
    if (it.stage === 'burnt') prio = 0.20;
    else if (it.stage === 'press') prio = 0.14;
    else if (it.frozenUntil > now || it.smokeUntil > now) prio = 0.12;
    const score = nd - prio;
    if (score < bs) { bs = score; best = it.id; }
  }
  return best;
}
// v10: 테스트/디버그 — 밀집 상황에서 각 호떡의 정규화 타원 거리와 선택 결과
export function hitItemDetail(cssX, cssY) {
  const now = S.now || performance.now();
  const list = S.items.map((it) => {
    const p = itemProj(it);
    const rx = Math.max(8, p.r * 1.20), ry = Math.max(7, p.r * 0.92);
    const nd = Math.hypot((cssX - p.x) / rx, (cssY - p.y) / ry);
    return { id: it.id, stage: it.stage, nd: +nd.toFixed(3), in: nd <= 1, px: +p.x.toFixed(1), py: +p.y.toFixed(1), r: +p.r.toFixed(1) };
  });
  return { best: hitItem(cssX, cssY), list, now };
}
export function itemScreenXY(id) { const p = itemCenter(id); return p; }
function benchBoxes() {
  const B = LAYOUT.bench, T = LAYOUT.tray;
  return [
    ['board', new THREE.Box3(new THREE.Vector3(B.board.x - B.board.w / 2 - 0.035, 0.92, B.board.z - B.board.d / 2 - 0.035), new THREE.Vector3(B.board.x + B.board.w / 2 + 0.035, 1.16, B.board.z + B.board.d / 2 + 0.035))],
    ['oil', new THREE.Box3(new THREE.Vector3(B.oil.x - 0.062, 0.92, B.oil.z - 0.062), new THREE.Vector3(B.oil.x + 0.062, 1.20, B.oil.z + 0.062))],
    // v34: 속재료 그릇 탭/드래그 히트박스
    ['bowl', new THREE.Box3(new THREE.Vector3(B.bowl.x - B.bowl.r, 0.92, B.bowl.z - B.bowl.r), new THREE.Vector3(B.bowl.x + B.bowl.r, 1.05, B.bowl.z + B.bowl.r))],
    // v31: 🧂 상시 시나몬 병 도구 — 탭(원터치) / 드래그 시작 히트박스
    ['cinna', new THREE.Box3(new THREE.Vector3(B.cinna.x - 0.056, 0.92, B.cinna.z - 0.056), new THREE.Vector3(B.cinna.x + 0.056, 1.18, B.cinna.z + 0.056))],
    // v11: 손님 앞 보온 쟁반(창문 앞 선반) — 탭하면 쟁반 호떡을 맞는 손님에게 서빙(또는 하단 쟁반 칸 반짝)
    ['tray', new THREE.Box3(new THREE.Vector3(T.x - T.w / 2 - 0.03, T.y - 0.02, T.z - T.d / 2 - 0.02), new THREE.Vector3(T.x + T.w / 2 + 0.03, T.y + 0.14, T.z + T.d / 2 + 0.03))],
    ['trash', new THREE.Box3(new THREE.Vector3(B.trash.x - 0.098, 0.92, B.trash.z - 0.10), new THREE.Vector3(B.trash.x + 0.098, 1.20, B.trash.z + 0.10))],
  ];
}
export function hitBench(cssX, cssY) {
  if (!G.three.ready) return null;
  const r = rayAt(cssX, cssY);
  let key = null, bt = Infinity;
  for (const [k, b] of benchBoxes()) {
    const h = r.intersectBox(b, _v2);
    if (h) { const t = h.distanceTo(r.origin); if (t < bt) { bt = t; key = k; } }
  }
  return key;
}
export function hitTrash(cssX, cssY) {
  if (!G.three.ready) return false;
  const r = rayAt(cssX, cssY);
  const B = LAYOUT.bench;
  _box.set(new THREE.Vector3(B.trash.x - 0.11, 0.92, B.trash.z - 0.12), new THREE.Vector3(B.trash.x + 0.11, 1.20, B.trash.z + 0.12));
  return !!r.intersectBox(_box, _v2);
}
export function benchCenter(key) {
  if (!G.three.ready) return null;
  const B = LAYOUT.bench;
  if (key === 'board') { const c = project(B.board.x, B.board.y + 0.06, B.board.z); return canvasToClient(c.x, c.y); }
  if (key === 'oil') { const c = project(B.oil.x, B.oil.y + 0.13, B.oil.z); return canvasToClient(c.x, c.y); }
  if (key === 'bowl') { const c = project(B.bowl.x, B.bowl.y + 0.055, B.bowl.z); return canvasToClient(c.x, c.y); }
  if (key === 'cinna') { const c = project(B.cinna.x, B.cinna.y + 0.10, B.cinna.z); return canvasToClient(c.x, c.y); }
  if (key === 'tray') { const T = LAYOUT.tray; const c = project(T.x, T.topY + 0.02, T.z); return canvasToClient(c.x, c.y); }
  if (key === 'trash') { const c = project(B.trash.x, B.trash.y + 0.11, B.trash.z); return canvasToClient(c.x, c.y); }
  // 재료통(반죽·꿀·씨앗·치즈)은 하단 HUD 재료통 버튼
  const el = typeof document !== 'undefined' ? document.querySelector('.tubbtn[data-tub="' + key + '"]') : null;
  if (el) { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  return null;
}
// v34: 쓰레기통 3D 소품 검증 훅 — 크기·높이(세워졌는지)·뚜껑·바닥 높이
export function trashInfo() {
  if (!G.three.ready) return null;
  const W = G.three.world; const t = W.trashProp; if (!t) return null;
  const b = new THREE.Box3().setFromObject(t); const sz = new THREE.Vector3(); b.getSize(sz);
  const base = LAYOUT.bench.trash;
  return { size: [+sz.x.toFixed(3), +sz.y.toFixed(3), +sz.z.toFixed(3)], min: [+b.min.x.toFixed(3), +b.min.y.toFixed(3), +b.min.z.toFixed(3)], max: [+b.max.x.toFixed(3), +b.max.y.toFixed(3), +b.max.z.toFixed(3)],
    upright: sz.y > sz.x && sz.y > sz.z, hOverW: +(sz.y / Math.max(sz.x, sz.z)).toFixed(2), parts: t.children.length,
    lid: !!W.trashLid, lidY: W.trashLid ? +(W.trashLid.position.y).toFixed(3) : null, groundY: base.y, onGround: Math.abs(b.min.y - base.y) < 0.01,
    bowl: W.bowlProp ? { parts: W.bowlProp.children.length, fillColor: W.bowlFillMat ? W.bowlFillMat.color.getHexString() : '', jar: W.fillJars ? Object.keys(W.fillJars).find((k) => W.fillJars[k].g.visible) : null } : null };
}
export function trashCenter() {
  if (!G.three.ready) return null;
  const B = LAYOUT.bench;
  const c = project(B.trash.x, B.trash.y + 0.11, B.trash.z);
  return canvasToClient(c.x, c.y);
}
export function trayCenter() {
  if (!G.three.ready) return null;
  const T = LAYOUT.tray;
  const c = project(T.x, T.topY + 0.02, T.z);
  return canvasToClient(c.x, c.y);
}
// v11: 3D 알바생 머리 위(배지 위치) 클라이언트 좌표
export function staffClientXY() {
  if (!G.three.ready || !G.staff.visible) return null;
  return canvasToClient(G.staff.headX, G.staff.headY);
}

// v11: 방해 동물(길고양이·비둘기) 제거 — 호환용 스텁 (항상 없음/미스)
export function pestClientXY() { return null; }
export function hitPest() { return false; }

// 3D 손님 탭 판정 → 슬롯 번호
export function hitCustomer(clientX, clientY) {
  if (S.phase !== 'play' || !G.three.ready) return -1;
  const W = G.three.world;
  const rc = G.cv.getBoundingClientRect();
  for (let i = 0; i < 3; i++) {
    if (!S.customers[i] || !W.custGroups[i].visible) continue;
    const g = W.custGroups[i];
    _v.setFromMatrixPosition(g.matrixWorld);
    const c = project(_v.x + 0.0, _v.y + 1.05, _v.z);
    const cl = canvasToClient(c.x, c.y);
    const c2 = project(_v.x + 0.30, _v.y + 1.15, _v.z);
    const rad = Math.max(24, Math.abs(c2.x - c.x) * (rc.width / G.W));
    if (Math.hypot(clientX - cl.x, clientY - cl.y) <= rad) return i;
  }
  return -1;
}

// =============================================================
// 동적 상태 (아이템/손님/소동) — S 를 3D 씬에 반영
// =============================================================
const itemObjs = new Map();     // id → { group, mesh, mat, ice, ooze, obj, lastFlipT, flip, tone, ... }
const leaving = [];             // 퇴장 중인 손님 {group, t0, dir, slot}
let custObjs = [null, null, null];
let W = null;
const camState = { shake: 0, tilt: 0, roll: 0, bump: 0, ly: 0, lz: 0, sx: 0, sy: 0 };
let lastAttackLen = 0;
let projOutAnim = null, projInAnim = null;
let catAnim = { started: false, x: 0, y: 0, z: 0 };
let doveAnim = { started: false };
let presserObj = null;
let handFlip = null;
let prevFire = false;
let lastSig = { mode: '', rival: false };
let doughScale = 1, doughGrowT0 = -1, doughWasDough = true;
// v25: 도마 위 3단계 빚기 시각 상태(스무스 스케일) · 속 듬뿍 버튼 자리 갱신용 마지막 단계
const boardVis = { sx: 1, sy: 1, sz: 1 };
let lastBoardSlotKey = '';
let lastMenuKey = null;   // v29: 3D 메뉴판 해금 메뉴 구성 키 (4종 → 6종 다시 그리기)
let rivalPulse = 0;
const _colA = new THREE.Color(), _colB = new THREE.Color(), _colT = new THREE.Color();   // _colT: toneColor 전용(v29 — out과 별도 색)

// =============================================================
// v19: 1인칭 도구 3D 모션 — 스테인리스 뒤집개 · 김·기름 스파크 파티클
// =============================================================
const SPAT = { IN: 150, OUT_PAD: 190 };   // 뒤집개: 진입 150ms → 뒤집기(FLIP_ANIM_MS) → 퇴장 190ms
let spatulaAnim = null;
let spatulaHold = null;   // 테스트/스크린샷용: 0..1 로 고정하면 뒤집개 자세를 그 지점에 붙잡아 둔다(실시간 플레이에는 영향 0)
// v25: 집게·종이컵 포장 모션 상태 (engine.serveCup → ui.onServe → startPackFx)
let packFxAnim = null;
export function setSpatulaHold(frac) { spatulaHold = (frac === null || frac === undefined || frac === '') ? null : Math.max(0, Math.min(1, Number(frac) || 0)); return spatulaHold; }
const _spV = new THREE.Vector3();
const _SP_REST = new THREE.Vector3(1.02, 1.13, 0.60);   // 오른쪽 앞 작업대 위 대기 위치(화면 오른쪽 아래 바깥)
function _easeOut(k) { return 1 - Math.pow(1 - k, 3); }
function _easeInOut(k) { return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; }
function startSpatula(now, it) {
  spatulaAnim = { t0: now, itemId: it.id, x: wx(it.x), z: wz(it.y), dur: SPAT.IN + FLIP_ANIM_MS + SPAT.OUT_PAD };
  G.spatula.count = (G.spatula.count || 0) + 1;
  G.spatula.peakY = 0; G.spatula.peakRot = 0;
  G.particles.bursts.flip = (G.particles.bursts.flip || 0) + 1;
}
function updateSpatula(now) {
  const Gs = G.spatula;
  const sp = W && W.spatula;
  if (!sp) return;
  if (!spatulaAnim) {
    if (Gs.visible || Gs.active) { sp.visible = false; Gs.visible = false; Gs.active = false; Gs.phase = 'idle'; }
    return;
  }
  const total = SPAT.IN + FLIP_ANIM_MS + SPAT.OUT_PAD;
  const t = spatulaHold != null ? spatulaHold * total : now - spatulaAnim.t0;
  if (spatulaHold == null && t > spatulaAnim.dur) { spatulaAnim = null; sp.visible = false; Gs.visible = false; Gs.active = false; Gs.phase = 'idle'; return; }
  const tx = spatulaAnim.x, tz = spatulaAnim.z;
  // 손잡이는 오른쪽 아래(카메라 쪽)에서 뻗어 블레이드가 호떡 밑으로 스윽 들어간다 → yaw = 손잡이 방향(rest-item)
  const yaw = clamp(Math.atan2(_SP_REST.x - tx, _SP_REST.z - tz), 0.25, 1.25);
  // 블레이드 중심: 호떡보다 카메라 오른쪽 앞으로 비줴 두어 블레이드 오른쪽 끝·목·손잡이가 또렸하게 보인다
  const under = _spV.set(tx + Math.sin(yaw) * 0.135, LAYOUT.plateY + 0.060, tz + Math.cos(yaw) * 0.135);
  let phase, px, py, pz, rx, ry, rz;
  if (t < SPAT.IN) {                       // 진입 — 오른쪽 아래에서 스윽
    phase = 'in'; const k = _easeOut(clamp(t / SPAT.IN, 0, 1));
    px = _SP_REST.x + (under.x - _SP_REST.x) * k; py = _SP_REST.y + (under.y - _SP_REST.y) * k; pz = _SP_REST.z + (under.z - _SP_REST.z) * k;
    rx = 0.30 * (1 - k); rz = 0.45 * (1 - k); ry = yaw - 0.35 * (1 - k);
  } else if (t < SPAT.IN + FLIP_ANIM_MS) {  // 뒤집기 — 블레이드가 호떡을 떠받쳐 휙 올리며 뒤집는다
    phase = 'scoop'; const k2 = clamp((t - SPAT.IN) / FLIP_ANIM_MS, 0, 1); const s = Math.sin(Math.PI * k2);
    px = under.x + Math.sin(yaw) * 0.045 * s; py = under.y + s * 0.17; pz = under.z + Math.cos(yaw) * 0.045 * s;
    rx = 0.06 + 0.92 * s; rz = 0.30 * s; ry = yaw + 0.14 * s;
  } else {                                 // 퇴장 — 빠져나간다
    phase = 'out'; const k3 = clamp((t - SPAT.IN - FLIP_ANIM_MS) / SPAT.OUT_PAD, 0, 1); const e = _easeInOut(k3);
    px = under.x + (_SP_REST.x - under.x) * e; py = under.y + (_SP_REST.y - under.y) * e + Math.sin(Math.PI * e) * 0.05; pz = under.z + (_SP_REST.z - under.z) * e;
    rx = 0.06 * (1 - e); rz = 0.30 * e; ry = yaw + 0.35 * e;
  }
  sp.visible = true;
  sp.position.set(px, py, pz);
  sp.rotation.set(rx, ry, rz);
  const scr = project(px, py, pz);
  Gs.active = true; Gs.phase = phase; Gs.t = Math.round(t); Gs.itemId = spatulaAnim.itemId;
  Gs.x = +px.toFixed(3); Gs.y = +py.toFixed(3); Gs.z = +pz.toFixed(3);
  Gs.sx = +scr.x.toFixed(1); Gs.sy = +scr.y.toFixed(1);
  Gs.rotX = +rx.toFixed(3); Gs.rotZ = +rz.toFixed(3); Gs.visible = true;
  if (py > (Gs.peakY || 0)) Gs.peakY = +py.toFixed(3);
  if (rx > (Gs.peakRot || 0)) Gs.peakRot = +rx.toFixed(3);
}
function _takeSlot(D) { for (let i = 0; i < D.N; i++) if (D.life[i] <= 0) return i; return -1; }
function _spawnSteamAt(D, x, z) {
  const slot = _takeSlot(D); if (slot < 0) return false;
  D.life[slot] = 0.001; D.max[slot] = 620 + Math.random() * 480;
  D.pos[slot * 3] = x + (Math.random() - 0.5) * 0.10;
  D.pos[slot * 3 + 1] = LAYOUT.plateY + 0.10 + Math.random() * 0.04;
  D.pos[slot * 3 + 2] = z + (Math.random() - 0.5) * 0.06;
  D.vx[slot] = (Math.random() - 0.5) * 0.07; D.vy[slot] = 0.16 + Math.random() * 0.12; D.vz[slot] = (Math.random() - 0.5) * 0.04;
  D.emitted++;
  return true;
}
function _spawnSparkAt(D, x, z, power) {
  const slot = _takeSlot(D); if (slot < 0) return false;
  D.life[slot] = 0.001; D.max[slot] = 240 + Math.random() * 320;
  D.pos[slot * 3] = x + (Math.random() - 0.5) * 0.11; D.pos[slot * 3 + 1] = LAYOUT.plateY + 0.02; D.pos[slot * 3 + 2] = z + (Math.random() - 0.5) * 0.09;
  const pw = power || 1;
  D.vx[slot] = (Math.random() - 0.5) * 0.60 * pw; D.vy[slot] = (0.45 + Math.random() * 0.70) * pw; D.vz[slot] = (Math.random() - 0.5) * 0.5 * pw;
  D.emitted++;
  return true;
}
function burstSteam(x, z, n) {
  if (!W) return 0; let c = 0;
  for (let k = 0; k < n; k++) {
    if (W.steam3dData && _spawnSteamAt(W.steam3dData, x, z)) c++;
    if (W.steamWispData && _spawnSteamAt(W.steamWispData, x, z)) c++;
  }
  return c;
}
function burstSparks(x, z, n, power) {
  if (!W || !W.oilSpark3dData) return 0; let c = 0;
  for (let k = 0; k < n; k++) if (_spawnSparkAt(W.oilSpark3dData, x, z, power)) c++;
  if (c) { G.oilSparks += c; G.particles.sparks += c; }
  return c;
}

const _RAW = new THREE.Color(0xf2e2c0), _LIGHT = new THREE.Color(0xe4b672), _GOLD = new THREE.Color(0xc4802c), _DARK = new THREE.Color(0x6b3d14);
// 지진 정도(0 생반죽 → 0.8 황금 갈색 → 1.2 진갈색) → 표면 색
function browning(d, out) {
  const t = clamp((d - 0.05) / 0.95, 0, 1);
  if (t < 0.45) out.copy(_RAW).lerp(_LIGHT, t / 0.45);
  else if (t < 0.8) out.copy(_LIGHT).lerp(_GOLD, (t - 0.45) / 0.35);
  else out.copy(_GOLD).lerp(_DARK, (t - 0.8) / 0.2);
  return t;
}
// 위에 보이는 면 = 지금 철판에 닿지 않은 면. 뒤집으면 방금 노릇하게 지진 면이 올라온다.
function upDoneness(it) {
  if (it.stage === 'press') return it.frontBase || 0;
  if (it.stage === 'back') return it.frontBase || 0;
  return it.round > 0 ? (it.backBase || 0) : 0;
}
function toneColor(it, out) {
  const t = browning(upDoneness(it), out);
  // v29: 맛별 반죽·구운 표면 색감 — 익어 갈수록 각 맛의 대표 색(ING.tint)으로 물들어 6종이 한눈에 다르게 보인다
  const ing = ING[it.ing] || ING.honey;
  const tw = clamp(0.05 + 0.50 * t, 0, 0.55);
  out.lerp(_colT.set(ing.tint || 0xf3c465), tw);
  // 승리의 🔥 바삭 구간이면 살짝 붉은 금빛
  if (it.round >= FLIP_TOTAL && it.cook >= CRISPY_COOK_MIN) out.lerp(_colT.set(0xd98a1e), 0.25);
  return out;
}

function ensurePresser() {
  if (presserObj || !W) return;
  const g = new THREE.Group();
  const steel = makeSteelMaterial(0xd2d8df, { rough: 0.24, metal: 0.92, env: 1.3 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a2c, roughness: 0.72 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.12, 0.022, 20), steel); disc.position.y = 0;
  g.add(disc);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.010, 6, 22), steel); rim.rotation.x = Math.PI / 2; rim.position.y = -0.002; g.add(rim);
  // v8: 손잡이(축·원목 그립·꼭지)를 별도 pivot 으로 묶어 누르는 동안 살짝 뒤(화면 위쪽)로 기울인다
  //     → 손가락에 가리지 않고 윗각도에서 원목 손잡이가 보인다. 스텐 판은 철판에 평평하게 유지.
  const handle = new THREE.Group(); handle.position.y = 0.011;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.020, 0.16, 10), steel); shaft.position.y = 0.08; handle.add(shaft);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.034, 0.22, 12), wood); grip.position.y = 0.26; handle.add(grip);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), wood); knob.position.y = 0.375; handle.add(knob);
  g.add(handle);
  g.visible = false; W.scene.add(g);
  // v10: 3D 누르개 접지 그림자 (스텐 원판이 철판에 닿는 느낌)
  let sh = null;
  if (W.blobTex) {
    sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: W.blobTex, transparent: true, opacity: 0.46, depthWrite: false, color: 0x000000 }));
    sh.rotation.x = -Math.PI / 2; sh.renderOrder = 1; sh.visible = false; W.scene.add(sh);
  }
  presserObj = { group: g, handle, shadow: sh, pos: new THREE.Vector3(0, 1.4, -0.45), target: new THREE.Vector3(), has: false };
}

const BUBBLE_N = 18;
let _crustTex = null, _rimGeo = null, _crustGeo = null, _bubGeo = null, _bubMat = null;
function crustTexture() {
  if (_crustTex) return _crustTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  let seed = 7;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const blot = (px, py, rad, a) => {
    const g = x.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, 'rgba(84, 34, 2, ' + a + ')'); g.addColorStop(0.65, 'rgba(108, 50, 6, ' + (a * 0.6) + ')'); g.addColorStop(1, 'rgba(108, 50, 6, 0)');
    x.fillStyle = g; x.beginPath(); x.arc(px, py, rad, 0, Math.PI * 2); x.fill();
  };
  // 가운데는 눌려 진하게, 둘레는 띠처럼 얼룩덜룩
  blot(64, 64, 30, 0.6);
  for (let i = 0; i < 26; i++) { const a = r() * Math.PI * 2, d = 14 + r() * 36; blot(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 6 + r() * 11, 0.5 + r() * 0.45); }
  for (let i = 0; i < 40; i++) { const a = r() * Math.PI * 2, d = r() * 50; blot(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 1.5 + r() * 2.5, 0.8); }
  _crustTex = new THREE.CanvasTexture(c);
  _crustTex.colorSpace = THREE.SRGBColorSpace;
  return _crustTex;
}
// 구의 윗부분 캡 — 위에서 내려다본 평면 UV (극점 왜곡 없이 얼룩이 그대로 보이게)
function crustCapGeo() {
  if (_crustGeo) return _crustGeo;
  _crustGeo = new THREE.SphereGeometry(1.008, 28, 8, 0, Math.PI * 2, 0, Math.PI * 0.40);
  const p = _crustGeo.attributes.position, uv = _crustGeo.attributes.uv;
  const R = Math.sin(Math.PI * 0.40) * 1.008;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (2 * R) + 0.5, p.getZ(i) / (2 * R) + 0.5);
  return _crustGeo;
}
function rimGeo() { return _rimGeo || (_rimGeo = new THREE.TorusGeometry(0.93, 0.15, 8, 40)); }
function bubbleGeo() { return _bubGeo || (_bubGeo = new THREE.SphereGeometry(1, 8, 6)); }
function bubbleMat() {
  return _bubMat || (_bubMat = new THREE.MeshStandardMaterial({ color: 0xfff0c0, emissive: 0x4a3410, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.55, depthWrite: false }));
}
const _bubM = new THREE.Matrix4();
function updateBubbles(o, it, now, rx, on) {
  o.bubbles.visible = on;
  if (!on) { o.bubbleN = 0; return; }
  const oil = 0.35 + 0.65 * clamp(S.oil / OIL_MAX, 0, 1);
  const hot = it.stage === 'press' ? 0.6 : 0.55 + 0.45 * clamp(it.cook / 80, 0, 1);
  const n = Math.max(5, Math.round(BUBBLE_N * oil));
  const R0 = G.itemRWorld;
  for (let k = 0; k < BUBBLE_N; k++) {
    const h = (it.id * 31 + k * 17) % 97 / 97;
    const ph = (now / (260 + h * 240) + h) % 1;                    // 부풀었다 톡 터지는 주기
    const a = (k / BUBBLE_N) * Math.PI * 2 + h * 0.6;
    const d = rx * (1.06 + 0.10 * ((h * 7) % 1));
    const sz = k < n ? R0 * (0.03 + 0.04 * ((h * 13) % 1)) * Math.sin(Math.PI * ph) * hot : 0;
    _bubM.makeScale(sz, sz * 0.7, sz);
    _bubM.setPosition(o.px + Math.cos(a) * d, LAYOUT.plateY + 0.008 + sz * 0.35, o.pz + Math.sin(a) * d);
    o.bubbles.setMatrixAt(k, _bubM);
  }
  o.bubbles.instanceMatrix.needsUpdate = true;
  o.bubbleN = n;
}

function makeItemObj(it) {
  const R0 = G.itemRWorld;
  const group = new THREE.Group();
  // v17: 호떡 표면 빵·기름 구움 질감 — 공유 캐시 CanvasTexture(map/bumpMap/roughnessMap). 재질 색(mat.color)과 곱해져 굽는 색 변화 위에 기포·빵결·동심원·그을림이 입혀진다.
  const dtex = doughTextures();
  const mat = new THREE.MeshStandardMaterial({ color: 0xf2e2c0, roughness: 0.86, metalness: 0.02, map: dtex.map, bumpMap: dtex.bumpMap, bumpScale: 0.9, roughnessMap: dtex.roughnessMap });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 14), mat);
  group.add(mesh);
  // 철판에 닿은 면의 익음이 가장자리에서 올라온다 (생반죽 → 황금 → 진갈색)
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xf2e2c0, roughness: 0.55, metalness: 0.03 });
  const rim = new THREE.Mesh(rimGeo(), rimMat);
  rim.rotation.x = Math.PI / 2; rim.position.y = -0.28; rim.visible = false; group.add(rim);
  // 뒤집어 올라온 면의 얼룩덜룩한 갈색 지짐 자국
  const crustMat = new THREE.MeshStandardMaterial({ map: crustTexture(), transparent: true, opacity: 0, roughness: 0.6, metalness: 0.02, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const crust = new THREE.Mesh(crustCapGeo(), crustMat);
  crust.visible = false; crust.renderOrder = 1; group.add(crust);
  // 기름에 지져지며 가장자리에서 보글보글 올라오는 거품
  const bubbles = new THREE.InstancedMesh(bubbleGeo(), bubbleMat(), BUBBLE_N);
  bubbles.visible = false; bubbles.renderOrder = 3; bubbles.frustumCulled = false;
  W.scene.add(bubbles);
  // v25: 반짝이는 기름막(광택) — 압착 중·기름이 넉넉할 때 호떡 표면에 얇게 입혀지는 금빛 광택 셸
  const glossMat = new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const gloss = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), glossMat);
  gloss.visible = false; gloss.renderOrder = 2; group.add(gloss);
  // v17: 맛별 3D 토핑 (꿀·씨앗·치즈·고구마) — unit 구체 표면 좌표 그룹, 프레임마다 메시와 같은( rx, ry, rx ) 로 스케일된다
  // v29: 초코 바나나(다크 초코·바나나 슬라이스) · 아이스크림(하안 수프·스프링클·체리) 추가 → 6종
  const tops = new THREE.Group();
  const topSets = {};
  for (const k of ['honey', 'seed', 'cheese', 'sweet', 'choco', 'icecream']) {
    const tg = makeItemToppings(k);
    tg.visible = false; topSets[k] = tg; tops.add(tg);
  }
  // v31/v32: ✨ 시나몬 토핑 — 철판 호떡에 미리 뿌려 둔 시나몬 가루(it.cinna 일 때만 보인다 · tops 와 함께 타원 스케일)
  const cinnaTop = makeItemToppings('cinna'); cinnaTop.visible = false; tops.add(cinnaTop);
  // v32: 🍯 꿀+ 토핑 — 철판 호떡에 뿌려 둔 진한 꿀 시럽(it.honeyPlus 일 때만 보인다)
  const honeyPlusTop = makeItemToppings('extraHoney'); honeyPlusTop.visible = false; tops.add(honeyPlusTop);
  tops.visible = false; group.add(tops);
  // 속재료 (과압으로 터졌을 때 옆구리에 새어 나온 색 점)
  const oozeMat = new THREE.MeshStandardMaterial({ color: new THREE.Color((ING[it.ing] || ING.honey).fill), roughness: 0.5 });
  const ooze = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), oozeMat);
  ooze.position.set(0.55, 0.2, 0.45); ooze.visible = false; group.add(ooze);
  // v29: 바깥으로 살짝 배어 나오는 속·토핑 — 익어 갈수록 가장자리에서 속 색이 번진다 (맛별 색 = ING.fill)
  const seepMat = new THREE.MeshStandardMaterial({ color: new THREE.Color((ING[it.ing] || ING.honey).fill), roughness: 0.34, metalness: 0.02, emissive: new THREE.Color((ING[it.ing] || ING.honey).fill), emissiveIntensity: 0.5 });
  const seep = new THREE.Group();
  const SEEPS = [[0.98, 0.55, 0.05], [0.94, 2.1, 0.04], [0.98, 3.6, 0.05], [0.94, 5.0, 0.04], [0.72, 1.3, -0.04], [0.78, 4.3, -0.02]];
  for (const [r, a, y] of SEEPS) {
    const sm = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), seepMat);
    sm.position.set(Math.cos(a) * r, y, Math.sin(a) * r); sm.scale.set(0.17, 0.085, 0.12); seep.add(sm);
  }
  seep.visible = false; group.add(seep);
  // 얼음 돔
  const ice = new THREE.Mesh(new THREE.SphereGeometry(1.16, 14, 10), new THREE.MeshStandardMaterial({ color: 0xbfe9ff, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.5, emissive: 0x2c5a80, emissiveIntensity: 0.5 }));
  ice.visible = false; group.add(ice);
  // 예약(빚는 중) 표시
  const ghost = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.0, 28), new THREE.MeshBasicMaterial({ color: 0xffd75e, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
  ghost.rotation.x = -Math.PI / 2; ghost.visible = false; group.add(ghost);
  // v10: 접지 그림자(Blob Shadow) — 철판 위 호떡 밑에 부드러운 원반 그림자 (점프·뒤집기 중에도 철판에 남는다)
  let shadow = null;
  if (W.blobTex) {
    shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: W.blobTex, transparent: true, opacity: 0.48, depthWrite: false, color: 0x000000 }));
    shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = 1; shadow.visible = false;
    W.scene.add(shadow);
  }
  // 상대 탭 힌트용 큰 히트 판정은 투영 원으로 처리
  W.scene.add(group);
  const o = { group, mesh, mat, rim, rimMat, crust, crustMat, bubbles, bubbleN: 0, landAt: 0, gloss, glossMat, glossK: 0, oilRich: false, tops, topSets, cinnaTop, honeyPlusTop, ooze, seep, seepMat, ice, ghost, shadow, lastFlipT: 0, flip: null, tone: new THREE.Color(0xf2e2c0), prevTone: new THREE.Color(0xf2e2c0),
    px: wx(it.x), pz: wz(it.y), py: LAYOUT.plateY, foot: 1, thick: 0.4, stage: it.stage, spawnT: performance.now(), prevStage: null, sizzleN: 0 };
  itemObjs.set(it.id, o);
  return o;
}

function updateItems(now, dt) {
  const alive = new Set();
  const fever = S.phase === 'play' && now < S.feverUntil;
  let pressItem = null;
  let pressingFx = null;
  const oilRichGlobal = S.oil >= OIL_WARN || now < S.oilBonusUntil;
  for (const it of S.items) {
    alive.add(it.id);
    let o = itemObjs.get(it.id);
    if (!o) {
      o = makeItemObj(it);
      if (S.phase === 'play') { burstSteam(wx(it.x), wz(it.y), 4); burstSparks(wx(it.x), wz(it.y), 3, 0.8); G.particles.bursts.place = (G.particles.bursts.place || 0) + 1; }
    }
    o.obj = it;
    // 위치 스무스 추적
    const tx = wx(it.x), tz = wz(it.y);
    const k = 1 - Math.pow(0.001, dt / 1000);
    o.px += (tx - o.px) * Math.min(1, k * 1.6); o.pz += (tz - o.pz) * Math.min(1, k * 1.6);
    // 뒤집기 3D 모션 감지 (engine 이 flipAnimT 를 갱신)
    if (it.flipAnimT && it.flipAnimT !== o.lastFlipT) {
      o.lastFlipT = it.flipAnimT;
      o.prevTone.copy(o.tone);
      o.flip = { t0: now, dur: FLIP_ANIM_MS };
      o.flipRec = { id: it.id, round: it.round, stage: it.stage, t: Math.round(now), dur: FLIP_ANIM_MS, deg: 180, peakArc: 0, peakRot: 0, frames: 0, landed: false };
      G.flipLog.push(o.flipRec);
      if (G.flipLog.length > 60) G.flipLog.shift();
      handFlip = { id: it.id, t0: now };
      startSpatula(now, it);                       // v19: 3D 스테인리스 뒤집개가 스윽 들어와 호떡을 휙 뒤집는다
      burstSteam(wx(it.x), wz(it.y), 7, 1);        // v19: 뒤집을 때 모락 피어오르는 김 + 기름 스파크
      burstSparks(wx(it.x), wz(it.y), 5);
    }
    // flip 애니메이션 진행
    let arc = 0, rotX = 0;
    if (o.flip) {
      const fp = clamp((now - o.flip.t0) / o.flip.dur, 0, 1);
      arc = Math.sin(Math.PI * fp) * 0.17;        // 포물선 점프
      rotX = Math.PI * fp;                       // X축 180° 회전
      if (o.flipRec) {
        const rc = o.flipRec; rc.frames++;
        if (arc > rc.peakArc) rc.peakArc = +arc.toFixed(4);
        if (rotX > rc.peakRot) rc.peakRot = +rotX.toFixed(3);
        if (fp >= 1) { rc.landed = true; o.flip = null; rotX = 0; o.landAt = now; burstSteam(wx(it.x), wz(it.y), 6); burstSparks(wx(it.x), wz(it.y), 9, 0.9); }
      } else if (fp >= 1) { o.flip = null; rotX = 0; }
    }
    o.stage = it.stage;
    const R0 = G.itemRWorld;
    const foot = footprintOf(it), thick = thicknessOf(it);
    o.foot = foot; o.thick = thick;
    const rx = R0 * foot, ry = Math.max(0.008, R0 * thick * 0.92);
    // 누르는 순간 미세 진동(과압 경고)
    let jx = 0, jz = 0;
    if (it.pressing && it.pressOver) { jx = Math.sin(now / 22) * 0.004; jz = Math.cos(now / 19) * 0.004; }
    // 달라붙음 들림
    let lift = 0;
    if (it.stickT && now - it.stickT < 260) lift = Math.sin(Math.PI * (now - it.stickT) / 260) * 0.03;
    if (it.dragging) lift = Math.max(lift, 0.035);
    if (it.stage === 'reserved') { const s = clamp((now - o.spawnT) / 460, 0, 1); arc = Math.max(arc, Math.sin(Math.PI * s) * 0.05); }

    const gy = LAYOUT.plateY;
    o.group.position.set(o.px + jx, gy + ry * 0.86 + arc + lift, o.pz + jz);
    o.group.rotation.x = rotX;
    o.group.rotation.z = it.pressing && it.pressOver ? Math.sin(now / 30) * 0.04 : 0;
    // v10: 접지 그림자 — 호떡이 뜬 높이(arc+lift)만큼 살짝 작고 연해진다
    if (o.shadow) {
      const fly = clamp((arc + lift) / 0.17, 0, 1);
      o.shadow.visible = it.stage !== 'reserved';
      o.shadow.position.set(o.px + jx, gy + 0.0062, o.pz + jz);
      const sw2 = R0 * foot * 2.35 * (1 - 0.22 * fly);
      o.shadow.scale.set(sw2, sw2 * 0.86, 1);
      o.shadow.material.opacity = 0.50 - 0.26 * fly;
    }

    if (it.stage === 'reserved') {
      o.mesh.visible = false; o.ghost.visible = true; o.ice.visible = false; o.ooze.visible = false; o.seep.visible = false;
      o.tops.visible = false; o.gloss.visible = false; o.glossK = 0;
      const sc = R0 * 0.95;
      o.rim.visible = false; o.crust.visible = false; o.bubbles.visible = false;
      o.ghost.scale.setScalar(sc); o.ghost.position.y = -ry * 0.86 + 0.004; o.ghost.rotation.z = now / 600;
      o.mat.opacity = 0.5;
    } else {
      o.mesh.visible = true; o.ghost.visible = false;
      const squash = o.landAt && now - o.landAt < 170 ? Math.sin(Math.PI * (now - o.landAt) / 170) : 0;
      o.mesh.scale.set(rx * (1 + 0.09 * squash), ry * (1 - 0.24 * squash), rx * (1 + 0.09 * squash));
      // v17: 맛별 3D 토핑 — 메시와 같은 타원( rx, ry, rx )에 얹혀 눌리면 함께 납짝해진다. 생반죽(예약)·탄 숯덩이에는 안 보인다
      o.tops.visible = it.stage !== 'burnt';
      o.tops.scale.set(rx, ry, rx);
      // v29: 아이스크림 호떡은 마지막 라운드(다 구운 뒤 · 3번 뒤집은 뒤)에 하안 스쿱 토핑이 올라간다
      const scoopReady = it.round >= FLIP_TOTAL;
      for (const k in o.topSets) o.topSets[k].visible = (k === it.ing) && (it.ing !== 'icecream' || scoopReady);
      // v31: 철판 호떡 위 ✨ 시나몬 토핑 — 상시 병으로 뿌려 두면(it.cinna) 구운 면 위에 갈색 가루가 얹혀 보인다
      if (o.cinnaTop) o.cinnaTop.visible = !!it.cinna && it.stage !== 'burnt';
      // v32: 철판 호떡 위 🍯 꿀+ 토핑 — 꿀+ 버튼으로 뿌려 두면(it.honeyPlus) 반짝이는 꿀 시럽이 얹혀 보인다
      if (o.honeyPlusTop) o.honeyPlusTop.visible = !!it.honeyPlus && it.stage !== 'burnt';
      // v29: 바깥으로 살짝 배어 나오는 속·토핑 — 압착 뒤 익어가며 가장자리에 속 색이 번지거나 터지면 보인다
      const seepOn = it.stage !== 'burnt' && it.stage !== 'reserved' && ((it.round >= 1 && it.cook >= 35) || !!it.burst);
      o.seep.visible = seepOn;
      if (seepOn) o.seep.scale.set(rx, ry, rx);
      // v29: 팡금 코팅 누르개(Lv.3) 완벽 압착 — 표면이 황금빛으로 반짝
      if (it.goldCoat) o.mat.emissive.setRGB(0.22, 0.16, 0.02);
      // 표면 색 (뒤집기 회전 중에는 k=0.5에서 새 면 색으로 반전)
      const curTone = _colA; toneColor(it, curTone);
      if (o.flip) {
        const fp = clamp((now - o.flip.t0) / o.flip.dur, 0, 1);
        o.mat.color.copy(fp < 0.5 ? o.prevTone : curTone);
      } else {
        o.tone.lerp(curTone, Math.min(1, dt / 140));
        o.mat.color.copy(o.tone);
      }
      // 가장자리 크러스트 = 지금 철판에 닿은 면 · 윗면 얼룩 = 이미 지져서 올라온 면
      {
        const cooking = it.stage === 'front' || it.stage === 'back';
        const base = it.stage === 'back' ? (it.backBase || 0) : (it.frontBase || 0);
        o.rim.visible = cooking && !o.flip && it.cook > 4;
        if (o.rim.visible) {
          o.rim.scale.set(rx, rx, ry);   // 링은 x축으로 눕혀져 있어 로컬 z 가 높이
          browning(base + clamp(it.cook, 0, 100) / 100, o.rimMat.color);
          if (it.cook >= 90) o.rimMat.color.lerp(_colT.set(0x8a2a08), clamp((it.cook - 90) / 10, 0, 1));
        }
        const flipHalf = o.flip && (now - o.flip.t0) / o.flip.dur < 0.5;
        const crustK = it.stage === 'burnt' || flipHalf ? 0 : clamp((upDoneness(it) - 0.35) / 0.45, 0, 1);
        o.crust.visible = crustK > 0.02;
        if (o.crust.visible) { o.crust.scale.set(rx, ry, rx); o.crustMat.opacity = 0.9 * crustK; }
        const frying = (cooking || (it.stage === 'press' && it.pressing)) && !o.flip && !it.dragging && !(it.frozenUntil > now);
        updateBubbles(o, it, now, rx, frying);
      }
      // 탄 숯덩이
      if (it.stage === 'burnt') { o.mat.roughness = 0.98; o.mat.color.setRGB(0.055, 0.047, 0.040); }
      else o.mat.roughness = 0.86;
      // v25: 반짝이는 기름막(광택) — 누르는 중·압착 직후 + 철판에 기름이 넉넉할 때 호떡 표면이 반짝인다
      {
        const oilK = clamp(S.oil / OIL_MAX, 0, 1) * 0.55 + (oilRichGlobal ? 0.45 : 0);
        const justPressed = it.pressDone && it.pressDone !== 'light' && (now - (it.flashT || 0)) < PRESS_GLOSS_MS;
        let gk = 0;
        if (it.stage !== 'burnt') {
          if (it.stage === 'press') gk = it.pressing ? (0.45 + 0.55 * oilK) * (0.70 + 0.30 * clamp(it.pressQ || 0, 0, 1)) : 0.22 * oilK;
          else gk = justPressed ? 0.55 + 0.35 * oilK : 0.16 * oilK;
        }
        o.glossK = gk; o.oilRich = oilRichGlobal;
        o.gloss.visible = gk > 0.02 && it.stage !== 'burnt';
        if (o.gloss.visible) {
          const gs = 1.035 + 0.02 * gk;
          o.gloss.scale.set(rx * gs, ry * 1.06 + 0.0015, rx * gs);
          o.glossMat.opacity = clamp(0.10 + 0.34 * gk + (it.pressing ? 0.06 * Math.sin(now / 70) : 0), 0, 0.62);
          o.glossMat.color.setHex(it.pressing && oilRichGlobal ? 0xffe680 : 0xffe08a);
        }
        // 누르는 동안 기름이 넉넉하면 roughness 를 낮춰 젖은 듯한 하이라이트(메마르면 거친 표면 그대로)
        if (it.stage !== 'burnt') o.mat.roughness = (it.stage === 'press' && it.pressing && oilRichGlobal) ? 0.34 : (it.stage === 'press' ? 0.62 : 0.86);
        if (it.stage === 'press' && it.pressing) {
          o.sizzleN = it.sizzleN || 0;
          pressingFx = { id: it.id, q: +clamp(it.pressQ || 0, 0, 1).toFixed(3), oilRich: oilRichGlobal, oil: +S.oil.toFixed(1),
            gloss: +gk.toFixed(3), glossOpacity: +o.glossMat.opacity.toFixed(3), spread: +foot.toFixed(3), flat: +thick.toFixed(3),
            roughness: +o.mat.roughness.toFixed(2), bubbles: o.sizzleN, extra: !!it.extra, overZone: pressOverZoneOf(it) };
        }
      }
      // 바삭하면 살짝 반짝
      o.mat.emissive = o.mat.emissive || new THREE.Color(0);
      if (it.stage !== 'burnt' && it.goldCoat) o.mat.emissive.setRGB(0.22, 0.16, 0.02);
      else if (it.stage !== 'burnt' && it.round >= FLIP_TOTAL && it.cook >= CRISPY_COOK_MIN) o.mat.emissive.setRGB(0.20, 0.10, 0.01);
      else if (fever) o.mat.emissive.setRGB(0.10, 0.06, 0.01);
      else o.mat.emissive.setRGB(0, 0, 0);
      o.mat.needsUpdate = false;
      // 얼음
      const frozen = it.frozenUntil > now;
      o.ice.visible = frozen; if (frozen) { o.ice.scale.set(rx * 1.14, ry * 1.9 + 0.012, rx * 1.14); o.ice.rotation.y = now / 900; }
      // 과압 터짐 속재료
      const burstVis = it.burst && now - it.burstAt < 2600;
      o.ooze.visible = !!burstVis; if (burstVis) { o.ooze.scale.setScalar(Math.min(1, (now - it.burstAt) / 300)); o.ooze.position.set(rx * 0.72, -ry * 0.35, rx * 0.4); }
    }
    if (it.stage === 'press' && !it.pressing && it.pressDone !== 'light') {
      // 누르개 대기/재누르기 — 가장 최근 것 하나에 누르개 표시
      if (!pressItem || (it.pressIdleAt || 0) > (pressItem.pressIdleAt || 0)) pressItem = it;
    }
    if (it.pressing) pressItem = it;
  }
  // 사라진 아이템 정리
  for (const [id, o] of itemObjs) {
    if (!alive.has(id)) {
      W.scene.remove(o.group); o.mat.dispose(); o.rimMat.dispose(); o.crustMat.dispose();
      W.scene.remove(o.bubbles); o.bubbles.dispose();
      if (o.shadow) { W.scene.remove(o.shadow); o.shadow.geometry.dispose(); o.shadow.material.dispose(); }
      itemObjs.delete(id);
    }
  }
  G.pressFx = pressingFx;
  G.shadows.items = itemObjs.size;
  // 3D 누르개 (스텐 판 + 세로 원목 손잡이) — 누르는 동안 실시간으로 꾹 내려간다
  ensurePresser();
  if (pressItem && presserObj) {
    const o = itemObjs.get(pressItem.id);
    if (o) {
      const q = pressItem.stage === 'press' ? clamp(pressItem.pressQ || 0, 0, 1) : 0;
      const R0 = G.itemRWorld;
      // 압력이 오를수록 반죽 윗면을 따라 내려감
      const topY = LAYOUT.plateY + R0 * thicknessOf(pressItem) * 0.92 * 1.7 + 0.014;
      const hoverY = LAYOUT.plateY + 0.26 + Math.sin(now / 260) * 0.012;
      const targetY = pressItem.pressing ? topY : (pressItem.pressQ > 0 ? hoverY - 0.02 : hoverY);
      presserObj.has = true;
      presserObj.target.set(o.px, targetY, o.pz);
      if (!presserObj.visible_set) { presserObj.group.visible = true; presserObj.pos.copy(presserObj.target); presserObj.visible_set = true; }
      const kk = 1 - Math.pow(0.0005, dt / 1000);
      presserObj.pos.lerp(presserObj.target, Math.min(1, kk * 1.4));
      presserObj.group.position.copy(presserObj.pos);
      presserObj.group.rotation.z = pressItem.pressing && pressItem.pressOver ? Math.sin(now / 26) * 0.06 : 0;
      presserObj.group.rotation.y = 0.35;
      // v8: 누르는 동안 손잡이를 뒤쪽(화면 위)으로 기울여 — 손가락 바로 아래 호떡에 가리지 않고 윗각도에서 보인다
      const tiltTarget = pressItem.pressing ? -0.46 : -0.16;
      if (presserObj.handle) presserObj.handle.rotation.x += (tiltTarget - presserObj.handle.rotation.x) * Math.min(1, dt / 90);
      // v10: 누르개 접지 그림자
      if (presserObj.shadow) {
        presserObj.shadow.visible = true;
        presserObj.shadow.position.set(o.px, LAYOUT.plateY + 0.0068, o.pz);
        const ss = G.itemRWorld * 2.1;
        presserObj.shadow.scale.set(ss, ss * 0.86, 1);
        presserObj.shadow.material.opacity = pressItem.pressing ? 0.5 : 0.34;
      }
    }
  } else if (presserObj) { presserObj.group.visible = false; presserObj.visible_set = false; presserObj.has = false; if (presserObj.shadow) presserObj.shadow.visible = false; }
  G.shadows.presser = (presserObj && presserObj.shadow && presserObj.shadow.visible) ? 1 : 0;
}

// v36: 손님 퇴장 연출 — 제자리에서 사라지지 않고 몸을 돌려 골목 쪽으로 걸어 나간다(약 1.05초)
const CUST_LEAVE_MS = 1050;
function leaveReasonOf(slot, id, now) {
  const lv = S.custLeave && S.custLeave[slot];
  if (lv && lv.id === id && (now - lv.at) < 2500) return lv.reason || 'served';
  return 'served';
}
function startLeaving(slot, st, holder, now, reason) {
  const dir = slot % 2 ? 1 : -1;
  const rec = { group: st.group, t0: now, dir, x0: 0, z0: 0, slot, served: reason === 'served', reason, blowAt: 0, blows: 0, dur: CUST_LEAVE_MS };
  leaving.push(rec);
  G.departLog.push({ slot, reason, id: st.id, t: Math.round(now), dur: CUST_LEAVE_MS, dir });
  if (G.departLog.length > 24) G.departLog.shift();
  return rec;
}

// ---------------------------------------------------------------
// 3D 손님 (창밖 골목에서 걸어와 트럭 창문 앞에 줄을 서고, 서빙되면 기뻐하며 퇴장)
// ---------------------------------------------------------------
function updateCustomers(now, dt) {
  for (let i = 0; i < 3; i++) {
    const c = S.customers[i];
    const holder = W.custGroups[i];
    const st = custObjs[i];
    if (c && (!st || st.id !== c.id)) {
      // 기존 손님은 퇴장 애니메이션으로
      if (st) startLeaving(i, st, holder, now, 'replaced');
      const g = makeCustomer(c.type, i, c.id, c.who);
      g.position.set(0, 0, 0);
      g.userData.custId = c.id;
      if (g.userData.kind !== 'glb' && g.userData.kind !== 'dalia') g.scale.setScalar(0.9);     // 절차적 폴백만 기존 치비 배율
      holder.add(g); holder.visible = true;
      holder.position.y = -0.02;
      custObjs[i] = { id: c.id, type: c.type, group: g, t0: now, dir: (i % 2 ? 1 : -1), lured: !!c.lured, pref: c.pref || '', anim: { id: c.id, mode: 'enter', rub: 0, sway: 0, stamp: 0 } };
      st_enter(custObjs[i], g, now);
    } else if (c && st && CHAR.ready && st.group.userData.kind !== 'glb' && st.group.userData.kind !== 'dalia') {
      // v13: GLB 로드 완료 → 첫 1~2프레임 폴백 손님을 리얼 휴머노이드로 교체 (등장 모션은 그대로 이어 간다)
      const g = makeCustomer(c.type, i, c.id, c.who);
      g.position.set(0, 0, 0);
      g.userData.custId = c.id;
      try { holder.remove(st.group); releaseCharGroup(st.group); } catch (e) {}
      holder.add(g);
      st.group = g; st.upgraded = true;
    } else if (!c && st) {
      // 손님이 떠났다 — 사유(서빙 완료 · 인내심 만료 · 시식에 뺏김)에 따라 퇴장 연출을 고른다
      const reason = leaveReasonOf(i, st.id, now);
      if (reason === 'served') {
        // 서빙됨 — 호떡 종이컵을 손에 들고 기뻐하며 퇴장 (v13: Victory → Walk_Carry 클립, 컵은 손 본에 부착)
        if (st.group.userData && st.group.userData.kind === 'glb') {
          custGiveCup(st.group);
        } else {
          try {
            const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.075, 10), new THREE.MeshStandardMaterial({ color: 0xf6ecd8, roughness: 0.8 }));
            cup.position.set(0.10, 0.92, 0.20); cup.rotation.z = -0.25;
            const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0335, 0.031, 0.03, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xd2533a, roughness: 0.7, side: THREE.DoubleSide }));
            band.position.y = 0.012; cup.add(band);
            const top = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 10), new THREE.MeshStandardMaterial({ color: 0xc98732, roughness: 0.8 }));
            top.position.y = 0.042; cup.add(top);
            st.group.add(cup);
            if (st.group.userData && st.group.userData.parts) st.group.userData.parts.cup = cup;
          } catch (e) {}
        }
      }
      startLeaving(i, st, holder, now, reason);
      custObjs[i] = null;
      if (!leaving.length) holder.visible = false;
    }
    const cur = custObjs[i];
    if (cur) {
      const g = cur.group;
      const glb = !!(g.userData && g.userData.kind === 'glb');
      const parts = g.userData && g.userData.parts;
      const arms = parts && parts.arms, legs = parts && parts.legs;
      const k = clamp((now - cur.t0) / 850, 0, 1);
      const e = 1 - Math.pow(1 - k, 3);
      g.position.x = cur.fromX * (1 - e);
      g.position.z = cur.fromZ * (1 - e);
      // v10: 추울 때 손 비비기(wait) · 인내심 30% 이하 조바심(impatient: 발 동동 + 좌우 흔들림)
      let mode = 'enter', rub = 0, sway = 0, stamp = 0;
      if (k >= 1) {
        const ratio = clamp((c.until - now) / c.patience, 0, 1);
        if (ratio <= 0.30) mode = 'impatient'; else mode = 'wait';
        const ph = (((now + i * 1700) % 7000) / 7000);
        if (mode === 'wait') rub = clamp(Math.min(ph / 0.08, (0.48 - ph) / 0.08), 0, 1);
        if (mode === 'impatient') { sway = Math.sin(now / 105 + i) * 0.075; stamp = Math.max(0, Math.sin(now / 115 + i * 1.3)); }
      }
      if (g.userData && g.userData.kind === 'dalia') animDalia(g.userData.fig, now, { impatient: mode === 'impatient' });
      if (glb) {
        // ---- v13: 리얼 휴머노이드 손님 — 골격 클립(Walk·Idle) + 절차적 고개·손 비비기·발 동동 ----
        const bob = k < 1 ? Math.abs(Math.sin(now / 95)) * 0.05 * (1 - k)
          : (mode === 'impatient' ? stamp * 0.03 : Math.sin(now / 620 + i * 1.7) * 0.012);
        g.position.y = bob;
        g.rotation.y = k < 1 ? -cur.dirSign * Math.PI * 0.42 * (1 - e)
          : (mode === 'impatient' ? Math.sin(now / 520 + i) * 0.10 : Math.sin(now / 1400 + i) * 0.05);
        g.rotation.z = k < 1 ? Math.sin(now / 95) * 0.04 * (1 - k) : sway;
        holder.position.x = LAYOUT.custX[i];
        g.updateMatrixWorld(true);
        const ai = animCustomerGLB(g, { k, e, mode, rub, sway, stamp, now, dt, i, dirSign: cur.dirSign });
        cur.anim = { id: cur.id, mode, rub: +rub.toFixed(3), sway: +sway.toFixed(3), stamp: +stamp.toFixed(3),
          clip: ai ? ai.clip : '', mixT: ai ? ai.mixT : 0, skinned: ai ? ai.skinned : 0, bones: ai ? ai.bones : 0, kid: !!(ai && ai.kid) };
        G.custAnim[i] = cur.anim;
      } else {
        if (arms) {
          for (let a = 0; a < arms.length; a++) {
            const pv = arms[a].pivot, sx = arms[a].sx;
            if (mode === 'impatient') {
              pv.rotation.x += (-0.18 + Math.sin(now / 120 + a * 2.1) * 0.14 - pv.rotation.x) * Math.min(1, dt / 90);
              pv.rotation.z += (sx * 0.10 - pv.rotation.z) * Math.min(1, dt / 120);
            } else if (rub > 0.001) {
              const tx = -0.74 * rub + Math.sin(now / 125 + a * Math.PI) * 0.10 * rub;
              const tz = sx * (0.16 - 0.62 * rub) + Math.sin(now / 110 + a * Math.PI) * 0.06 * rub;
              pv.rotation.x += (tx - pv.rotation.x) * Math.min(1, dt / 90);
              pv.rotation.z += (tz - pv.rotation.z) * Math.min(1, dt / 90);
            } else {
              pv.rotation.x += (0 - pv.rotation.x) * Math.min(1, dt / 140);
              pv.rotation.z += (sx * 0.16 - pv.rotation.z) * Math.min(1, dt / 140);
            }
          }
        }
        if (legs) {
          for (let l = 0; l < legs.length; l++) {
            const lg = legs[l];
            if (mode === 'impatient') {
              const ph2 = Math.max(0, Math.sin(now / 115 + l * Math.PI));
              lg.rotation.x = ph2 * 0.42; lg.position.y = 0.66 + ph2 * 0.045;
            } else {
              lg.rotation.x += (0 - lg.rotation.x) * Math.min(1, dt / 120);
              lg.position.y += (0.66 - lg.position.y) * Math.min(1, dt / 120);
            }
          }
        }
        // 걷기 바운스 + 서 있는 동안 숨쉬기 / 조바심 발 동동
        const bob = k < 1 ? Math.abs(Math.sin(now / 95)) * 0.05 * (1 - k)
          : (mode === 'impatient' ? Math.max(0, Math.sin(now / 115 + i)) * 0.03 : Math.sin(now / 620 + i * 1.7) * 0.012);
        g.position.y = bob;
        g.rotation.y = k < 1 ? -cur.dirSign * 0.5 * (1 - e)
          : (mode === 'impatient' ? Math.sin(now / 520 + i) * 0.10 : Math.sin(now / 1400 + i) * 0.05);
        g.rotation.z = k < 1 ? Math.sin(now / 95) * 0.04 * (1 - k) : sway;
        holder.position.x = LAYOUT.custX[i];
        cur.anim = { id: cur.id, mode, rub: +rub.toFixed(3), sway: +sway.toFixed(3), stamp: +stamp.toFixed(3), clip: '', mixT: 0, skinned: 0, bones: 0 };
        G.custAnim[i] = cur.anim;
      }
    } else {
      G.custAnim[i] = null;
    }
  }
  // 퇴장 중인 손님 — 신나서 폴짝이며 골목으로 (v10: 서빙된 손님은 종이컵 들고 김 호호 불며 / v13: Victory→Walk_Carry)
  for (let j = leaving.length - 1; j >= 0; j--) {
    const lv = leaving[j];
    const lvDur = lv.dur || CUST_LEAVE_MS;
    const t = (now - lv.t0) / lvDur;
    if (t >= 1) {
      if (lv.group.parent) lv.group.parent.remove(lv.group);
      try { releaseCharGroup(lv.group); } catch (e) {}
      leaving.splice(j, 1); continue;
    }
    // v36: 몸을 돌려 골목 쪽으로 걸어 나간다 — 슬롯에서 좌우 옆으로만 빠지지 않고 뒤쪽 골목 길로 대각선 퇴장
    const e = t * t;
    lv.group.position.x = lv.x0 + lv.dir * 1.75 * e;
    lv.group.position.z = lv.z0 - 1.45 * e;
    lv.group.position.y = Math.abs(Math.sin(t * Math.PI * 2.2)) * 0.13 * (1 - t * 0.4);
    const yawT = Math.atan2(lv.dir * 1.75, -1.45);
    const turnK = clamp(t / 0.30, 0, 1);
    lv.group.rotation.y = yawT * (1 - Math.pow(1 - turnK, 2));
    lv.group.rotation.z = 0;
    if (lv.served) {
      const parts = lv.group.userData && lv.group.userData.parts;
      const glb = !!(lv.group.userData && lv.group.userData.kind === 'glb');
      let ai = null;
      if (glb) {
        lv.group.updateMatrixWorld(true);
        ai = animCustomerServed(lv.group, t, dt, now);
      } else {
        if (lv.group.userData && lv.group.userData.kind === 'dalia') animDalia(lv.group.userData.fig, now, { happy: true });
        if (parts && parts.arms) {
          const arm = parts.arms[lv.dir > 0 ? 1 : 0];
          if (arm) {
            arm.pivot.rotation.x += (-1.75 - arm.pivot.rotation.x) * 0.16;
            arm.pivot.rotation.z += (arm.sx * -0.30 - arm.pivot.rotation.z) * 0.16;
            if (parts.cup) {
              parts.cup.position.x += (arm.sx * 0.20 - parts.cup.position.x) * 0.16;
              parts.cup.position.y += (1.50 - parts.cup.position.y) * 0.16;
              parts.cup.position.z += (0.24 - parts.cup.position.z) * 0.16;
              parts.cup.rotation.z = -arm.sx * 0.35;
            }
          }
        }
        if (parts && parts.head) parts.head.rotation.x = -0.10 + Math.sin(now / 150) * 0.07;
      }
      if (now >= (lv.blowAt || 0)) {
        lv.blowAt = now + 230;
        lv.blows = (lv.blows || 0) + 1;
        if (glb) {
          const cp = cupWorldPos(lv.group, _v);
          if (cp) cp.y += 0.08; else _v.set(0.0, 1.3, 0.1), lv.group.localToWorld(_v);
        } else {
          _v.set(0.06, 1.56, 0.26); lv.group.localToWorld(_v);
        }
        const pp = project(_v.x, _v.y, _v.z);
        const cl = canvasToClient(pp.x, pp.y);
        FX.spawnSteam(cl.x, cl.y, 1);
        G.servedBlows = (G.servedBlows || 0) + 1;
      }
      const anim = { id: 0, mode: 'served', rub: 0, sway: 0, stamp: 0, blows: lv.blows || 0, slot: lv.slot,
        clip: glb && ai ? ai.clip : '', mixT: glb && ai ? ai.mixT : 0, skinned: glb && ai ? ai.skinned : 0 };
      if (lv.slot >= 0 && lv.slot < 3 && !custObjs[lv.slot]) G.custAnim[lv.slot] = anim;
    } else {
      // 서빙 없이 떠난 손님(인내심 만료 · 뺏김) — 컵 없이 고개를 숙인 채 골목으로 발걸음을 옮긴다
      const parts = lv.group.userData && lv.group.userData.parts;
      const glb = !!(lv.group.userData && lv.group.userData.kind === 'glb');
      if (glb) {
        lv.group.updateMatrixWorld(true);
        try { animCustomerGLB(lv.group, { k: 0, e: 1, mode: 'walkaway', rub: 0, sway: 0, stamp: 0, now, dt, i: lv.slot, dirSign: lv.dir }); } catch (err) {}
      } else if (parts) {
        if (parts.arms) for (let a = 0; a < parts.arms.length; a++) {
          const pv = parts.arms[a].pivot, sx = parts.arms[a].sx;
          pv.rotation.x = Math.sin(now / 135 + a * Math.PI) * 0.48;
          pv.rotation.z += (sx * 0.16 - pv.rotation.z) * 0.15;
        }
        if (parts.legs) for (let l = 0; l < parts.legs.length; l++) {
          const lg = parts.legs[l]; lg.rotation.x = Math.sin(now / 135 + l * Math.PI) * 0.48; lg.position.y = 0.66;
        }
        if (parts.head) parts.head.rotation.x = 0.20;
      }
      const anim = { id: 0, mode: 'left', reason: lv.reason || 'expired', slot: lv.slot, rub: 0, sway: 0, stamp: 0, blows: 0, clip: '' };
      if (lv.slot >= 0 && lv.slot < 3 && !custObjs[lv.slot]) G.custAnim[lv.slot] = anim;
    }
  }
  for (let i = 0; i < 3; i++) {
    if (!custObjs[i]) W.custGroups[i].visible = leaving.some((lv) => lv.group.parent === W.custGroups[i]);
  }
  G.shadows.customers = W.custGroups.reduce((n, grp, idx) => n + ((custObjs[idx] || leaving.some((lv) => lv.slot === idx)) ? 1 : 0), 0);
}
function st_enter(cur, g, now) {
  const W2 = W;
  cur.fromX = (cur.dir > 0 ? 1 : -1) * 2.6;
  cur.fromZ = 1.1;
  cur.dirSign = cur.dir;
}

// =============================================================
// v36: 골목 행인 — 엔진·ui 훅 연결 + 디버그
// =============================================================
function updateWalkers(now, dt) {
  if (!W || !W.walkers) return;
  Walkers.update(now, dt, { W: G.W, H: G.H, project, world: W });
}
export function resetWalkers() { try { Walkers.reset(S.now || performance.now()); } catch (e) {} }
export function requestWalkIn(slot, remainMs) { try { return Walkers.request(slot, remainMs, S.now || performance.now()); } catch (e) { return false; } }
export function cancelWalkIn(slot, why) { try { return Walkers.cancel(slot, why, S.now || performance.now()); } catch (e) { return false; } }
export function walkerGlance(idx, ms) { try { return Walkers.forceGlance(idx, S.now || performance.now(), ms); } catch (e) { return false; } }
export function walkerVisit(slot, dwellMs) { try { return Walkers.forceVisit(slot, dwellMs, S.now || performance.now()); } catch (e) { return false; } }
// v36: 손님 퇴장 연출(골목으로 걸어 나감) 얇은 디버그 훅
export function departureDebug() {
  const now = S.now || performance.now();
  return {
    log: (G.departLog || []).slice(-10),
    leaving: leaving.map((lv) => ({ slot: lv.slot, reason: lv.reason || '', served: !!lv.served, t: +(((now - lv.t0) / (lv.dur || CUST_LEAVE_MS))).toFixed(3), x: +lv.group.position.x.toFixed(3), z: +lv.group.position.z.toFixed(3), rotY: +lv.group.rotation.y.toFixed(3), y: +lv.group.position.y.toFixed(3) })),
    custAnim: G.custAnim.map((a) => a ? { mode: a.mode, clip: a.clip || '', blows: a.blows || 0, reason: a.reason || '' } : null),
    custLeave: (S.custLeave || []).map((x) => x ? { reason: x.reason, id: x.id, at: x.at } : null),
  };
}
export function walkerDebug() {
  const now = S.now || performance.now();
  let st = { ready: false, walkers: [], hints: [] };
  try { st = Walkers.debug(now); } catch (e) {}
  const proj = {};
  try {
    for (const w of st.walkers || []) {
      const head = project(w.x, LAYOUT.groundY + (w.height || 1.56), w.z);
      const feet = project(w.x, LAYOUT.groundY, w.z);
      proj[w.i] = { head: { x: +head.x.toFixed(1), y: +head.y.toFixed(1) }, feet: { x: +feet.x.toFixed(1), y: +feet.y.toFixed(1) }, screenH: +(feet.y - head.y).toFixed(1), onScreenX: head.x >= 0 && head.x <= G.W };
    }
  } catch (e) {}
  const worldHints = st.hints || [];
  return Object.assign({}, st, {
    W: G.W, H: G.H, worldHints, hints: (G.walkerHints || []).slice(), proj,
    departLog: (G.departLog || []).slice(-10),
    leaving: leaving.map((lv) => ({ slot: lv.slot, reason: lv.reason || '', served: !!lv.served, t: +(((now - lv.t0) / (lv.dur || CUST_LEAVE_MS))).toFixed(3), x: +lv.group.position.x.toFixed(3), z: +lv.group.position.z.toFixed(3), rotY: +lv.group.rotation.y.toFixed(3) })),
  });
}

// ---------------------------------------------------------------
// v36: 골목 행인 관심 말풍선 — 머리 위 작은 칩(❗ 호떡! / 👀 호떡?) · 기존 HUD·사인·배지와 겹치면 비켜 그린다
// ---------------------------------------------------------------
function drawWalkerHints(ctx, now) {
  G.walkerHints = [];
  if (!Walkers.readyState()) return;
  const Wp = G.W, Hp = G.H;
  const list = Walkers.hints(now);
  if (!list || !list.length) return;
  const maxY = Math.max(30, Math.min(Hp * 0.46, (G.plate ? G.plate.y : Hp * 0.4) - 30));
  for (const h of list) {
    if ((h.alpha || 0) < 0.25) continue;
    ctx.font = '800 10px Jua, "Noto Sans KR", sans-serif';
    const tw = Math.ceil(ctx.measureText(h.text).width) + 16, bh = 17;
    const p = project(h.wx, h.wy, h.wz);
    if (p.z > 1) continue;
    const baseX = clamp(p.x - tw / 2, 6, Math.max(6, Wp - tw - 6));
    const baseY = clamp(p.y - 6, 30, maxY);
    const cands = [[baseX, baseY], [baseX - tw * 0.4 - 8, baseY], [baseX + tw * 0.4 + 8, baseY], [baseX, baseY - bh - 6], [baseX + 20, baseY - bh - 6], [baseX - 20, baseY - bh - 6], [baseX, baseY + bh + 6]];
    let px = baseX, py = baseY, ok = false;
    for (const c of cands) {
      const x0 = clamp(c[0], 6, Math.max(6, Wp - tw - 6)), y0 = clamp(c[1], 30, maxY);
      if (!occHitRect(x0, y0, tw, bh, 2)) { px = x0; py = y0; ok = true; break; }
    }
    if (!ok) { px = baseX; py = baseY; }
    const stl = h.kind === 'visit'
      ? { fs: 10, bh: bh, bg: 'rgba(64, 34, 4, 0.95)', border: 'rgba(255, 214, 90, 0.98)', fg: '#fff2b8', kind: 'walkerHint', id: h.i }
      : { fs: 10, bh: bh, bg: 'rgba(22, 26, 42, 0.90)', border: 'rgba(170, 196, 240, 0.85)', fg: '#e6eeff', kind: 'walkerHint', id: h.i };
    badgeChip(ctx, px + tw / 2, py, h.text, stl);
    G.walkerHints.push({ i: h.i, kind: h.kind, text: h.text, x: +px.toFixed(1), y: +py.toFixed(1), w: tw, h: bh, alpha: h.alpha, slot: h.slot });
  }
}

// v11: 길고양이·비둘기 업데이트 제거 (PEST_ENABLED=false)

// ---------------------------------------------------------------
// 화재 · 소화기 · 돌풍 · 공격 발사체 · 경쟁 트럭
// ---------------------------------------------------------------
function updateFireAndExt(now, dt) {
  const f = S.fire;
  const active = !!(f && f.active);
  W.fireGroup.visible = active;
  if (active) {
    const fx = wx(f.x), fz = wz(f.y);
    W.fireGroup.position.set(fx, LAYOUT.plateY, fz);
    for (const fl of W.flames) {
      const s = 0.75 + 0.35 * Math.sin(now / 80 + fl.ph) + 0.2 * Math.sin(now / 37 + fl.ph * 2.3);
      fl.m.scale.set(0.9 + 0.15 * Math.sin(now / 60 + fl.ph), Math.max(0.4, s), 0.9 + 0.15 * Math.cos(now / 70 + fl.ph));
      fl.m.position.y = fl.baseY * (0.8 + 0.3 * s);
      fl.m.rotation.y = now / 300 + fl.ph;
    }
    W.fireLight.intensity = 3.0 + Math.sin(now / 55) * 1.2;
    W.fireGlow.material.opacity = 0.55 + 0.2 * Math.sin(now / 70);
    if (!prevFire) { camState.bump = Math.min(1, camState.bump + 0.6); }
  }
  prevFire = active;
  // 3D 소화기 기울임 + 하얀 분말 파티클 분사
  const extG = W.extinguisher;
  const spraying = active && S.ext && S.ext.down;
  // 주의: S.ext.x/y 는 클라이언트 좌표 → 캔버스 px → 철판 정규화
  let aimN = null;
  if (spraying) {
    const cc = clientToCanvas(S.ext.x, S.ext.y);
    aimN = pxToNorm(cc.x, cc.y);
  }
  if (spraying && aimN) {
    extG.rotation.z = 0.35 + Math.sin(now / 60) * 0.05; extG.rotation.x = -0.25;
    extG.position.y = LAYOUT.bench.ext.y + 0.02;
  } else {
    extG.rotation.z += (0 - extG.rotation.z) * Math.min(1, dt / 120);
    extG.rotation.x += (0 - extG.rotation.x) * Math.min(1, dt / 120);
    extG.position.y += (LAYOUT.bench.ext.y - extG.position.y) * Math.min(1, dt / 120);   // v37: 분사 후 브래킷 걸이 높이로 원위치
  }
  W.powder.visible = spraying;
  if (spraying && aimN) {
    const nozW = new THREE.Vector3(-0.13, -0.19, 0.17).applyMatrix4(extG.matrixWorld); // 대략 노즐 위치
    const tgt = new THREE.Vector3(wx(aimN.x), LAYOUT.plateY + 0.05, wz(aimN.y));
    const u = W.powder.userData, pos = u.pos;
    for (let i = 0; i < u.N; i++) {
      const sd = u.seeds[i];
      const k = ((now / 900 * (0.8 + sd[0] * 0.6) + sd[1]) % 1);
      const spread = k * 0.16;
      pos[i * 3] = nozW.x + (tgt.x - nozW.x) * k + (sd[0] - 0.5) * spread;
      pos[i * 3 + 1] = nozW.y + (tgt.y - nozW.y) * k + (sd[1] - 0.5) * spread + Math.sin(k * 3.14) * 0.05;
      pos[i * 3 + 2] = nozW.z + (tgt.z - nozW.z) * k + (sd[2] - 0.5) * spread;
    }
    W.powder.geometry.attributes.position.needsUpdate = true;
  }
  // 기름 붓기 연출 (v19: 기름병이 들려 철판 쪽으로 기울며 금빛 기름 줄기 · 방울 · 스플래시)
  //   · 연속 보충(쿨다운 380ms 마다 재탕): 새 붓기가 들어오면 t0 가 갱신되어 기울임이 유지된다(팝 없이 이어 붓기).
  const pourAge = now - (S.oilWave ? S.oilWave.t0 : -99999);
  const P_IN = 130, P_HOLD = 640, P_TAIL = 940;
  let pk = 0, pPhase = 'idle';
  if (pourAge >= 0 && pourAge < P_IN) { pk = pourAge / P_IN; pPhase = 'tilt'; }
  else if (pourAge >= P_IN && pourAge < P_HOLD) { pk = 1; pPhase = 'pour'; }
  else if (pourAge >= P_HOLD && pourAge < P_TAIL) { pk = 1 - (pourAge - P_HOLD) / (P_TAIL - P_HOLD); pPhase = 'return'; }
  if (oilPourHold != null) { pk = oilPourHold; pPhase = oilPourHold >= 1 ? 'pour' : (oilPourHold <= 0.02 ? 'idle' : 'tilt'); }   // 테스트/스크린샷 고정
  const e = pk <= 0 ? 0 : (pk >= 1 ? 1 : pk * pk * (3 - 2 * pk));
  const pouring = e > 0.02;
  const ob = W.oilBottle;
  const BP = LAYOUT.bench;
  const pourTgt = _pourTgt.set(0, LAYOUT.plateY + 0.02, -0.42);
  if (pouring) {
    ob.position.set(BP.oil.x, BP.oil.y + 0.10 * e, BP.oil.z - 0.06 * e);
    ob.rotation.x = -1.02 * e; ob.rotation.y = 0.12 * e; ob.rotation.z = -0.20 * e;
  } else {
    const kk = Math.min(1, dt / 100);
    ob.rotation.x += (0 - ob.rotation.x) * kk; ob.rotation.y += (0 - ob.rotation.y) * kk; ob.rotation.z += (0 - ob.rotation.z) * kk;
    ob.position.x += (BP.oil.x - ob.position.x) * kk; ob.position.y += (BP.oil.y - ob.position.y) * kk; ob.position.z += (BP.oil.z - ob.position.z) * kk;
  }
  // 병 주둥이 위치 — 기운 병을 따라 움직인다
  const spout = _pourSpout.set(0, 0.255, 0).applyEuler(ob.rotation).add(ob.position);
  const spLen = spout.distanceTo(pourTgt);
  if (pouring) {
    const dir = _pourDir.copy(pourTgt).sub(spout).normalize();
    const mid = _pourMid.copy(spout).add(pourTgt).multiplyScalar(0.5);
    const q = _pourQ.setFromUnitVectors(_AX_Y, dir);
    const gw = 0.8 + 0.3 * e;
    for (const m of [W.oilStream, W.oilStreamGlow]) {
      if (!m) continue;
      m.visible = true; m.position.copy(mid); m.quaternion.copy(q);
      m.scale.set(m === W.oilStreamGlow ? gw : 1, spLen, m === W.oilStreamGlow ? gw : 1);
    }
    if (W.oilStreamMat) W.oilStreamMat.opacity = 0.80 + 0.16 * Math.sin(now / 45);
    const D = W.oilDrops;
    if (D) {
      D.visible = e > 0.5; const u = D.userData, dpos = u.pos, n = Math.min(u.N, Math.round(u.N * e));
      for (let i = 0; i < u.N; i++) {
        if (i >= n) { dpos[i * 3 + 1] = -50; continue; }
        const k = ((now / 360 + i / u.N) % 1);
        dpos[i * 3] = spout.x + (pourTgt.x - spout.x) * k + Math.sin(k * 9 + i * 1.7) * 0.010;
        dpos[i * 3 + 1] = spout.y + (pourTgt.y - spout.y) * k - Math.sin(Math.PI * k) * 0.016;
        dpos[i * 3 + 2] = spout.z + (pourTgt.z - spout.z) * k + Math.cos(k * 7 + i) * 0.007;
      }
      D.geometry.attributes.position.needsUpdate = true;
      D.material.opacity = 0.75 + 0.20 * Math.sin(now / 60);
    }
    if (W.oilSplash) {
      const ss = 0.30 + 0.20 * (0.5 + 0.5 * Math.sin(now / 55));
      W.oilSplash.position.set(pourTgt.x, pourTgt.y + 0.01, pourTgt.z);
      W.oilSplash.scale.set(ss * 1.5, ss, 1); W.oilSplash.material.opacity = 0.70 * e;
    }
    // 착지 지점 기름 튐 스파크 (붓는 동안 계속)
    if (S.phase === 'play' && now >= (oilSparkNextAt || 0)) { oilSparkNextAt = now + 75; burstSparks(pourTgt.x + (Math.random() - 0.5) * 0.4, pourTgt.z + (Math.random() - 0.5) * 0.14, 2, 0.8); G.particles.bursts.pour = (G.particles.bursts.pour || 0) + 1; }
  } else {
    if (W.oilStream) W.oilStream.visible = false;
    if (W.oilStreamGlow) W.oilStreamGlow.visible = false;
    if (W.oilDrops) W.oilDrops.visible = false;
    if (W.oilSplash) W.oilSplash.material.opacity = 0;
  }
  // 기름 물결 링 (붓는 동안 반복으로 퍼진다)
  const rp = W.oilRipple;
  if (pourAge >= 0 && pourAge < P_TAIL) {
    const rk = pPhase === 'pour' ? ((pourAge - P_IN) % 430) / 430 : (pourAge < P_IN ? pourAge / P_IN : (pourAge - P_HOLD) / (P_TAIL - P_HOLD));
    rp.material.opacity = (pPhase === 'return' ? e : 1) * (1 - rk) * 0.85; rp.scale.setScalar(0.4 + rk * 3.2);
  } else rp.material.opacity = 0;
  G.oilPour = { active: pouring && pPhase !== 'return', phase: pPhase === 'return' ? 'pour' : pPhase, k: +e.toFixed(3), bottleTilt: +ob.rotation.x.toFixed(3), bottleLift: +ob.position.y.toFixed(3), bottleZ: +ob.position.z.toFixed(3), streamVisible: !!(W.oilStream && W.oilStream.visible), streamLen: +spLen.toFixed(3), drops: (W.oilDrops && W.oilDrops.visible) ? W.oilDrops.userData.N : 0, splash: W.oilSplash ? +W.oilSplash.material.opacity.toFixed(3) : 0, pours: S.stats ? S.stats.oilPours : 0, targetX: pourTgt.x, targetZ: pourTgt.z };
}
let oilSparkNextAt = 0;
let oilPourHold = null;   // 테스트/스크린샷용: 0..1 로 고정하면 기름 붓기 자세를 그 지점에 붙잡아 둔다(실시간 플레이에는 영향 0)
export function setOilPourHold(k) { oilPourHold = (k === null || k === undefined || k === '') ? null : Math.max(0, Math.min(1, Number(k) || 0)); return oilPourHold; }
const _AX_Y = new THREE.Vector3(0, 1, 0);
const _pourTgt = new THREE.Vector3(), _pourSpout = new THREE.Vector3(), _pourDir = new THREE.Vector3(), _pourMid = new THREE.Vector3(), _pourQ = new THREE.Quaternion();

function updateEnv(now, dt) {
  const t = now / 1000;
  // 눈송이
  {
    const u = W.snow.userData, pos = u.pos;
    const gust = !!(S.gust && !S.gust.closed && S.phase === 'play');
    for (let i = 0; i < u.N; i++) {
      const sp = u.vel[i * 2];
      pos[i * 3 + 1] -= sp * 0.55 * dt / 1000;
      pos[i * 3] += Math.sin(t * 0.7 + u.vel[i * 2 + 1]) * 0.14 * dt / 1000 + (gust ? 2.4 * dt / 1000 : 0);
      if (pos[i * 3 + 1] < 0.08) { pos[i * 3 + 1] = 5.6; pos[i * 3] = -7 + Math.random() * 14; pos[i * 3 + 2] = -10 + Math.random() * 12.5; }
      if (pos[i * 3] > 7) pos[i * 3] -= 14;
    }
    W.snow.geometry.attributes.position.needsUpdate = true;
  }
  // 돌풍 눈보라 + 천막 펄럭임
  const gustOn = !!(S.gust && !S.gust.closed && S.phase === 'play');
  W.gustSnow.visible = gustOn;
  if (gustOn) {
    const u = W.gustSnow.userData, pos = u.pos;
    for (let i = 0; i < u.N; i++) {
      pos[i * 3] += u.vel[i] * dt / 1000;
      pos[i * 3 + 1] += Math.sin(t * 9 + i) * 0.006;
      if (pos[i * 3] > 6) { pos[i * 3] = -6; pos[i * 3 + 2] = -6 + Math.random() * 8; }
    }
    W.gustSnow.geometry.attributes.position.needsUpdate = true;
  }
  // 천막 정점 파동
  if (W.awning) {
    const geo = W.awning.geometry, base = W.awningBase;
    const arr = geo.attributes.position.array;
    const amp = gustOn ? 0.085 : 0.010;
    let maxAmp = 0;
    for (let i = 0; i < arr.length; i += 3) {
      const bx = base[i], by = base[i + 1];
      const dist = clamp((0.26 - by) / 0.52, 0, 1);        // 아래로 갈수록 크게 펄럭
      arr[i + 2] = Math.sin(bx * 9 + t * (gustOn ? 20 : 2.4)) * amp * dist + Math.sin(t * (gustOn ? 13 : 1.4) + bx * 4) * amp * 0.5 * dist;
      arr[i + 1] = by + (gustOn ? Math.sin(bx * 7 + t * 16) * 0.03 * dist : 0);
      if (Math.abs(arr[i + 2]) > maxAmp) maxAmp = Math.abs(arr[i + 2]);
    }
    G.awningAmp = maxAmp;
    geo.attributes.position.needsUpdate = true;
  }
  // v24: 평판·업그레이드 꾸미기 상태 — 레벨이 바뀌면 배치·avoid 를 다시 계산
  {
    const st = currentDecorState();
    if (!G.decor || G.decor.level !== st.level || G.decor.stars !== st.stars || G.decor.upgCount !== st.upgCount) refreshOverlayLayout();
    const D = W.decor;
    if (D) {
      D.banner.visible = st.level >= 2;
      const lvOn = st.level >= 1;
      for (let i = 0; i < D.lights.length; i++) {
        const l = D.lights[i]; const on = lvOn && i < st.lights;
        l.mesh.visible = on; l.glow.visible = on;
        if (on) {
          const tw = 0.62 + 0.38 * Math.sin(t * 2.6 + l.ph);
          l.glow.material.opacity = 0.55 + 0.4 * tw;
          l.glow.material.color.setHex(0xffb23a);
          l.mesh.material.color.setHex(0xffd45e);
          l.mesh.scale.setScalar(0.88 + 0.18 * tw);
        }
      }
    }
  }
  // ===== v29: 트럭 3D 업그레이드 3종 표시 + 3D 메뉴판 해금 메뉴 연동 =====
  {
    const u = (S.mode === 'sim' ? S.upg : null) || {};
    const U = W.truckUpg;
    const simOn = S.mode === 'sim';
    const showStove = simOn && !!u.stove, showNeon = simOn && !!u.neon, showStand = simOn && !!u.stand;
    if (U) {
      if (U.stove) {
        U.stove.visible = showStove;
        if (showStove) {
          U.stoveGlow.material.opacity = 0.62 + 0.28 * Math.sin(t * 5.2);
          U.stoveGlow.material.color.setHex(0xff8a3a);
          U.stoveSteam.material.opacity = 0.24 + 0.12 * Math.sin(t * 1.8 + 0.7);
        }
      }
      if (U.stand) {
        U.stand.visible = showStand;
        if (showStand) {
          U.standSteam.material.opacity = 0.30 + 0.16 * Math.sin(t * 2.1 + 1.3);
          U.standSteam.position.y = 1.20 + 0.04 * Math.sin(t * 1.4);
        }
      }
      if (U.neon) {
        U.neon.visible = showNeon;
        if (showNeon) {
          const pulse = 0.86 + 0.14 * Math.sin(t * 4.6 + Math.sin(t * 1.7));
          U.neonMat.opacity = pulse;
          U.neonGlow.material.opacity = 0.42 + 0.20 * Math.sin(t * 3.9);
          U.neonGlow.material.color.setHex(0xffc83a);
          U.neon.scale.setScalar(1 + 0.012 * Math.sin(t * 2.4));
        }
      }
      G.truckUpg = { stove: !!(U.stove && U.stove.visible), neon: !!(U.neon && U.neon.visible), stand: !!(U.stand && U.stand.visible),
        stoveParts: U.stove ? U.stove.children.length : 0, standParts: U.stand ? U.stand.children.length : 0, neonParts: U.neon ? U.neon.children.length : 0 };
    } else { G.truckUpg = { stove: false, neon: false, stand: false }; }
    // 3D 메뉴판 — 기본 4종(꿀·씨앗·치즈·고구마)에서 시뮬에서 신메뉴가 해금되면 5~6종으로 다시 그린다 (솔로 게임은 기본 4종 그대로)
    const um = simOn ? unlockedNewMenus(u) : ['sweet'];
    const mkey = um.join(',');
    if (mkey !== lastMenuKey) {
      lastMenuKey = mkey;
      const list = [...ING_ORDER, ...um].map((id) => {
        const ing = ING[id]; const nm = (id === 'choco' || id === 'icecream') ? ing.name : ing.name + ' 호떡';
        return [nm, fmtWon(ing.price), '#' + (ing.tint || 0xf3c465).toString(16).padStart(6, '0')];
      });
      if (W.interior && W.interior.setMenus) { W.interior.setMenus(list); G.menuBoard = { key: mkey, items: list }; }
      if (W.interior) { W.interior.menuList = list; }
    }
  }
  // 화구 글로우 · v24 피버 타임(5콤보) 3D 황금 조명
  const fever = S.phase === 'play' && now < S.feverUntil;
  // 전구 반짝임 (피버 중에는 모든 전구가 따뜻한 황금빛으로 강조)
  const feverPulse = 0.5 + 0.5 * Math.sin(t * 8.5);
  for (const b of W.bulbs) {
    const tw = 0.62 + 0.38 * Math.sin(t * 2.2 + b.ph);
    b.glow.material.opacity = (fever ? 0.78 : 0.55) + (fever ? 0.22 : 0.4) * tw;
    b.glow.material.color.setHex(fever ? 0xffb52e : b.col);
    b.mesh.material.color.setHex(fever ? 0xffe066 : b.col);
    b.mesh.scale.setScalar((fever ? 1.0 : 0.86) + 0.18 * tw);
  }
  W.warm1.color.setHex(fever ? 0xffd24a : 0xffb160);
  W.warm1.intensity = fever ? (8.6 + 0.9 * Math.sin(t * 7.2)) : (6.2 + Math.sin(t * 1.7) * 0.30);
  W.griddleLight.color.setHex(fever ? 0xffc43a : 0xff8a3a);
  W.griddleLight.intensity = (fever ? 4.6 : 2.75) + Math.sin(t * (fever ? 6.0 : 2.0)) * (fever ? 0.5 : 0.22);
  if (W.amb) { W.amb.color.setHex(fever ? 0x3a2a12 : 0x222633); W.amb.intensity = fever ? 0.48 : 0.30; }
  // v19: 후드 LED 스트립·트랙 캔·네온 — 은은한 호흡(피버 중에는 황금빛으로 강조)
  let feverNeon = '#ffcf7a', feverLens = '#ffe2a8', feverLed = '#ffd58c';
  if (W.interior) {
    const it = W.interior;
    for (let i = 0; i < it.hoodGlow.length; i++) {
      it.hoodGlow[i].material.opacity = (fever ? 0.30 : 0.10) + (fever ? 0.14 : 0.05) * Math.sin(t * (fever ? 6.0 : 2.1) + i * 0.9);
      it.hoodGlow[i].material.color.setHex(fever ? 0xffc83a : 0xffb860);
    }
    for (let i = 0; i < it.canGlows.length; i++) {
      const cg = it.canGlows[i];
      cg.material.opacity = (fever ? 0.86 : 0.62) + 0.12 * Math.sin(t * 3.3 + i * 1.4);
      cg.material.color.setHex(fever ? 0xffc42e : 0xffc06a);
      const cs = (fever ? 0.30 : 0.24) + 0.025 * Math.sin(t * 2.8 + i); cg.scale.set(cs, cs, 1);
    }
    if (it.hoodLed && it.hoodLed.material) { it.hoodLed.material.color.setHex(fever ? 0xffe45a : 0xffd58c); }
    if (it.cans && it.cans.length && it.cans[0].children[1] && it.cans[0].children[1].material) it.cans[0].children[1].material.color.setHex(fever ? 0xffd23a : 0xffe2a8);
    if (it.neonGlow) {
      it.neonGlow.material.opacity = (0.24 + 0.08 * Math.sin(t * 5.2) + 0.05 * Math.sin(t * 17.3)) + (fever ? 0.26 + 0.10 * feverPulse : 0);
      it.neonGlow.material.color.setHex(fever ? 0xffc42e : 0xff9a4a);
    }
    if (it.neonR && it.neonR.material) {
      it.neonR.material.opacity = 0.88 + 0.12 * Math.sin(t * 6.4 + Math.sin(t * 1.3));
      // v29: ✨ 황금 네온 간판 업그레이드 → 오른쪽 OPEN 네온도 황금빛으로 물든다
      it.neonR.material.color.setHex(fever ? 0xffe27a : ((S.mode === 'sim' && S.upg && S.upg.neon) ? 0xffd84a : 0xffffff));
    }
    if (it.menuMat) it.menuMat.emissiveIntensity = 0.52 + 0.06 * Math.sin(t * 1.9) + (fever ? 0.30 : 0);
    if (it.hoodLed && it.hoodLed.material) feverLed = '#' + it.hoodLed.material.color.getHexString();
    if (it.cans && it.cans.length && it.cans[0].children[1]) feverLens = '#' + it.cans[0].children[1].material.color.getHexString();
    if (it.neonR && it.neonR.material) feverNeon = '#' + it.neonR.material.color.getHexString();
  }
  G.feverFx = { on: !!fever, warm1: '#' + W.warm1.color.getHexString(), warm1Intensity: +W.warm1.intensity.toFixed(2),
    griddle: '#' + W.griddleLight.color.getHexString(), griddleIntensity: +W.griddleLight.intensity.toFixed(2),
    bulb: fever ? '#ffe066' : ('#' + W.bulbs[0].col.toString(16).padStart(6, '0')), hoodLed: feverLed, canLens: feverLens, neon: feverNeon,
    neonGlowOpacity: W.interior && W.interior.neonGlow ? +W.interior.neonGlow.material.opacity.toFixed(2) : 0,
    amb: W.amb ? '#' + W.amb.color.getHexString() : '', pulse: +feverPulse.toFixed(2) };
  W.heatGlow.material.opacity = (fever ? 0.62 : 0.34) + Math.sin(t * 2.4) * 0.05;
  // 기름 반사광 — v9: 기름이 마르면 광택이 확연히 메말라 보이게(2차 곡선 · 부족 구간은 거의 사라짐)
  const oilSheenMat = W.oilSheen.material;
  let sheenOp;
  if (S.oil < OIL_LOW) sheenOp = 0.012 + clamp(S.oil / OIL_LOW, 0, 1) * 0.028;                 // 메마름 0.012~0.04
  else if (S.oil < OIL_WARN) sheenOp = 0.05 + ((S.oil - OIL_LOW) / (OIL_WARN - OIL_LOW)) * 0.07; // 0.05~0.12
  else { const k = clamp((S.oil - OIL_WARN) / Math.max(1, OIL_MAX - OIL_WARN), 0, 1); sheenOp = 0.12 + Math.pow(k, 1.6) * 0.28; } // 0.12~0.40
  oilSheenMat.opacity = sheenOp;
  // 메마른 철판은 광택 색도 탁하게(따뜻한 황금빛 → 회갈색)
  if (S.oil < OIL_LOW) oilSheenMat.color.setRGB(0.62, 0.5, 0.4); else if (S.oil < OIL_WARN) oilSheenMat.color.setRGB(0.86, 0.72, 0.52); else oilSheenMat.color.setRGB(1, 1, 1);
  // v9: 기름병 3D 발광 하이라이트 — 35% 미만이면 펄스, OIL_LOW 미만이면 강한 빨강-주황 펄스
  const oilPulse3d = 0.5 + 0.5 * Math.sin(now / 130);
  const oilMode3d = S.oil < OIL_LOW ? 'low' : (S.oil < OIL_WARN ? 'warn' : 'ok');
  if (W.oilMat) {
    if (oilMode3d === 'low') { W.oilMat.emissive.setHex(0xff3a1a); W.oilMat.emissiveIntensity = 1.1 + 1.4 * oilPulse3d; }
    else if (oilMode3d === 'warn') { W.oilMat.emissive.setHex(0xff9a22); W.oilMat.emissiveIntensity = 0.65 + 0.55 * oilPulse3d; }
    else { W.oilMat.emissive.setHex(0x6b4a00); W.oilMat.emissiveIntensity = 0.6; }
  }
  if (W.oilGlow) {
    const go = oilMode3d === 'low' ? (0.32 + 0.48 * oilPulse3d) : (oilMode3d === 'warn' ? (0.12 + 0.22 * oilPulse3d) : 0);
    W.oilGlow.material.opacity = go;
    W.oilGlow.material.color.setHex(oilMode3d === 'low' ? 0xff5a2a : 0xffc83a);
    const sc = (W.oilGlowBase || 0.44) * (1 + 0.12 * oilPulse3d * (oilMode3d === 'ok' ? 0 : 1));
    W.oilGlow.scale.set(sc, sc, 1);
  }
  G.oilFx = { sheen: +sheenOp.toFixed(4), bottleGlow: W.oilGlow ? +W.oilGlow.material.opacity.toFixed(3) : 0, emissive: W.oilMat ? +W.oilMat.emissiveIntensity.toFixed(3) : 0, mode: oilMode3d };
  // 도마 생반죽 (v10: 반죽을 철판에 올릴 때 살짝 줄었다가 다시 차오르는 모션)
  const task = S.bench.task;
  const doughOn = !!S.bench.dough;
  if (doughWasDough === false && doughOn) doughGrowT0 = now;
  doughWasDough = doughOn;
  let doughTarget = 1, doughPhase = 'idle';
  if (doughOn) {
    if (task) {
      const tk = clamp((now - task.t0) / (task.dur || 460), 0, 1);
      if (tk >= 0.28) { const kk = clamp((tk - 0.28) / 0.40, 0, 1); doughTarget = 1 - 0.42 * kk; doughPhase = 'shrink'; }
      else doughPhase = 'mix';
    } else if (doughGrowT0 >= 0 && now - doughGrowT0 < 520) {
      const kk = clamp((now - doughGrowT0) / 520, 0, 1);
      doughTarget = 0.58 + 0.42 * (1 - Math.pow(1 - kk, 3)) + Math.sin(Math.PI * kk) * 0.10;
      doughPhase = 'grow';
    } else doughGrowT0 = -1;
  } else { doughTarget = 0.5; doughPhase = 'empty'; }
  doughScale += (doughTarget - doughScale) * Math.min(1, dt / 55);
  // ===== v25: 도마 위 직접 빚기 3단계 — ① 펴기(밀대) → ② 속 넣기(숟가락) → ③ 오므리기(꼭지) =====
  const sh = S.bench.shape || { step: 0, ing: null, extra: false };
  const bstep = (doughOn && !task) ? (sh.step || 0) : 0;
  const bIng = ING[(bstep > 0 ? sh.ing : S.fill) || 'honey'] || ING.honey;
  const bAge = bstep > 0 ? Math.max(0, now - (sh.t0 || now)) : 0;
  const bK = clamp(bAge / BOARD_STEP_MS, 0, 1);
  const bE = 1 - Math.pow(1 - bK, 3);
  // v34: 속재료 스쿱 모션 — 그릇에 담그기 → 한 숟갈 떠서 이동 → 반죽 위에서 붓기
  const scMs = Math.max(1, sh.scoopMs || FILL_SCOOP_MS);
  const scAge = (bstep === 2 && sh.scoopT0) ? Math.max(0, now - sh.scoopT0) : 1e9;
  const scOn = bstep === 2 && scAge < scMs;
  const scK = clamp(scAge / scMs, 0, 1);
  const pourOn = bstep === 2 && (sh.scoopT0 ? scAge >= scMs * FILL_POUR_K : true);
  const scKind = sh.scoopKind || 'fill';
  const scIng = ING[sh.scoopIng || sh.ing || S.fill || 'honey'] || ING.honey;
  let tsx, tsy, tsz;
  if (bstep === 0) { tsx = doughScale; tsy = 0.5 + 0.5 * doughScale; tsz = doughScale; boardVis.sx = tsx; boardVis.sy = tsy; boardVis.sz = tsz; }
  else if (bstep === 1) { tsx = 1 + 0.62 * bE; tsy = 1 - 0.70 * bE; tsz = tsx; }
  else if (bstep === 2) { tsx = 1.54 + 0.05 * Math.sin(Math.PI * bK); tsy = 0.36 + 0.03 * Math.sin(Math.PI * bK); tsz = tsx; }
  else { const fE = 1 - Math.pow(1 - clamp(bAge / BOARD_STEP_MS, 0, 1), 3); tsx = 1.54 + (1.08 - 1.54) * fE; tsy = 0.36 + (0.84 - 0.36) * fE; tsz = tsx; }
  if (bstep > 0) {
    const kk = Math.min(1, dt / 42);
    boardVis.sx += (tsx - boardVis.sx) * kk; boardVis.sy += (tsy - boardVis.sy) * kk; boardVis.sz += (tsz - boardVis.sz) * kk;
  }
  W.doughBall.visible = true;
  W.doughBall.scale.set(boardVis.sx, boardVis.sy, boardVis.sz);
  // v29: 도마 반죽 색감을 선택한 맛 반죽 색(ING.dough)으로 물들인다 — 6종이 도마에서부터 다르게 보인다
  if (W.doughBallMat) {
    const bt = (bstep > 0 ? bIng.dough : '#f3e3c2');
    W.doughBallMat.color.set(bt); W.doughBallMat.color.lerp(_colA.set(0xffffff), 0.18);
    if (W.doughBallMat2) { W.doughBallMat2.color.set(bt); W.doughBallMat2.color.lerp(_colA.set(0xffffff), 0.55); }
  }
  // v35: 조리대의 속재료 통 — 지금 고른 재료의 통만 보인다(넣는 중이면 넣는 재료의 통 · 예: 씨앗 반죽에 꿀 듬뿍 → 꿀 병)
  const jarId = scOn ? scIng.id : (ING[S.fill || 'honey'] ? (S.fill || 'honey') : 'honey');
  if (W.bowlFillMat) {
    const bi = ING[jarId] || ING.honey;
    W.bowlFillMat.color.set(bi.fill); W.bowlFillMat.emissive.set(bi.fill); W.bowlFillMat.emissiveIntensity = 0.34 + 0.05 * Math.sin(t * 3.2);
    if (W.fillJars) for (const k in W.fillJars) W.fillJars[k].g.visible = k === jarId;
  }
  const bounce = task ? 0.02 + 0.03 * Math.sin(clamp((now - task.t0) / (task.dur || 460), 0, 1) * Math.PI) : (doughPhase === 'grow' ? 0.01 * Math.sin(Math.PI * clamp((now - doughGrowT0) / 520, 0, 1)) : (bstep === 3 ? 0.006 * Math.sin(t * 4.2) : Math.sin(t * 2.2) * 0.004));
  W.doughBall.position.y = LAYOUT.bench.board.y + 0.032 + bounce;
  W.doughBall.rotation.y = task ? (now - task.t0) / 90 : (bstep === 1 ? 0 : 0);
  // 속(소) 덩이 — 2단계에서 보이고, ✨ 속 듬뿍(extra)이면 두 덩이로 더 크게
  if (W.boardFill) {
    // v34: 스쿱 모션이 반죽에 닿은 뒤(pourOn)에 속 덩이가 나타난다 — ✨ 속 듬뿍(두 번째 스쿱) 중엔 첫 덩이가 계속 보인다
    const extraSc = scKind === 'extra';
    const fillOn = bstep === 2 && (extraSc ? true : pourOn);
    W.boardFill.visible = fillOn;
    if (fillOn) {
      const popK = pourOn ? clamp((scAge - scMs * FILL_POUR_K) / 280, 0, 1) : 0;
      const pop = pourOn ? 1 + 0.30 * Math.sin(Math.PI * popK) : 1;
      const fs = (sh.extra ? 1.18 : 1.0) * pop;
      W.boardFill.scale.set(fs, fs * (sh.extra ? 1.22 : 1.0), fs);
      W.boardFill.position.set(LAYOUT.bench.board.x, LAYOUT.bench.board.y + 0.032 + 0.050 + 0.004 * Math.sin(t * 3.4), LAYOUT.bench.board.z);
      W.boardFillMat.color.set(bIng.fill);
      W.boardFillMat.emissive.set(bIng.fill);
      W.boardFillMat.emissiveIntensity = sh.extra ? (0.45 + 0.35 * Math.sin(t * 6.2)) : 0.30;
      if (sh.honey) { W.boardFillMat.emissive.set(0xffa318); W.boardFillMat.emissiveIntensity = 0.55 + 0.25 * Math.sin(t * 5.4); }   // 꿀 듬뿍 = 황금빛 윤기
      if (W.boardFillParts && W.boardFillParts[1]) W.boardFillParts[1].visible = !!sh.extra && pourOn;
      // v29: 속 재료별 3D 입자/토핑 메쉬 — 선택 맛 것만 속 덩이 위에 보인다
      if (W.boardFillBits) {
        for (const k in W.boardFillBits) {
          const fb = W.boardFillBits[k]; const on = (k === bIng.id);
          fb.visible = on;
          if (on) {
            const bs = 0.060 * fs;
            fb.scale.setScalar(bs);
            // 토핑 메쉬는 높이 ≈1(단위 호떡) 기준이라 0.985*bs 만큼 빼야 속 덩이에 붙는다
            fb.position.set(LAYOUT.bench.board.x, LAYOUT.bench.board.y + 0.032 + 0.050 + 0.036 * fs - 0.985 * bs + 0.004 * Math.sin(t * 3.4), LAYOUT.bench.board.z);
          }
        }
      }
    } else if (W.boardFillBits) { for (const k in W.boardFillBits) W.boardFillBits[k].visible = false; }
  }
  // 밀대(펴기 연출) · 숟가락(속 넣기 연출) · 오므린 꼭지
  const rollerOn = bstep === 1 && bAge < BOARD_STEP_MS;
  if (W.boardRoller) {
    W.boardRoller.visible = rollerOn;
    if (rollerOn) {
      const rk = clamp(bAge / BOARD_STEP_MS, 0, 1);
      W.boardRoller.position.set(LAYOUT.bench.board.x + Math.sin(rk * Math.PI * 2) * 0.08, LAYOUT.bench.board.y + 0.032 + 0.060 - 0.03 * Math.sin(Math.PI * rk), LAYOUT.bench.board.z);
      W.boardRoller.rotation.x = rk * Math.PI * 2;
    }
  }
  // v35: 통을 들어 반죽 옆으로 → 숟가락을 통에 넣어 한 술 뜨기 → 반죽 위로 → 기울여 붓기 → 통 내려놓기
  const BOWL = LAYOUT.bench.bowl;
  const kDip_ = 0.40, kCarry_ = 0.62, kPour_ = 0.86;
  let spoonPhase = 'rest', spoonPos = null, blobS = 0, jarHeld = 0;
  const jarTop = (W.fillJarTops && W.fillJarTops[jarId]) || 0.075;
  const ease = (v) => { const q = clamp(v, 0, 1); return q * q * (3 - 2 * q); };
  const bx = LAYOUT.bench.board.x, by = LAYOUT.bench.board.y, bz = LAYOUT.bench.board.z;
  const HOLD = { x: bx + 0.180, y: by + 0.055, z: bz - 0.005 }, TILT = 0.46, BIG = 1.24;
  if (W.bowlProp) {
    const up = scOn ? (scK < 0.20 ? ease(scK / 0.20) : (scK > 0.74 ? 1 - ease((scK - 0.74) / 0.26) : 1)) : 0;
    jarHeld = up;
    W.bowlProp.position.set(BOWL.x + (HOLD.x - BOWL.x) * up, BOWL.y + (HOLD.y - BOWL.y) * up + 0.05 * Math.sin(Math.PI * up), BOWL.z + (HOLD.z - BOWL.z) * up);
    W.bowlProp.rotation.z = TILT * up;
    W.bowlProp.scale.setScalar(1.12 + (BIG - 1.12) * up);
  }
  const mouth = { x: HOLD.x - Math.sin(TILT) * jarTop * BIG, y: HOLD.y + Math.cos(TILT) * jarTop * BIG, z: HOLD.z };
  const dropY = by + 0.032 + 0.140;
  if (W.boardSpoon) {
    if (scOn) {
      spoonPhase = scK < kDip_ ? 'dip' : (scK < kCarry_ ? 'carry' : (scK < kPour_ ? 'pour' : 'lift'));
      let px, py, pz, rx, rz;
      if (scK < kDip_) {                      // ① 들린 통 속에 숟가락을 넣어 한 술 뜨기
        const k1 = clamp((scK - 0.12) / (kDip_ - 0.12), 0, 1);
        const plunge = Math.sin(Math.PI * k1);
        px = mouth.x + 0.012 - 0.024 * ease(k1); pz = mouth.z;
        py = mouth.y + 0.060 - 0.085 * plunge;
        rz = -0.55 * plunge; rx = 0.25;
        blobS = k1 > 0.52 ? clamp((k1 - 0.52) / 0.3, 0, 1) : 0;
      } else if (scK < kCarry_) {             // ② 듬뿍 뜬 채 반죽 위로
        const e = ease((scK - kDip_) / (kCarry_ - kDip_));
        px = mouth.x - 0.012 + (bx - mouth.x + 0.012) * e; pz = mouth.z + (bz - mouth.z) * e;
        py = mouth.y + 0.060 + (dropY - mouth.y - 0.060) * e + 0.030 * Math.sin(Math.PI * e);
        rz = 0; rx = 0.25;
        blobS = 1;
      } else if (scK < kPour_) {              // ③ 반죽 위에서 기울여 붓기
        const k3 = (scK - kCarry_) / (kPour_ - kCarry_);
        px = bx + 0.012 * Math.sin(k3 * Math.PI * 3); pz = bz; py = dropY;
        rz = 0.22 * ease(k3 / 0.45); rx = 0.25 + 0.85 * ease(k3 / 0.45);   // 자루를 축으로 숟가락을 뒤집어 붓는다
        blobS = 1 - clamp((k3 - 0.1) / 0.7, 0, 1);
      } else {                               // ④ 숟가락 거두기
        const k4 = ease((scK - kPour_) / (1 - kPour_));
        px = bx + (BOWL.x - bx) * k4; pz = bz + (BOWL.z - bz) * k4;
        py = dropY + (BOWL.y + jarTop + 0.02 - dropY) * k4 + 0.04 * Math.sin(Math.PI * k4);
        rz = 0.22 * (1 - k4) - 1.70 * k4; rx = 1.10 * (1 - k4) - 0.2 * k4; blobS = 0;
      }
      W.boardSpoon.visible = true;
      W.boardSpoon.position.set(px, py, pz);
      W.boardSpoon.rotation.set(rx, 0, rz);
      W.boardSpoon.scale.setScalar(1.22);
      spoonPos = [+px.toFixed(3), +py.toFixed(3), +pz.toFixed(3)];
    } else {
      // 쉬는 자세: 통에 꽂힌 숟가락 (도마가 비었거나 빚는 중이면 숨김)
      const restOn = !task && !!doughOn;
      W.boardSpoon.visible = restOn;
      if (restOn) {
        W.boardSpoon.position.set(BOWL.x + 0.026, BOWL.y + jarTop * 1.12 - 0.006, BOWL.z - 0.012);
        W.boardSpoon.rotation.set(-0.20, 0.15, -1.75);
        W.boardSpoon.scale.setScalar(0.80);
      }
    }
    if (W.boardScoopBlob) {
      const showBlob = scOn && blobS > 0.03;
      W.boardScoopBlob.visible = showBlob;
      if (showBlob) {
        W.boardScoopBlob.scale.setScalar(0.72 + 0.36 * blobS);
        if (W.boardScoopBlobMat) {
          const f = scIng.fill; W.boardScoopBlobMat.color.set(f); W.boardScoopBlobMat.emissive.set(f); W.boardScoopBlobMat.emissiveIntensity = 0.55;
        }
      }
    }
  }
  // v35: 숟가락에서 반죽으로 떨어지는 재료
  if (W.fillPour) {
    const P = W.fillPour, k3 = scOn ? clamp((scK - (kCarry_ + 0.03)) / (kPour_ - kCarry_ + 0.04), 0, 1) : 0;
    const on = scOn && k3 > 0 && k3 < 1 && !!spoonPos;
    const id = scIng.id;
    const liquid = id === 'honey' || id === 'choco', grains = id === 'seed' || id === 'cheese';
    P.stream.visible = on && liquid;
    P.drip.visible = on && !grains;
    for (const m of P.bits) m.visible = on && grains;
    if (on) {
      P.mat.color.set(scIng.fill); P.mat.emissive.set(scIng.fill); P.mat.emissiveIntensity = 0.42;
      const x0 = spoonPos[0], y0 = spoonPos[1] - 0.016, z0 = spoonPos[2] + 0.022;
      const y1 = by + 0.032 + 0.070;
      if (liquid) {
        const head = clamp(k3 / 0.35, 0, 1), tail = clamp((k3 - 0.70) / 0.30, 0, 1);
        const top = y0 + (y1 - y0) * tail, bot = y0 + (y1 - y0) * head;
        const len = Math.max(0.004, top - bot), thin = 1 - 0.45 * tail;
        P.stream.position.set(x0, (top + bot) / 2, z0); P.stream.scale.set(thin, len, thin);
        P.drip.position.set(x0, bot, z0); P.drip.scale.set(1, 1.25, 1);
      } else if (grains) {
        for (let i = 0; i < P.bits.length; i++) {
          const q = clamp((k3 * 1.75) - (i / P.bits.length) * 0.75, 0, 1);
          const m = P.bits[i], a2 = i * 2.4;
          m.visible = q > 0;
          m.position.set(x0 + Math.cos(a2) * 0.030 * q, y0 + (y1 - y0) * q * q, z0 + Math.sin(a2) * 0.030 * q);
          if (id === 'seed') m.scale.set(0.010, 0.007, 0.016); else m.scale.set(0.028, 0.006, 0.007);
          m.rotation.set(a2 + q * 4, a2 * 2, q * 3);
        }
      } else {   // 고구마 앙금 · 아이스크림 한 덩이
        const q = clamp(k3 / 0.6, 0, 1);
        P.drip.position.set(x0 + 0.02, y0 + (y1 - y0) * q * q, z0);
        P.drip.scale.set(2.3 + 0.5 * q * q, 2.0 - 0.6 * q * q, 2.3 + 0.5 * q * q);
      }
    }
  }
  if (W.boardKnot) {
    W.boardKnot.visible = bstep === 3;
    if (bstep === 3) {
      const kE = 1 - Math.pow(1 - clamp(bAge / BOARD_STEP_MS, 0, 1), 3);
      W.boardKnot.scale.set(1.25 * kE, 0.55 * kE, 1.25 * kE);
      W.boardKnot.position.set(LAYOUT.bench.board.x, LAYOUT.bench.board.y + 0.032 + 0.088 + bounce, LAYOUT.bench.board.z);
    }
  }
  G.doughAnim = { scale: +doughScale.toFixed(3), phase: doughPhase, step: bstep, ing: bstep > 0 ? bIng.id : null, extra: !!(bstep > 0 && sh.extra) };
  G.boardShape = { step: bstep, ing: bstep > 0 ? bIng.id : null, ingName: bIng.name, extra: !!(bstep > 0 && sh.extra), flat: +bK.toFixed(3), fold: +(bstep === 3 ? bK : 0).toFixed(3),
    sx: +boardVis.sx.toFixed(3), sy: +boardVis.sy.toFixed(3), sz: +boardVis.sz.toFixed(3), ratio: +(boardVis.sx / Math.max(0.001, boardVis.sy)).toFixed(3),
    roller: rollerOn, spoon: scOn, fillVisible: !!(bstep === 2 && (scKind === 'extra' ? true : pourOn)), fillParts: (bstep === 2) ? ((scKind === 'extra' ? 1 : (pourOn ? 1 : 0)) + ((sh.extra && pourOn) ? 1 : 0)) : 0, knot: bstep === 3,
    scoop: scOn ? { k: +scK.toFixed(3), phase: spoonPhase, ing: sh.scoopIng || null, kind: scKind, via: sh.scoopVia || null, pour: pourOn, blob: +blobS.toFixed(2), pos: spoonPos,
      from: [+mouth.x.toFixed(3), +mouth.y.toFixed(3), +mouth.z.toFixed(3)], to: [+bx.toFixed(3), +dropY.toFixed(3), +bz.toFixed(3)], jar: jarId, held: +jarHeld.toFixed(2) } : null,
    pour: pourOn, bowlIng: S.fill || 'honey', bowl: { x: BOWL.x, y: BOWL.y, z: BOWL.z },
    label: bstep === 1 ? '1/3 반죽 펴기' : bstep === 2 ? (sh.extra ? '2/3 ✨ 속 듬뿍' : '2/3 속 넣기') : bstep === 3 ? '3/3 오므리기 완료' : '생반죽', extraPrice: sh.extra ? EXTRA_FILL_PRICE : 0 };
  // 속 듬뿍 버튼(#extraFill) 자리 — 2단계(속 넣음 · 아직 듬뿍 아님)로 바뀔 때마다 갱신
  {
    const slotKey = (bstep === 2 && !sh.extra) ? ('on:' + G.W + 'x' + G.H + ':' + (G.decor ? G.decor.level : 0)) : 'off';
    if (slotKey !== lastBoardSlotKey) { lastBoardSlotKey = slotKey; try { refreshOverlayLayout(); } catch (e) {} }
  }
  // v11: 손님 앞 보온 쟁반 미니 호떡 — 실제 S.tray 개수·재료(맛)별 도우 색 + 토핑 + 바삭 불꽃
  // v29: 6종 맛별 색감 — 초코(진한 코코아) · 아이스크림(하얀 스쿱 반죽)
  const TRAY_TONE = { honey: 0xf6b23c, seed: 0xd9a85c, cheese: 0xf7c948, sweet: 0xe8895a, choco: 0x8a5a2c, icecream: 0xf3e6cc };
  const tn = Math.min(W.trayMini.length, (S.tray || []).length);
  for (let i = 0; i < W.trayMini.length; i++) {
    const mn = W.trayMini[i];
    const on = i < tn;
    mn.visible = on;
    if (on) {
      const cup = S.tray[i], ingId = ING[cup.ing] ? cup.ing : 'honey';
      const ud = mn.userData;
      const isGold = !!cup.perfect;                     // v18: 올 퍼펙트 명품 황금 호떡
      const col = _colB.set(TRAY_TONE[ingId] || 0xf3c465);
      if (isGold) col.lerp(_colA.set(0xffe066), 0.28);
      if (cup.cold) col.lerp(_colA.set(0x9fd8ff), 0.55);
      ud.mat.color.copy(col);
      if (ud.mat.emissive) {
        if (isGold) { ud.mat.emissive.setHex(0x9a6e08); ud.mat.emissiveIntensity = 0.75 + 0.35 * Math.sin(t * 5.2 + i * 0.8); }
        else { ud.mat.emissive.setHex(cup.crispy ? 0x6a3200 : 0x000000); ud.mat.emissiveIntensity = 1; }
      }
      // v18: 황금 호떡 미니 주위로 은은하게 도는 황금빛 광채(halo) — 맛별 토핑·바삭 불꽃과 별개
      if (ud.halo) {
        ud.halo.visible = isGold;
        if (isGold) {
          const hs = 0.285 + 0.04 * Math.sin(t * 5.2 + i * 0.8);
          ud.halo.scale.set(hs, hs, 1);
          ud.halo.material.opacity = 0.52 + 0.26 * Math.sin(t * 5.2 + i * 0.8);
        }
      }
      for (const k in ud.tops) ud.tops[k].visible = (k === ingId);
      // v30: ✨ 시나몬 토핑 완료 호떡 — 3D 미니 위에 갈색 시나몬 가루가 얹힌다
      if (ud.cinna) {
        ud.cinna.visible = !!cup.cinna;
        if (cup.cinna) {
          const cAge = now - (cup.cinnaAt || 0);
          const cs = cAge < 420 ? 0.55 + 0.45 * Math.min(1, cAge / 420) + 0.35 * Math.sin(Math.PI * Math.min(1, cAge / 420)) : 1;
          ud.cinna.scale.setScalar(cs);
        }
      }
      // v32: 🍯 꿀+ 토핑 완료 호떡 — 3D 미니 위에 반짝이는 꿀 시럽이 얹힌다
      if (ud.honeyPlus) {
        ud.honeyPlus.visible = !!cup.honeyPlus;
        if (cup.honeyPlus) {
          const hAge = now - (cup.honeyPlusAt || 0);
          const hs2 = hAge < 420 ? 0.55 + 0.45 * Math.min(1, hAge / 420) + 0.35 * Math.sin(Math.PI * Math.min(1, hAge / 420)) : 1;
          ud.honeyPlus.scale.setScalar(hs2);
        }
      }
      ud.flame.visible = !!cup.crispy;
      mn.position.y = 0.037 + ud.row * 0.020 + (i % 6) * 0.0008;
      let msc = 1;
      if (cup.fresh && now - cup.fresh < 260) msc = 1 + 0.34 * Math.sin(Math.PI * clamp((now - cup.fresh) / 260, 0, 1));
      if (isGold) msc *= 1.05 + 0.03 * Math.sin(t * 5.2 + i * 0.8);   // 황금 호떡은 살짝 더 빛나 보이게
      mn.scale.setScalar(msc);
    }
  }
  G.trayMinis = tn;
  G.tray3d = { x: LAYOUT.tray.x, y: LAYOUT.tray.y, z: LAYOUT.tray.z, w: LAYOUT.tray.w, d: LAYOUT.tray.d, topY: LAYOUT.tray.topY };
  if (W.trayGlow) W.trayGlow.material.opacity = 0.14 + Math.min(10, tn) * 0.03 + Math.sin(t * 2.2) * 0.04;
  // 대결 모드 — 맞은편 경쟁 트럭 (v10: 상대 순수익·피버·방해 공격에 실시간 연동)
  const duel = S.mode === 'ai' || S.mode === 'multi';
  W.rival.visible = duel;
  if (duel) {
    let oppNet = 0, oppItems = 0, oppHeld = 0, oppRush = 0, oppFever = false;
    if (S.mode === 'ai' && S.opp) {
      oppNet = S.opp.net ? S.opp.net() : (S.opp.money || 0);
      oppItems = (S.opp.items || []).length;
      oppHeld = (S.opp.items || []).filter((h) => h.stage === 'held').length;
      oppRush = S.opp.rushLeft || 0;
      oppFever = (S.opp.combo || 0) >= 5 || (S.opp.effects && now < (S.opp.effects.fireUntil || 0)) || oppRush > 0;
    } else {
      let best = 0;
      for (const o of S.others || []) best = Math.max(best, o.m || 0);
      oppNet = best;
      oppItems = (S.others || []).length;
    }
    const prog = clamp(oppNet / (S.netTarget || 20000), 0, 1.2);
    const recentAtk = (S.attackLog || []).slice(-3).some((a) => now - (a.at || 0) < 900);
    if (recentAtk) rivalPulse = Math.max(rivalPulse, 1);
    rivalPulse = Math.max(0, rivalPulse - dt / 900);
    const bulbRate = 2.2 + prog * 3.4 + (oppFever ? 4.5 : 0) + rivalPulse * 4.0;
    const bulbBase = 0.42 + 0.28 * Math.min(1, prog) + (oppFever ? 0.22 : 0);
    for (let i = 0; i < W.rivalBulbs.length; i++) {
      const wave = 0.5 + 0.5 * Math.sin(t * bulbRate + i * (oppFever ? 1.9 : 0.7));
      W.rivalBulbs[i].material.opacity = clamp(bulbBase * (0.55 + 0.65 * wave) + rivalPulse * 0.3, 0, 1);
      const sc = 0.30 + 0.10 * wave + (oppFever ? 0.05 : 0);
      W.rivalBulbs[i].scale.set(sc, sc, 1);
    }
    if (W.rivalSignMat) {
      const sg = oppFever ? (0.55 + 0.45 * Math.sin(t * 14 + Math.sin(t * 3.1) * 2)) : (0.86 + 0.14 * Math.sin(t * 2.4));
      W.rivalSignMat.opacity = clamp(sg + rivalPulse * 0.15, 0, 1);
    }
    if (W.rivalSignGlow) W.rivalSignGlow.material.opacity = clamp(0.45 + 0.35 * Math.min(1, prog) + (oppFever ? 0.35 + 0.15 * Math.sin(t * 12) : 0) + rivalPulse * 0.3, 0, 1);
    const fg = oppFever ? (0.38 + 0.22 * Math.sin(t * 8)) : 0;
    if (W.rivalFeverGlow) W.rivalFeverGlow.material.opacity = clamp(fg, 0, 1);
    if (W.rivalFeverGlow2) W.rivalFeverGlow2.material.opacity = clamp(fg * 0.8, 0, 1);
    if (W.rivalBaseGlow) W.rivalBaseGlow.material.opacity = 0.20 + 0.18 * Math.min(1, prog) + rivalPulse * 0.25;
    W.rivalLight.intensity = 2.0 + prog * 1.2 + (oppFever ? 1.6 + 0.7 * Math.sin(t * 9) : 0) + rivalPulse * 1.5 + Math.sin(t * 3.1) * 0.3;
    W.rivalLight.color.setHex(oppFever ? 0xff8ad8 : 0xa76bff);
    const smokeK = clamp(0.45 + oppItems * 0.16 + oppHeld * 0.1 + (oppFever ? 0.6 : 0) + rivalPulse * 0.4, 0.35, 1.7);
    for (const sm of W.rivalSmoke) {
      sm.position.y += dt * 0.00022 * smokeK; if (sm.position.y > 3.2) sm.position.y = 1.95;
      sm.material.opacity = clamp((0.20 + 0.12 * Math.sin(t * 1.3 + sm.position.y * 5)) * smokeK, 0, 0.85);
      sm.material.color.setHex(oppFever ? 0xffb4e6 : 0xb9b4cc);
      const ssz = (0.5 + 0.16 * smokeK) * (1 + (sm.position.y - 1.95) * 0.12);
      sm.scale.set(ssz, ssz, 1);
    }
    if (W.rivalOwner) W.rivalOwner.rotation.z = Math.sin(t * (oppFever ? 6.5 : 2.1)) * (oppFever ? 0.12 : 0.05);
    let qn;
    if (S.mode === 'ai') qn = Math.round(1 + clamp(oppItems / 6, 0, 1) * 2.4 + (oppHeld > 0 ? 1 : 0) + (oppRush > 0 ? 1 : 0) + (oppFever ? 1 : 0) + Math.min(1, prog) * 2.4);
    else qn = Math.round(1 + Math.min(1, prog) * 2.5 + ((S.others || []).length ? 1 : 0) + rivalPulse * 1);
    qn = Math.max(1, Math.min(5, qn));
    for (let i = 0; i < W.rivalQueue.length; i++) W.rivalQueue[i].visible = i < qn;
    G.rivalLink = { duel: true, net: oppNet, progress: +prog.toFixed(3), queue: qn, fever: oppFever, bulbRate: +bulbRate.toFixed(2), bulbOpacity: +W.rivalBulbs[0].material.opacity.toFixed(3), signOpacity: W.rivalSignMat ? +W.rivalSignMat.opacity.toFixed(3) : 1, glow: W.rivalFeverGlow ? +W.rivalFeverGlow.material.opacity.toFixed(3) : 0, smoke: +smokeK.toFixed(2), attackPulse: +rivalPulse.toFixed(2), mode: S.mode };
  } else {
    W.rivalLight.intensity = 0;
    G.rivalLink = { duel: false, net: 0, progress: 0, queue: 0, fever: false, bulbRate: 0, bulbOpacity: 0, signOpacity: 0, glow: 0, smoke: 0, attackPulse: 0, mode: S.mode };
  }
  // v10: 3D 김(steam) 파티클 — 구워지는 호떡 위에서 올라오는 입체 김
  {
    // v19: 3D 김(2겹: 모락모락 김 + 김결) · 기름 튐 스파크
    const D = W.steam3dData, pos = D.pos, N = D.N;
    const D2 = W.steamWispData;
    const K = W.oilSpark3dData;
    const cooking = [];
    let pressingItem = null;
    for (const it of S.items) {
      if (it.pressing) pressingItem = it;
      if (it.stage === 'front' || it.stage === 'back' || it.stage === 'press') {
        if (it.frozenUntil > now) continue;
        if (it.stage === 'press' && !it.pressing && (it.pressQ || 0) <= 0) continue;
        if (it.cook > 4 || it.stage === 'press') cooking.push(it);
      }
    }
    if (S.phase === 'play') {
      // 1) 모락모락 김 — 72ms마다 굽는 호떡에서 1개(호떡이 많으면 2개)
      if (cooking.length && now >= (D.nextAt || 0)) {
        D.nextAt = now + 72;
        const src = cooking[D.emitted % cooking.length];
        _spawnSteamAt(D, wx(src.x), wz(src.y));
        if (cooking.length >= 3 && now >= (D.nextAt2 || 0)) { D.nextAt2 = now + 140; const s2 = cooking[(D.emitted + 1) % cooking.length]; _spawnSteamAt(D, wx(s2.x), wz(s2.y)); }
      }
      // 2) 압착 중 김 — 누르개 아래에서 지글지글
      if (pressingItem && now >= (D.nextPressAt || 0)) { D.nextPressAt = now + 70; _spawnSteamAt(D, wx(pressingItem.x), wz(pressingItem.y)); }
      // 3) 빠른 김결 레이어 — 105ms마다 가늘게 피어오르는 김
      if (D2 && cooking.length && now >= (D2.nextAt || 0)) {
        D2.nextAt = now + 105;
        const src = cooking[(D2.emitted + 1) % cooking.length];
        _spawnSteamAt(D2, wx(src.x) + (Math.random() - 0.5) * 0.05, wz(src.y) + (Math.random() - 0.5) * 0.03);
        if (pressingItem) _spawnSteamAt(D2, wx(pressingItem.x), wz(pressingItem.y));
      }
      // 4) 기름 튐 스파크 — 압착·굽기·기름 보충 때 지글 튄다
      if (K) {
        if (pressingItem && now >= (K.nextPressAt || 0)) {
          K.nextPressAt = now + 85;
          const c0 = burstSparks(wx(pressingItem.x) + (Math.random() - 0.5) * 0.08, wz(pressingItem.y) + (Math.random() - 0.5) * 0.06, 2, 1.05);
          if (c0) G.particles.bursts.press = (G.particles.bursts.press || 0) + 1;
        }
        if (cooking.length && S.oil >= OIL_LOW && now >= (K.nextAt || 0)) {
          K.nextAt = now + 190;
          const src = cooking[K.emitted % cooking.length];
          burstSparks(wx(src.x) + (Math.random() - 0.5) * 0.10, wz(src.y) + (Math.random() - 0.5) * 0.08, 1, 0.85);
        }
        // 스파크 물리 — 포물선 점프 후 철판에 떨어지면 사라진다
        let kActive = 0;
        for (let i = 0; i < K.N; i++) {
          if (K.life[i] <= 0) { if (K.pos[i * 3 + 1] !== -50) K.pos[i * 3 + 1] = -50; continue; }
          K.life[i] += dt;
          const kk = K.life[i] / K.max[i];
          if (K.life[i] >= K.max[i] || (kk > 0.25 && K.pos[i * 3 + 1] < LAYOUT.plateY + 0.01)) { K.life[i] = 0; K.pos[i * 3 + 1] = -50; continue; }
          K.vy[i] -= 2.4 * dt / 1000;
          K.pos[i * 3] += K.vx[i] * dt / 1000; K.pos[i * 3 + 1] += K.vy[i] * dt / 1000; K.pos[i * 3 + 2] += K.vz[i] * dt / 1000;
          kActive++;
        }
        W.oilSpark3d.geometry.attributes.position.needsUpdate = true;
        K.active = kActive;
      }
    }
    // 김 물리(두 겹)
    const stepSteam = (Dd, mesh) => {
      let active = 0;
      for (let i = 0; i < Dd.N; i++) {
        if (Dd.life[i] <= 0) { if (Dd.pos[i * 3 + 1] !== -50) Dd.pos[i * 3 + 1] = -50; continue; }
        Dd.life[i] += dt;
        if (Dd.life[i] >= Dd.max[i]) { Dd.life[i] = 0; Dd.pos[i * 3 + 1] = -50; continue; }
        const k = Dd.life[i] / Dd.max[i];
        Dd.pos[i * 3] += Dd.vx[i] * dt / 1000 * (1 + k * 1.6) + Math.sin(now / 500 + i) * 0.0006 * dt;
        Dd.pos[i * 3 + 1] += Dd.vy[i] * dt / 1000 * (1 - k * 0.4);
        Dd.pos[i * 3 + 2] += Dd.vz[i] * dt / 1000;
        active++;
      }
      mesh.geometry.attributes.position.needsUpdate = true;
      Dd.active = active;
      return active;
    };
    const active = stepSteam(D, W.steam3d);
    const wispActive = D2 ? stepSteam(D2, W.steamWisp) : 0;
    const sparkActive = K ? K.active : 0;
    G.steam3d = { active, emitted: D.emitted, wispActive, wispEmitted: D2 ? D2.emitted : 0, sparksActive: sparkActive, sparksEmitted: K ? K.emitted : 0 };
    G.particles = { steamActive: active, wispActive, sparkActive, sparks: K ? K.emitted : 0, bursts: G.particles.bursts };
  }
  G.shadows.static = W.shadowCount.static;
  // 공격 발사체 — attackLog 증분 감지
  const al = S.attackLog || [];
  if (al.length < lastAttackLen) lastAttackLen = al.length;
  if (al.length > lastAttackLen) {
    for (let i = lastAttackLen; i < al.length; i++) {
      const a = al[i];
      if (a.dir === 'out') projOutAnim = { t0: now, kind: a.kind };
      else if (a.dir === 'in') { projInAnim = { t0: now, kind: a.kind }; camState.bump = Math.min(1, camState.bump + 0.8); }
    }
    lastAttackLen = al.length;
  }
  // 발사체 애니메이션
  const updProj = (anim, mesh, glow, from, to, name) => {
    if (!anim) { mesh.visible = false; glow.visible = false; return; }
    const k = clamp((now - anim.t0) / 520, 0, 1);
    if (k >= 1) { mesh.visible = false; glow.visible = false; return; }
    const e = k * k * (3 - 2 * k);
    const x = from.x + (to.x - from.x) * e, y = from.y + (to.y - from.y) * e + Math.sin(Math.PI * k) * 1.1, z = from.z + (to.z - from.z) * e;
    mesh.visible = true; mesh.position.set(x, y, z); mesh.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.5);
    glow.visible = true; glow.position.set(x, y, z);
    const col = ATTACKS[anim.kind] ? ATTACKS[anim.kind].id : '';
    glow.material.color.setHex(name === 'out' ? 0xffb040 : 0xa76bff);
  };
  updProj(projOutAnim, W.projOut, W.projOutGlow, { x: 0, y: 1.5, z: -1.2 }, { x: LAYOUT.rival.x, y: LAYOUT.rival.y + 1.5, z: LAYOUT.rival.z + 0.6 }, 'out');
  updProj(projInAnim, W.projIn, W.projInGlow, { x: LAYOUT.rival.x, y: LAYOUT.rival.y + 1.5, z: LAYOUT.rival.z + 0.6 }, { x: 0, y: 1.2, z: -0.9 }, 'in');
  // 흔들림 감쇠
  camState.bump = Math.max(0, camState.bump - dt / 700);
  // G.alley.log — 3D 창문 뷰 로그(테스트/디버그)
  G.alley.W = G.W; G.alley.H = G.H; G.alley.dpr = G.dpr;
  G.alley.log = { drawn: true, mode: S.mode, rival: duel, queue: S.customers.filter(Boolean).length,
    rivalQueue: duel ? W.rivalQueue.filter((q) => q.visible).length : 0, w: G.W, h: G.H, three: true };
  G.three.frames++;
}

// =============================================================
// v11: 3D 알바생 — 고용(level 1·2) 시 손님 앞 쟁반 옆 카운터에 서서 숨쉬기/끄덕임,
//      서빙할 때 팔을 들어 종이컵을 손님(쟁반) 쪽으로 건넨다 + 머리 위 상태 배지는 drawOverlay 가 그린다
// =============================================================
const staffPose = { lift: 0, clip: '' };
function staffHidden(level) {
  return { visible: false, level: level || 0, busy: false, pose: 'hidden', x: 0, y: 0, headX: 0, headY: 0, badgeText: '', badge: null, armLift: 0, serveAt: 0, greetAt: 0, cup: false, kind: '', clip: '', mixT: 0, skinned: 0 };
}
function updateStaff3d(now, dt) {
  const st = W && W.staff;
  if (!st) return;
  // v13: GLB 로드가 끝나면 폴백 치비 알바생을 리얼 휴머노이드(셰프 GLB)로 교체
  if (CHAR.ready && st.userData && st.userData.kind !== 'glb') upgradeStaffGroup(st);
  const info = S.staff || null;
  const lv = (S.mode === 'sim' && info) ? (info.level || 0) : 0;
  const show = lv > 0 && S.screen === 'game' && (S.phase === 'play' || S.phase === 'count');
  st.visible = show;
  if (!show) {
    staffPose.lift += (0 - staffPose.lift) * Math.min(1, dt / 90);
    if (G.staff.visible || G.staff.level !== lv) G.staff = staffHidden(lv);
    return;
  }
  const glb = !!(st.userData && st.userData.kind === 'glb');
  const parts = st.userData.parts;
  parts.lv2.visible = lv >= 2;
  if (parts.lv2Hat) parts.lv2Hat.visible = lv >= 2;
  if (parts.lv3) parts.lv3.visible = lv >= 3;   // v29: 매니저 승급(3단계) 넥타이·골드 배지
  const busy = !!(info && now < (info.busyUntil || 0));
  const isServe = busy && info.lastType === 'serve';
  const isGreet = busy && info.lastType === 'greet';
  const serveAge = (info && info.lastType === 'serve') ? now - (info.lastAt || 0) : 9999;
  const greetAge = (info && info.lastType === 'greet') ? now - (info.lastAt || 0) : 9999;
  const targetLift = isServe ? 1 : (serveAge < 720 ? Math.max(0, 1 - serveAge / 720) * 0.55 : 0);
  staffPose.lift += (targetLift - staffPose.lift) * Math.min(1, dt / 85);
  const lift = staffPose.lift;
  const t = now / 1000;
  const fast = lv >= 2 ? 1.35 : 1;
  let clipName = '', mixT = 0, skinned = 0;
  if (glb) {
    // ---- v13: 리얼 휴머노이드 알바생 — Idle · PickUp(집기) · Walk_Carry(건네기) 클립 + 절차적 고개·팔 ----
    const ud = st.userData.content.userData;
    let clip = 'Idle', ts = lv >= 2 ? 1.25 : 1.0, once = false;
    // v13: 셰프(GLB) 클립 — Idle · Walk_Carry(양손 앞으로 모아 들기) + 절차적 팔 뻗어 건네기 (깊게 숙이는 PickUp 은 카운터 뒤에서 얼굴이 가려져 쓰지 않는다)
    if (serveAge < 520) { clip = 'Walk_Carry'; ts = lv >= 2 ? 1.7 : 1.5; }
    else if (serveAge < 1350 && lift > 0.12) { clip = 'Walk_Carry'; ts = lv >= 2 ? 1.5 : 1.3; }
    setCharClip(ud, clip, { fade: 0.16, timeScale: ts, once });
    ud.mixer.update(dt / 1000);      // dt 는 ms — AnimationMixer 는 초 단위
    resetCleanBones(ud);
    // 몸 전체 — 카운터 뒤 살짝 리듬(콩콩)·좌우 흔들림
    st.position.y = LAYOUT.staff.y + Math.abs(Math.sin(t * (lv >= 2 ? 3.2 : 2.2))) * (busy ? 0.008 : 0.004);
    st.rotation.z = Math.sin(t * (lv >= 2 ? 4.2 : 2.4)) * (lv >= 2 ? 0.016 : 0.009);
    st.updateMatrixWorld(true);
    // 고개 — 평소 끄덕임 · 인사 끄덕 · 서빙할 땐 쟁반·손님 쪽으로
    const nod = isGreet ? Math.sin(Math.min(1, greetAge / 520) * Math.PI) * 0.24 : 0;
    rotateBoneChar(ud, parts.head, AX_X, Math.sin(t * 1.6 * fast) * 0.05 + nod - lift * 0.10);
    rotateBoneChar(ud, parts.head, AX_Y, -0.10 - lift * 0.12 + Math.sin(t * 1.1) * 0.04);
    // 서빙: 오른손(화면 왼쪽, 쟁반 쪽) 팔을 들어 종이컵을 건네고, 인사하면 반대팔 흔들기
    rotateBoneChar(ud, parts.armR, AX_X, -0.95 * lift + Math.sin(t * 2.0) * 0.03 * (1 - lift));
    rotateBoneChar(ud, parts.armR, AX_Z, 0.55 * lift);
    rotateBoneChar(ud, parts.lowerArmR, AX_X, -0.55 * lift + Math.sin(t * 2.4) * 0.04 * lift);
    if (isGreet || greetAge < 700) {
      const w = isGreet ? 1 : Math.max(0, 1 - greetAge / 700) * 0.55;
      rotateBoneChar(ud, parts.armL, AX_Z, 1.85 * w);
      rotateBoneChar(ud, parts.lowerArmL, AX_Z, (0.35 + Math.sin(now / 110) * 0.35) * w);
    }
    markDirtyBones(ud);
    parts.cup.visible = lift > 0.35 && serveAge < 1100;
    clipName = ud.clip; mixT = +ud.mixer.time.toFixed(2); skinned = parts.skinned ? parts.skinned.length : 0;
  } else {
    // ---- 절차적 폴백 치비 알바생 (GLB 로드 전/실패 시) ----
    const breath = Math.sin(t * 2.1 * fast) * (lv >= 2 ? 0.020 : 0.014);
    parts.torso.scale.x = 1 + breath * 0.5; parts.torso.scale.z = 0.84 * (1 + breath * 0.5);
    parts.head.rotation.x = Math.sin(t * 1.6 * fast) * 0.055 + (isGreet ? Math.sin(Math.min(1, greetAge / 520) * Math.PI) * 0.24 : 0) - lift * 0.10;
    parts.head.position.y = 0.725 + breath * 0.14;
    parts.hat.position.y = 0.815 + breath * 0.14;
    parts.hat.rotation.z = Math.sin(t * 1.3 * fast) * 0.02 + lift * 0.05;
    st.position.y = LAYOUT.staff.y + 0.92 + Math.abs(Math.sin(t * (lv >= 2 ? 3.2 : 2.2))) * 0.006;   // 폴백은 카운터(0.92) 위에 선다
    st.rotation.z = Math.sin(t * (lv >= 2 ? 4.2 : 2.4)) * (lv >= 2 ? 0.018 : 0.010);
    const aL = parts.arms[0], aR = parts.arms[1];
    aL.pivot.rotation.z = -0.22 + (-1.62 + 0.22) * lift + Math.sin(t * 2.0) * 0.03 * (1 - lift);
    aL.pivot.rotation.x = 0.62 * lift + Math.sin(t * 1.7) * 0.04 * (1 - lift);
    aR.pivot.rotation.z = 0.22 + (0.55 - 0.22) * lift * 0.7 + Math.sin(t * 2.0 + 1.2) * 0.03 * (1 - lift);
    aR.pivot.rotation.x = 0.30 * lift;
    parts.cup.visible = lift > 0.35 && serveAge < 900;
  }
  // 머리 위 좌표(2D 배지 기준) — GLB 는 셰프 모자 끝(≈1.79m + 여유), 폴백은 카운터 위 치비 높이
  const Sst = (CHAR.models.staff && CHAR.models.staff.nominalH) ? (CHAR_HEIGHT.staff / CHAR.models.staff.nominalH) : 0.9;
  _v.set(LAYOUT.staff.x, glb ? (LAYOUT.staff.y + 2.05 * Sst) : 1.45, LAYOUT.staff.z);
  const hp = project(_v.x, _v.y, _v.z);
  const infoLv = staffInfo(lv);
  const badgeText = busy ? (isGreet ? '🧑‍🍳 알바 인사중' : '🧑‍🍳 알바 서빙중') : (lv >= 2 ? '⚡ 숙련 알바' : '🧑‍🍳 알바');
  G.staff = {
    visible: true, level: lv, busy, pose: busy ? (isGreet ? 'greet' : 'serve') : 'idle',
    x: +LAYOUT.staff.x.toFixed(2), y: +(glb ? LAYOUT.staff.y : 0.92).toFixed(2), headX: Math.round(hp.x), headY: Math.round(hp.y),
    badgeText, badge: (G.staff && G.staff.badge && G.staff.badge.text === badgeText) ? G.staff.badge : null,
    armLift: +lift.toFixed(3), serveAt: Math.round(info ? (info.lastAt || 0) : 0),
    greetAt: Math.round(info && info.lastType === 'greet' ? (info.lastAt || 0) : 0), cup: parts.cup.visible,
    served: info ? info.served : 0, name: infoLv ? infoLv.name : '',
    kind: glb ? 'glb' : 'proc', clip: clipName, mixT, skinned,
  };
}

function updateCamera(now, dt) {
  const t = now / 1000;
  const cam = G.three.camera;
  const base = LAYOUT.camPos, look = LAYOUT.camLook;
  // 1인칭 미세 연출 — 누르기(고개 숙임) · 뒤집기(틸트) · 화재(진동) · 돌풍(흔들림)
  let targetLy = 0, targetLz = 0, targetSx = 0, targetSy = 0, targetRoll = 0;
  let pressingItem = null;
  for (const it of S.items) if (it.pressing) { pressingItem = it; break; }
  // v8: 누르는 동안 카메라를 살짝 위로 올려 윗각도에서 본다(손가락 아래 호떡·누르개 손잡이가 함께 보이게)
  if (pressingItem) { const q = clamp(pressingItem.pressQ || 0, 0, 1); targetLy = 0.055 * q; targetLz = -0.015 * q; }
  if (camState.bump > 0.01) { targetSx += Math.sin(now / 17) * 0.02 * camState.bump; targetSy += Math.cos(now / 21) * 0.014 * camState.bump; }
  if (S.fire && S.fire.active) { targetSx += Math.sin(now / 42) * 0.008; targetSy += Math.cos(now / 53) * 0.006; targetRoll += Math.sin(now / 90) * 0.008; }
  const gustOn = !!(S.gust && !S.gust.closed && S.phase === 'play');
  if (gustOn) { targetRoll += Math.sin(now / 130) * 0.02; targetSx += Math.sin(now / 90) * 0.01; }
  const kk = Math.min(1, dt / 110);
  camState.ly += (targetLy - camState.ly) * kk; camState.lz += (targetLz - camState.lz) * kk;
  camState.sx += (targetSx - camState.sx) * Math.min(1, kk * 2); camState.sy += (targetSy - camState.sy) * Math.min(1, kk * 2);
  camState.roll += (targetRoll - camState.roll) * kk;
  cam.position.set(base[0] + camState.sx, base[1] + camState.ly + camState.sy, base[2] + camState.lz);
  cam.lookAt(look[0] + camState.sx * 0.5, look[1] + camState.ly * 0.6, look[2]);
  cam.rotation.z += camState.roll;
  cam.updateMatrixWorld();
}

// =============================================================
// 2D 오버레이 — 3D→2D 투영 진행 링 · 압력 게이지 · 배지 · 손 이름표
// =============================================================
function rr(ctx, x, y, w, h, r) {
  if (r > Math.min(w, h) / 2) r = Math.min(w, h) / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rad = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); }
  ctx.closePath(); ctx.fill();
}
// v10: 2D 오버레이 배지 톤 통일 — 따뜻한 흑갈색 바탕 · 황금 테두리 · Jua 폰트 · 둥근 모서리
function badgeChip(ctx, x, y, txt, o) {
  o = o || {};
  const fs = o.fs || 12;
  ctx.font = '800 ' + fs + 'px Jua, "Noto Sans KR", sans-serif';
  const tw = ctx.measureText(txt).width + 16, bh = o.bh || Math.max(18, fs + 7);
  const rad = Math.min(bh / 2, o.r !== undefined ? o.r : 10);
  ctx.fillStyle = o.bg || 'rgba(30, 20, 8, 0.90)';
  rr(ctx, x - tw / 2, y, tw, bh, rad); ctx.fill();
  ctx.strokeStyle = o.border || 'rgba(255, 206, 110, 0.78)'; ctx.lineWidth = o.lw || 1.3; ctx.stroke();
  if (!o.noRecord) { G.badgeRects.push({ kind: o.kind || 'badge', id: o.id || null, slot: o.slot === undefined ? null : o.slot, x: Math.round(x - tw / 2), y: Math.round(y), w: Math.round(tw), h: Math.round(bh), text: txt }); occPush(Math.round(x - tw / 2), Math.round(y), Math.round(tw), Math.round(bh), o.kind ? ('chip:' + (o.id || o.kind)) : 'chip'); }
  ctx.fillStyle = o.fg || '#ffe6ac'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(txt, x, y + bh / 2 + 1);
  return { w: tw, h: bh };
}

// =============================================================
// v8: 손가락에 가리지 않는 가로형 압력 게이지 바
//  · 누르개로 꾹 누르는 동안 손가락 바로 아래 호떡 주변의 작은 원형 링 대신
//    호떡 중심에서 위로 PRESS_BAR_UP px(모바일 60~80px) 떨어진 곳에 큼직하게 띄운다.
//  · 연두(0~55%) → 황금 '👌 딱 좋음!' 구간(55~85%) → 빨강 과압 위험(85~100%)
// =============================================================
function drawPressBar(ctx, px, py, q, st) {
  const Wp = G.W, Hp = G.H;
  const mobile = Wp < 480;
  // v26: 좁은 세로(W<480)·저높이 가로(H<280)는 라벨을 바 안에 합쳐 압력 바 한 겹으로(수직 레인 절약 · 전용 레인 확보)
  const compact = mobile || Hp < 280;
  const bw = Math.round(clamp(Wp * 0.68, 220, 330));
  const bh = mobile ? 24 : 22;
  const pad = 3;
  const fsL = mobile ? 15 : 13;
  const bhL = mobile ? 26 : 23;
  const good = st.inGood, over = st.inOver;
  const overZone = (st.overZone != null) ? st.overZone : PRESS_ZONE_OVER;
  const pct = Math.round(q * 100);
  const now = st.now || 0;
  let txt, bg, border, fg;
  if (over) { txt = '⚠ 과압! 떼세요 ' + pct + '%'; bg = 'rgba(70, 12, 8, 0.96)'; border = 'rgba(255,110,80,0.98)'; fg = '#ffe0d6'; }
  else if (good) { txt = '👌 딱 좋음! 떼세요 ' + pct + '%'; bg = 'rgba(64, 44, 4, 0.96)'; border = 'rgba(255,224,102,0.98)'; fg = '#fff2b8'; }
  else if (st.pressing) { txt = '누르는 중… ' + pct + '%'; bg = 'rgba(18, 36, 16, 0.94)'; border = 'rgba(150,230,130,0.92)'; fg = '#d6ffc4'; }
  else { txt = q > 0.02 ? ('또 누르기 ' + pct + '%') : '꾹 눌러 압착!'; bg = 'rgba(22, 18, 8, 0.92)'; border = 'rgba(255,214,96,0.85)'; fg = '#ffe08a'; }
  ctx.font = '800 ' + fsL + 'px Jua, "Noto Sans KR", sans-serif';
  const labelW = Math.min(Wp - 8, Math.ceil(ctx.measureText(txt).width + 16));
  // v26: 압력 바 전용 레인 — 호떡 위(기본 offsetY 70px, 좁은 화면은 아래 30px 간격까지)를 가깝게부터 위·아래로,
  //      자리가 없으면 좌우로 조금씩 비켜 가며 이번 프레임 HUD(콤보·강불·피버·돌풍·소화기·경쟁 트럭) · 사인(메뉴판/OPEN) · 토핑 줄 ·
  //      속 듬뿍 버튼 · 꾸미기 배너 · 손님 배지 · 쟁반 맛 배지 · 기름 게이지/보충 버튼 · 도마 안내 칩과 하나도 겹치지 않는 첫 자리를 고른다.
  const bxs = [];
  { const bx0 = clamp(Math.round(px - bw / 2), 8, Math.max(8, Wp - bw - 8)), lo = 8, hi = Math.max(8, Wp - bw - 8);
    // 가까운 위치부터 좌우로 4px씩 — 막히면 화면 양 끝까지 비켜 본다(호떡이 모서리에 있을 때)
    if (!bxs.includes(bx0)) bxs.push(bx0);
    for (let off = 4; off <= hi - lo; off += 4) { if (bx0 - off >= lo) bxs.push(bx0 - off); if (bx0 + off <= hi) bxs.push(bx0 + off); } }
  const minDy = Math.ceil(30 + bh / 2);          // 최소 간격: 바 아래–호떡 중심 30px 이상(기본은 PRESS_BAR_UP 70px 선호 · 좁은 세로에서만 30~45px까지 내려온다)
  const dys = [];
  for (let d = PRESS_BAR_UP; d >= minDy; d--) dys.push(d);
  for (let d = PRESS_BAR_UP + 1; d <= PRESS_BAR_UP + 72; d++) dys.push(d);
  const fits = (skipTop) => {
    const sk = skipTop ? 'topRow' : null;
    for (const bxT of bxs) {
      const lcxT = clamp(bxT + bw / 2, labelW / 2 + 4, Wp - labelW / 2 - 4);
      const lxT = Math.round(lcxT - labelW / 2);
      for (const d of dys) {
        const y0 = Math.round(py - d - bh / 2);
        if (y0 < 2 || y0 + bh > Hp - 2) continue;
        if (occHitRect(bxT, y0, bw, bh, 1, sk)) continue;
        if (compact) return { dy: d, bx: bxT, by: y0, lcx: lcxT, lx: lxT, labelBelow: false, ly: y0, lh: bh };
        const aboveY = y0 - bhL - 5;
        if (aboveY >= 2 && !occHitRect(lxT, aboveY, labelW, bhL, 1, sk)) return { dy: d, bx: bxT, by: y0, lcx: lcxT, lx: lxT, labelBelow: false, ly: aboveY, lh: bhL };
        const belowY = y0 + bh + 5;
        if (belowY + bhL <= Hp - 2 && !occHitRect(lxT, belowY, labelW, bhL, 1, sk)) return { dy: d, bx: bxT, by: y0, lcx: lcxT, lx: lxT, labelBelow: true, ly: belowY, lh: bhL };
      }
    }
    return null;
  };
  // v26: 라벨 칩을 따로 놓을 자리가 없으면(844×390 상단 모서리 호떡 등) 바 안에 글자를 합친다
  const fitsInline = (skipTop) => {
    const sk = skipTop ? 'topRow' : null;
    for (const bxT of bxs) {
      const lcxT = clamp(bxT + bw / 2, labelW / 2 + 4, Wp - labelW / 2 - 4);
      const lxT = Math.round(lcxT - labelW / 2);
      for (const d of dys) {
        const y0 = Math.round(py - d - bh / 2);
        if (y0 < 2 || y0 + bh > Hp - 2) continue;
        if (occHitRect(bxT, y0, bw, bh, 1, sk)) continue;
        return { dy: d, bx: bxT, by: y0, lcx: lcxT, lx: lxT, labelBelow: false, ly: y0, lh: bh, inline: true };
      }
    }
    return null;
  };
  let fit = fits(false);
  if (!fit) fit = fitsInline(false);
  if (!fit && G.hudSlots && G.hudSlots.topRow) {
    // v26: 아주 좁은 화면(844×320 등)에서 토핑 줄이 압력 바 레인을 막으면, press 동안만 토핑 줄을 빈 자리로 옮기고 압력 바를 우선한다
    const moveTop = (cand, bxT, labelRect) => {
      const extra = [{ x0: bxT - 2, y0: cand.by - 2, x1: bxT + bw + 2, y1: cand.by + bh + 2 }];
      if (labelRect) extra.push(labelRect);
      const alt = findAltTopRowSlot(extra);
      if (!alt) return false;
      G.altTopRow = alt;
      // 이번 프레임 occ 의 'topRow' 예약도 대체 자리로 옮긴다(뒤에 그려지는 라벨·칩이 옛 자리/새 자리 모두 피하도록)
      for (const a of (G.occ || [])) if (a.id === 'topRow') { a.x0 = alt.x; a.y0 = alt.y; a.x1 = alt.x + alt.w; a.y1 = alt.y + alt.h; }
      return true;
    };
    outerFit: for (const bxT of bxs) {
      const lcxT = clamp(bxT + bw / 2, labelW / 2 + 4, Wp - labelW / 2 - 4);
      const lxT = Math.round(lcxT - labelW / 2);
      for (const d of dys) {
        const y0 = Math.round(py - d - bh / 2);
        if (y0 < 2 || y0 + bh > Hp - 2) continue;
        if (occHitRect(bxT, y0, bw, bh, 1, 'topRow')) continue;
        if (compact) {
          const cand = { dy: d, bx: bxT, by: y0, lcx: lcxT, lx: lxT, labelBelow: false, ly: y0, lh: bh };
          if (moveTop(cand, bxT, null)) { fit = cand; break outerFit; }
          continue;
        }
        const aboveY = y0 - bhL - 5, belowY = y0 + bh + 5;
        let cand = null;
        if (aboveY >= 2 && !occHitRect(lxT, aboveY, labelW, bhL, 1, 'topRow')) cand = { dy: d, bx: bxT, by: y0, lcx: lcxT, lx: lxT, labelBelow: false, ly: aboveY, lh: bhL };
        else if (belowY + bhL <= Hp - 2 && !occHitRect(lxT, belowY, labelW, bhL, 1, 'topRow')) cand = { dy: d, bx: bxT, by: y0, lcx: lcxT, lx: lxT, labelBelow: true, ly: belowY, lh: bhL };
        if (cand) {
          if (moveTop(cand, bxT, { x0: lxT - 2, y0: cand.ly - 2, x1: lxT + labelW + 2, y1: cand.ly + cand.lh + 2 })) { fit = cand; break outerFit; }
          continue;
        }
        // 라벨 없이 바만이라도 들어가면 바 안에 글자를 합쳐 배치
        const candIn = { dy: d, bx: bxT, by: y0, lcx: lcxT, lx: lxT, labelBelow: false, ly: y0, lh: bh, inline: true };
        if (moveTop(candIn, bxT, null)) { fit = candIn; break outerFit; }
      }
    }
  }
  if (!fit) fit = fitsInline(true);
  if (!fit) {
    const bxF = bxs[0], y0 = Math.max(2, Math.min(Hp - bh - 2, Math.round(py - PRESS_BAR_UP - bh / 2)));
    const lcxF = clamp(bxF + bw / 2, labelW / 2 + 4, Wp - labelW / 2 - 4), lxF = Math.round(lcxF - labelW / 2);
    fit = { dy: PRESS_BAR_UP, bx: bxF, by: y0, lcx: lcxF, lx: lxF, labelBelow: false, ly: compact ? y0 : Math.max(2, y0 - bhL - 5), lh: compact ? bh : bhL };
  }
  const bx = fit.bx, by = fit.by, ly = fit.ly, lh = fit.lh, lx = fit.lx, lcx = fit.lcx;
  const inlineLabel = compact || !!fit.inline;   // 바 안에 라벨 글자를 합치는 모드(좁은 화면 또는 라벨 칩 자리가 없을 때)
  const ix = bx + pad, iy = by + pad, iw = bw - pad * 2, ih = bh - pad * 2;
  const goodX = ix + iw * PRESS_ZONE_GOOD, overX = ix + iw * overZone;
  ctx.save();
  // 1) 바 본체 — 어둡고 진한 배경 + 굵은 테두리(황금/과압이면 발광)
  ctx.shadowColor = over ? 'rgba(255,80,50,0.8)' : (good ? 'rgba(255,210,80,0.8)' : 'rgba(0,0,0,0.65)');
  ctx.shadowBlur = good || over ? 16 + 6 * Math.sin(now / 110) : 8;
  ctx.fillStyle = 'rgba(16, 11, 5, 0.94)';
  rr(ctx, bx, by, bw, bh, bh / 2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = good || over ? 3 : 2.2;
  ctx.strokeStyle = over ? '#ff6b4a' : (good ? '#ffe066' : 'rgba(255,214,96,0.9)');
  rr(ctx, bx, by, bw, bh, bh / 2); ctx.stroke();
  // 2) 3구간 트랙(연두 → 황금 → 빨강) + 3) 현재 압력 채움
  ctx.save();
  rr(ctx, ix, iy, iw, ih, ih / 2); ctx.clip();
  ctx.fillStyle = 'rgba(139, 224, 120, 0.34)'; ctx.fillRect(ix, iy, goodX - ix, ih);
  ctx.fillStyle = 'rgba(255, 214, 90, ' + (good ? 0.64 : 0.38 + 0.10 * Math.sin(now / 140)) + ')'; ctx.fillRect(goodX, iy, overX - goodX, ih);
  ctx.fillStyle = 'rgba(255, 95, 70, 0.38)'; ctx.fillRect(overX, iy, ix + iw - overX, ih);
  const fw = iw * clamp(q, 0, 1);
  if (fw > 0.5) {
    const col = over ? '#ff5a3a' : (good ? '#ffd84a' : '#8fe06a');
    ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 8;
    ctx.fillRect(ix, iy, fw, ih);
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.30)'; ctx.fillRect(ix, iy + 1, fw, Math.max(2, ih * 0.28));
  }
  // 4) 황금 구간 경계선 + '👌 딱 좋음!' 구간 표시
  ctx.lineWidth = 1.8; ctx.strokeStyle = 'rgba(255,244,190,0.95)';
  ctx.beginPath(); ctx.moveTo(goodX, iy); ctx.lineTo(goodX, iy + ih); ctx.moveTo(overX, iy); ctx.lineTo(overX, iy + ih); ctx.stroke();
  if (!inlineLabel && overX - goodX >= 52) {
    ctx.font = '800 ' + (mobile ? 11 : 10) + 'px Jua, "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 2.8; ctx.strokeStyle = 'rgba(46, 28, 2, 0.92)'; ctx.strokeText('👌 딱 좋음!', (goodX + overX) / 2, iy + ih / 2 + 0.5);
    ctx.fillStyle = '#fff6cc'; ctx.fillText('👌 딱 좋음!', (goodX + overX) / 2, iy + ih / 2 + 0.5);
  }
  ctx.restore();
  // 5) 현재 압력 바늘(흰 세로선)
  const nx = ix + fw;
  ctx.lineWidth = 3; ctx.strokeStyle = '#ffffff'; ctx.shadowColor = over ? '#ff5a3a' : (good ? '#ffe066' : '#b9f59a'); ctx.shadowBlur = 8;
  ctx.beginPath(); ctx.moveTo(nx, by + 1.5); ctx.lineTo(nx, by + bh - 1.5); ctx.stroke();
  ctx.shadowBlur = 0;
  // 6) 아래 꼬리(어느 호떡인지 가리키는 삼각형) — 호떡 쪽은 비워 둔다
  const tx = clamp(px, bx + 14, bx + bw - 14);
  ctx.fillStyle = over ? '#ff6b4a' : (good ? '#ffe066' : 'rgba(255,214,96,0.92)');
  ctx.beginPath(); ctx.moveTo(tx - 7, by + bh - 1); ctx.lineTo(tx + 7, by + bh - 1); ctx.lineTo(tx, by + bh + 8); ctx.closePath(); ctx.fill();
  ctx.restore();
  // 7) 라벨 — 보통은 큼직한 라벨 칩(바 위/아래), 좁은 화면(compact)은 바 안에 글자를 얹는다
  if (inlineLabel) {
    ctx.save();
    ctx.font = '800 ' + fsL + 'px Jua, "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3.6; ctx.strokeStyle = 'rgba(18,10,4,0.94)';
    ctx.strokeText(txt, bx + bw / 2, by + bh / 2 + 1);
    ctx.fillStyle = fg; ctx.fillText(txt, bx + bw / 2, by + bh / 2 + 1);
    ctx.restore();
  } else {
    badgeChip(ctx, lcx, ly, txt, { bg, border, fg, fs: fsL, bh: bhL, lw: 1.8 });
  }
  const info = {
    id: st.id, x: bx, y: by, w: bw, h: bh, cx: bx + bw / 2, cy: by + bh / 2,
    offsetY: +(py - (by + bh / 2)).toFixed(1), gapY: +(py - (by + bh)).toFixed(1),
    labelY: ly, labelH: lh, labelX: inlineLabel ? bx : lx, labelW: inlineLabel ? bw : labelW, label: txt, compact: inlineLabel, labelBelow: !!fit.labelBelow,
    mode: over ? 'over' : (good ? 'good' : (st.pressing ? 'press' : 'idle')),
    zones: { good0: PRESS_ZONE_GOOD, good1: +overZone.toFixed(2), extra: !!st.extra },
  };
  G.pressBar = info;
  occPush(bx, by, bw, bh, 'pressBar');
  if (!inlineLabel) occPush(lx, ly, labelW, lh, 'pressLabel');
  return info;
}
// v26: 압력 바가 토핑 줄 자리를 막을 때만 — press 동안 토핑 줄을 옮길 빈 자리(UI 비겹침)를 찾는다(아래쪽 우선)
function findAltTopRowSlot(extraRects) {
  const s = G.hudSlots && G.hudSlots.topRow; if (!s) return null;
  const w = s.w, h = s.h, occ = G.occ || [];
  const hit = (x, y, a) => !(x + w <= a.x0 || a.x1 <= x || y + h <= a.y0 || a.y1 <= y);
  for (let y = Math.max(4, G.H - h - 4); y >= 4; y -= 2) {
    for (let x = 4; x + w <= G.W - 4; x += 2) {
      let bad = false;
      for (const a of occ) { if (a.id === 'topRow') continue; if (hit(x, y, a)) { bad = true; break; } }
      if (bad) continue;
      for (const a of (extraRects || [])) { if (hit(x, y, a)) { bad = true; break; } }
      if (!bad) return { x, y, w, h };
    }
  }
  return null;
}

// =============================================================
// v9: 기름 잔량 게이지 & '지금 기름을 둘러야 할 시점' 표시
//  · 기름병 바로 아래에 항상 보이는 선명한 잔량 바: '🛢 기름 72%'
//    - 35%(OIL_WARN) 이상: 연두→황금 채움
//    - 35% 미만: 주황 채움 + '🛢 기름 보충!' 펄스 배지
//    - OIL_LOW(25%) 미만: 빨강 깜빡임 + '🛢 기름 보충!' 빨간 펄스 배지(3D 기름병 발광·철판 광택 메마름과 동시에)
// =============================================================
function drawOilGauge(ctx, now) {
  const Wp = G.W, Hp = G.H;
  const c = benchCenter('oil');
  if (!c) { G.oilGauge = null; return; }
  const cc = clientToCanvas(c.x, c.y);
  const mobile = Wp < 480;
  const maxOil = S.oilMax || OIL_MAX;
  const pct = Math.round(clamp(S.oil / maxOil, 0, 1) * 100);
  const low = S.oil < OIL_LOW;
  const warn = !low && S.oil < OIL_WARN;
  const mode = low ? 'low' : (warn ? 'warn' : 'ok');
  const blink = 0.5 + 0.5 * Math.sin(now / 105);         // 0~1 깜빡임
  const pulse = 0.5 + 0.5 * Math.sin(now / 150);         // 0~1 펄스
  const bh = mobile ? 24 : 22;
  const pad = 3;
  const fs = 12;
  const label = '🛢 기름 ' + pct + '%';
  // v23: 기름 게이지 바 위치 자동 선택 — 도마/생반죽 · 기름병 · 쓰레기통 · 철판 · 손님 · 사인 · 소화기 버튼과 절대 겹치지 않는 옆/아래 모서리 빈 자리
  //   · 가로·데스크톱: 풀 사이즈 170×22
  //   · 세로 폰: 오른쪽 아래 빈 띠(쓰레기통 오른쪽)에 들어가도록 글자 폭에 딱 맞춘 컴팩트 바(≈ 77×24) — 도마·생반죽을 절대 가리지 않는다
  ctx.font = '800 ' + fs + 'px Jua, "Noto Sans KR", sans-serif';
  const textW = Math.ceil(ctx.measureText('🛢 기름 100%').width);
  const compactBw = Math.max(76, textW + pad * 2 + 4);
  const tries = mobile ? [[compactBw, bh]] : [[170, bh]];
  const slot = oilSlot(tries);
  const bw = slot.bw, bx = slot.x, by = slot.y;
  const ix = bx + pad, iy = by + pad, iw = bw - pad * 2, ih = bh - pad * 2;
  // 색 구간
  let c0, c1, border, glow;
  if (low) { c0 = '#ff8a3a'; c1 = '#ff2f24'; border = 'rgba(255,96,64,' + (0.45 + 0.55 * blink).toFixed(3) + ')'; glow = 'rgba(255,70,40,0.85)'; }
  else if (warn) { c0 = '#ffb43c'; c1 = '#ff8a2a'; border = 'rgba(255,168,70,0.96)'; glow = 'rgba(255,150,60,0.6)'; }
  else { c0 = '#9fe66a'; c1 = '#ffd84a'; border = 'rgba(255,220,110,0.92)'; glow = 'rgba(255,210,90,0.45)'; }
  ctx.save();
  // 1) 바 본체 — 어두운 배경 + 구간 색 테두리
  ctx.shadowColor = glow; ctx.shadowBlur = low || warn ? 8 + 8 * (low ? blink : pulse) : 4;
  ctx.fillStyle = 'rgba(18, 12, 6, 0.92)';
  rr(ctx, bx, by, bw, bh, bh / 2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = low || warn ? 2.4 : 1.8;
  ctx.strokeStyle = border;
  rr(ctx, bx, by, bw, bh, bh / 2); ctx.stroke();
  // 2) 채움 — 잔량만큼, 부족하면 깜빡임
  const fw = iw * clamp(S.oil / maxOil, 0, 1);
  ctx.save();
  rr(ctx, ix, iy, iw, ih, ih / 2); ctx.clip();
  // 보충 권장선(35%) 표시
  const warnX = ix + iw * (OIL_WARN / 100);
  ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(ix, iy, iw, ih);
  ctx.fillStyle = 'rgba(255,255,255,0.38)'; ctx.fillRect(Math.round(warnX), iy, 1.5, ih);
  if (fw > 0.5) {
    ctx.globalAlpha = low ? (0.45 + 0.55 * blink) : 1;
    const g = ctx.createLinearGradient(ix, 0, ix + iw, 0);
    g.addColorStop(0, c0); g.addColorStop(1, c1);
    ctx.fillStyle = g; ctx.fillRect(ix, iy, fw, ih);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,255,255,0.26)'; ctx.fillRect(ix, iy + 0.5, fw, Math.max(2, ih * 0.3));
  }
  ctx.restore();
  // 4-prep) '🛢 기름 보충!' 펄스 배지 자리 먼저 계산 (빈 자리가 없으면 게이지 바 위에 겹쳐 그린다)
  let refill = false, refillText = '', rb = null, rpos = null, rw = 0, rbh = 0, rfs = 0;
  if (low || warn) {
    refill = true; refillText = '🛢 기름 보충!';
    rbh = mobile ? 20 : 19;
    rfs = mobile ? 13 : 12;
    ctx.font = '800 ' + rfs + 'px Jua, "Noto Sans KR", sans-serif';
    rw = Math.ceil(ctx.measureText(refillText).width + 16);
    rpos = pickOilBadgeSlot(rw, rbh, bx, by, bw, bh);
  }
  // 3) 라벨 '🛢 기름 72%' — 바 안쪽 가운데, 가독성용 어두운 외곽선 (배지가 바 위에 겹치는 경우엔 배지 글이 대신한다)
  if (!(rpos && rpos.over)) {
    ctx.font = '800 ' + fs + 'px Jua, "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(20, 12, 4, 0.9)';
    ctx.strokeText(label, bx + bw / 2, by + bh / 2 + 1);
    ctx.fillStyle = low ? '#fff0e4' : '#fff8dc';
    ctx.fillText(label, bx + bw / 2, by + bh / 2 + 1);
  }
  ctx.restore();
  G.drawnBadges.push({ id: 'oil', text: label });
  // 4) '🛢 기름 보충!' 펄스 배지 — 35% 미만(보충 시점)부터, OIL_LOW 미만이면 빨강 깜빡임
  //    게이지 바 주변에서 피할 사각형·화면 밖과 겹치지 않는 자리를 골라 띄운다(위 → 아래 →옆 → 없으면 바 위)
  if (refill) {
    const rcx = rpos.x + rw / 2, rby = rpos.y;
    ctx.save();
    ctx.globalAlpha = low ? (0.55 + 0.45 * blink) : (0.78 + 0.22 * pulse);
    const s = low ? 1 + 0.06 * pulse : 1 + 0.035 * pulse;
    const rcy = rby + rbh / 2;
    ctx.translate(rcx, rcy); ctx.scale(s, s); ctx.translate(-rcx, -rcy);
    const chip = badgeChip(ctx, rcx, rby, refillText, low
      ? { bg: 'rgba(96, 18, 8, 0.94)', border: 'rgba(255,120,80,0.98)', fg: '#ffe0d2', fs: rfs, bh: rbh, lw: 2 }
      : { bg: 'rgba(78, 42, 4, 0.94)', border: 'rgba(255,190,72,0.96)', fg: '#fff2c4', fs: rfs, bh: rbh, lw: 1.8 });
    ctx.restore();
    rb = { x: Math.round(rcx - chip.w / 2), y: rby, w: Math.round(chip.w), h: rbh };
    G.drawnBadges.push({ id: 'oil-refill', text: refillText });
  }
  G.oilGauge = {
    x: bx, y: by, w: bw, h: bh, cx: bx + bw / 2, cy: by + bh / 2, pct, mode, label, refill, refillText, refillBadge: rb, refillOver: !!(rpos && rpos.over),
    slot: slot.how, compact: bw < (mobile ? 134 : 170),
    bar: { x: bx, y: by, w: bw, h: bh, cx: bx + bw / 2, cy: by + bh / 2, inner: { x: ix, y: iy, w: iw, h: ih } },
    warnPct: OIL_WARN, lowPct: OIL_LOW, blink: +blink.toFixed(3), pulse: +pulse.toFixed(3),
    bottle: { x: Math.round(cc.x), y: Math.round(cc.y) },
  };
  // v26: 기름 게이지·원터치 보충 버튼 자리를 다른 오버레이가 피하도록 예약
  occPush(bx, by, bw, bh, 'oilBar');
  if (rb) occPush(rb.x, rb.y, rb.w, rb.h, 'oilRefill');
}

// =============================================================
// v11: 손님 앞 보온 쟁반(창문 앞 선반) — 쟁반 위 맛 배지 스트립 (🍯×2 · 🌻×1 · 🧀×1 · 🍠×1 · 🔥×1)
//  · 쟁반 상단(손님 얼굴·압력 바를 가리지 않는 위치)에 작은 칩으로 깔끔하게 그린다
// =============================================================
const TRAY_CHIP_STYLE = {
  golden: { border: 'rgba(255, 230, 110, 1)', bg: 'rgba(94, 64, 8, 0.96)', fg: '#fff6c8', label: '👑' },
  cinna:  { border: 'rgba(255, 190, 96, 0.98)', bg: 'rgba(64, 34, 8, 0.95)', fg: '#ffe9c0', label: '✨' },
  honeyPlus: { border: 'rgba(255, 220, 100, 1)', bg: 'rgba(78, 50, 6, 0.96)', fg: '#fff4c4', label: '🍯+' },
  honey:  { border: 'rgba(255, 196, 80, 0.96)', bg: 'rgba(64, 38, 6, 0.94)', fg: '#ffe6ae', label: '🍯' },
  seed:   { border: 'rgba(216, 172, 110, 0.96)', bg: 'rgba(44, 30, 12, 0.94)', fg: '#f6e2c0', label: '🌻' },
  cheese: { border: 'rgba(255, 226, 96, 0.96)', bg: 'rgba(60, 46, 6, 0.94)', fg: '#fff4bc', label: '🧀' },
  sweet:  { border: 'rgba(214, 142, 255, 0.96)', bg: 'rgba(48, 22, 66, 0.94)', fg: '#f2deff', label: '🍠' },
  crispy: { border: 'rgba(255, 142, 70, 0.98)', bg: 'rgba(74, 26, 6, 0.94)', fg: '#ffd8b2', label: '🔥' },
  tap:    { border: 'rgba(255, 236, 150, 1)', bg: 'rgba(58, 40, 8, 0.96)', fg: '#fff2c0', label: '👆' },
};
function drawTrayOverlay(ctx, now) {
  const Wp = G.W, Hp = G.H;
  const T = LAYOUT.tray;
  // 쟁반 상단 4모서리를 투영해 화면 사각형을 구한다
  const c0 = project(T.x - T.w / 2, T.topY, T.z - T.d / 2), c1 = project(T.x + T.w / 2, T.topY, T.z + T.d / 2);
  const rx0 = Math.min(c0.x, c1.x), rx1 = Math.max(c0.x, c1.x), ry0 = Math.min(c0.y, c1.y), ry1 = Math.max(c0.y, c1.y);
  const hover = !!(G.hover && G.hover.tray) && S.phase === 'play';
  const tray = S.tray || [];
  const counts = {};
  let crispyN = 0, goldenN = 0, cinnaN = 0, honeyPlusN = 0;
  for (const c of tray) { counts[c.ing] = (counts[c.ing] || 0) + 1; if (c.crispy) crispyN++; if (c.perfect) goldenN++; if (c.cinna) cinnaN++; if (c.honeyPlus) honeyPlusN++; }
  // v18: 명품 황금 호떡(올 퍼펙트) 개수 — 맛 배지 앞에 별도 '👑×N' 황금 배지로 표시(info.golden · info.chips 에는 넣지 않아 기존 맛 배지 표기 그대로)
  const defs = [];
  if (goldenN) defs.push({ id: 'golden', text: '👑×' + goldenN, golden: true });
  // v30: ✨ 시나몬 토핑 완료 호떡 개수 배지 · v32: 🍯 꿀+ 토핑 완료 개수 배지
  if (cinnaN) defs.push({ id: 'cinna', text: '✨×' + cinnaN });
  if (honeyPlusN) defs.push({ id: 'honeyPlus', text: '🍯+×' + honeyPlusN });
  for (const id of [...ING_ORDER, ...NEW_MENU]) if (counts[id]) defs.push({ id, text: TRA_CHIP_LABEL(id, counts[id]) });
  if (crispyN) defs.push({ id: 'crispy', text: '🔥×' + crispyN });
  if (hover) defs.push({ id: 'tap', text: '👆 탭! 서빙' });
  // 호버 시 쟁반 테두리 하이라이트
  if (hover) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 226, 130, 0.92)'; ctx.lineWidth = 2; ctx.shadowColor = 'rgba(255, 200, 90, 0.9)'; ctx.shadowBlur = 8;
    rr(ctx, rx0 - 3, ry0 - 2, (rx1 - rx0) + 6, (ry1 - ry0) + 4, 6); ctx.stroke();
    ctx.restore();
  }
  const info = { tray: { x: Math.round(rx0), y: Math.round(ry0), w: Math.round(rx1 - rx0), h: Math.max(4, Math.round(ry1 - ry0)) }, hover, chips: [], golden: null, counts, crispy: crispyN, goldenN, cinna: cinnaN, honeyPlus: honeyPlusN, total: tray.length };
  if (!defs.length) { G.trayStrip = Object.assign(info, { x: 0, y: 0, w: 0, h: 0, cx: Math.round((rx0 + rx1) / 2), cy: Math.round(ry0) }); return; }
  const fs = Wp < 480 ? 10 : 11;
  const bh = Wp < 480 ? 16 : 15;
  ctx.font = '800 ' + fs + 'px Jua, "Noto Sans KR", sans-serif';
  const gap = 3;
  // badgeChip 은 글자 폭 + 16 에 여유 2px를 더한 폭으로 그린다
  const ws = defs.map((d) => Math.ceil(ctx.measureText(d.text).width) + 18);
  const total = ws.reduce((a, b) => a + b, 0) + gap * (ws.length - 1);
  const startX = clamp(Math.round((rx0 + rx1) / 2 - total / 2), 4, Math.max(4, Wp - total - 4));
  let x = startX;
  const y = Math.round(clamp(ry0 - bh - 3, 2, Hp - bh - 2));
  defs.forEach((d, i) => {
    const stl = TRAY_CHIP_STYLE[d.id] || TRAY_CHIP_STYLE.honey;
    const cw = ws[i];
    badgeChip(ctx, x + cw / 2, y, d.text, { fs, bh, bg: stl.bg, border: stl.border, fg: stl.fg, lw: d.id === 'tap' ? 1.9 : (d.golden ? 1.9 : 1.3), kind: d.golden ? 'trayGolden' : 'trayTaste', id: d.golden ? 'trayGolden' : ('trayTaste-' + d.id) });
    if (d.golden) info.golden = { id: 'golden', text: d.text, x, y, w: cw, h: bh, count: goldenN };
    else info.chips.push({ id: d.id, text: d.text, x, y, w: cw, h: bh });
    x += cw + gap;
  });
  info.x = startX; info.y = y; info.w = total; info.h = bh; info.cx = Math.round(startX + total / 2); info.cy = Math.round(y + bh / 2);
  G.trayStrip = info;
  G.drawnBadges.push({ id: 'trayTaste', text: defs.map((d) => d.text).join(' ') });
}
function TRA_CHIP_LABEL(id, n) {
  const stl = TRAY_CHIP_STYLE[id];
  return (stl ? stl.label : '') + '×' + n;
}
// v18: 드래그 고스트 '현재 맛' 배지 색 — 맛 이모지+이름(예: 🍯 꿀)
const DRAG_TASTE = {
  honey:  { border: 'rgba(255, 196, 80, 0.98)', bg: 'rgba(64, 38, 6, 0.96)', fg: '#fff2c4' },
  seed:   { border: 'rgba(216, 172, 110, 0.98)', bg: 'rgba(44, 30, 12, 0.96)', fg: '#f6e2c0' },
  cheese: { border: 'rgba(255, 226, 96, 0.98)', bg: 'rgba(60, 46, 6, 0.96)', fg: '#fff4bc' },
  sweet:  { border: 'rgba(214, 142, 255, 0.98)', bg: 'rgba(48, 22, 66, 0.96)', fg: '#f2deff' },
};

// v11: 3D 알바생 머리 위 상태 배지 — 평소 '[emoji] 알바' · 서빙 중 '🧑‍🍳 알바 서빙중' (살짝 콩콩 뛰다 + 좌우 흔들림)
function drawStaffBadge(ctx, now) {
  const stf = G.staff;
  if (!stf || !stf.visible) return;
  const Wp = G.W, Hp = G.H;
  const busy = stf.busy;
  const bounce = busy ? Math.abs(Math.sin(now / 105)) * 3 : Math.sin(now / 760) * 1.6;
  const sway = busy ? Math.sin(now / 140) * 2.2 : 0;
  const bh = busy ? 19 : 15;
  const fs = busy ? 11 : 9.5;
  const cx = clamp(stf.headX + sway, 44, Wp - 44);
  const by = Math.round(clamp(stf.headY - 6 - bh - bounce, 2, Hp - bh - 2));
  const ch = badgeChip(ctx, cx, by, stf.badgeText, busy
    ? { bg: 'rgba(76, 36, 6, 0.95)', border: 'rgba(255, 196, 84, 0.98)', fg: '#fff1c8', fs, bh, lw: 1.8, kind: 'staff', id: 'staffBadge' }
    : { bg: 'rgba(28, 20, 10, 0.86)', border: 'rgba(255, 214, 130, 0.72)', fg: '#ffe6ac', fs, bh, lw: 1.3, kind: 'staff', id: 'staffBadge' });
  stf.badge = { x: Math.round(cx - ch.w / 2), y: by, w: Math.round(ch.w), h: bh, text: stf.badgeText, busy };
  G.drawnBadges.push({ id: 'staffBadge', text: stf.badgeText });
}

// =============================================================
// v31: 🧂 시나몬 상시 병 도구 — 조리대 3D 시나몬 병의 화면 사각형(터치 판정 · 가루 파티클 시작점)
//   · G.cinna3d 는 updateCinna 가 매 프레임 갱신한다 (병 홈 사각형 homeRect · 현재 사각형 bottleRect)
// =============================================================
export function cinnaHit(x, y) {
  const c3 = G.cinna3d; if (!c3 || !c3.homeRect) return null;
  const r = c3.homeRect, pad = 6;
  if (x >= r.x0 - pad && x <= r.x1 + pad && y >= r.y0 - pad && y <= r.y1 + pad) return 'bottle';
  return null;
}
export function cinnaScreen() {
  const c3 = G.cinna3d; if (!c3) return null;
  return { spout: c3.spout ? canvasToClient(c3.spout.x, c3.spout.y) : null, cupTop: c3.cupTop ? canvasToClient(c3.cupTop.x, c3.cupTop.y) : null,
    target: c3.target ? canvasToClient(c3.target.x, c3.target.y) : null, bottle: c3.homeRect, current: c3.bottleRect, active: !!c3.active, phase: c3.phase || 'idle' };
}
function drawOverlay(now, dt) {
  const ctx = G.octx;
  if (!ctx) return;
  const Wp = G.W, Hp = G.H, dpr = G.dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, Wp, Hp);
  G.drawnBadges = [];
  G.badgeRects = [];
  G.handLog = [];
  G.itemRings.clear();
  G.pressGauge = null; G.pressBar = null; G.oilGauge = null;
  G.trayStrip = null;
  G.dragGhost = null;
  occClear();
  if (S.screen !== 'game') return;
  const fever = S.phase === 'play' && now < S.feverUntil;
  const last = (it) => it.round >= FLIP_TOTAL;
  // v8: 지금 누르는 호떡(없으면 가장 최근에 눌렀던 press 단계 호떡) 하나에만 큰 가로형 압력 바를 띄운다
  let pressActive = null;
  for (const it of S.items) {
    if (it.stage !== 'press' || it.frozenUntil > now) continue;
    if (it.pressing) { pressActive = it; break; }
    if (!pressActive || (it.pressIdleAt || 0) > (pressActive.pressIdleAt || 0)) pressActive = it;
  }

  // ===== v26: 겹침 방지 레이아웃 =====
  //  · 1순위 예약: 고정 DOM HUD(콤보·강불·피버·돌풍·소화기·경쟁 트럭) · 3D 사인(메뉴판/OPEN) · DOM 슬롯(토핑 줄·속 듬뿍) · 꾸미기 배너
  //  · 자리가 3D에 고정된 오버레이(기름 게이지 → 손님 배지/하트 → 쟁반 맛 배지 → 알바 배지)를 먼저 그려 G.occ 에 쌓고,
  //    그 뒤에 그려지는 압력 바·안내 칩·라벨이 G.occ 를 피해 자리를 잡는다.
  for (const id of ['comboTag', 'fireTag', 'feverBanner', 'gust', 'extBtn', 'rivalChip']) { const r0 = domBoxById(id); if (r0) occPush(r0.x, r0.y, r0.w, r0.h, id); }
  for (const sb of signBoxes()) occPush(sb.x0, sb.y0, sb.x1 - sb.x0, sb.y1 - sb.y0, sb.id);
  { const efS = G.hudSlots && G.hudSlots.extraFill; if (efS) occPush(efS.x, efS.y, efS.w, efS.h, 'extraFill'); }
  if (G.decorBanner) occPush(G.decorBanner.x, G.decorBanner.y, G.decorBanner.w, G.decorBanner.h, 'decorBanner');
  {
    // v26: 토핑 줄 홈 자리가 지금 떠 있는 HUD(피버/돌풍 배너·강불·콤보 등)와 겹치면 이번 프레임만 빈 자리로 옮긴다
    let trS = G.hudSlots && G.hudSlots.topRow;
    if (trS && occHitRect(trS.x, trS.y, trS.w, trS.h, 1)) {
      const alt = findAltTopRowSlot([]);
      if (alt) { G.altTopRow = alt; trS = alt; }
    }
    if (trS) occPush(trS.x, trS.y, trS.w, trS.h, 'topRow');
  }
  drawOilGauge(ctx, now);            // v9: 기름 잔량 바 + '🛢 기름 보충!' 버튼 자리를 먼저 확보

  // ---- 3D 손님 위 미세 표시 (🥨 시식 · 🔥 바삭 취향 · v24 ✨/🍯 특제 요청 · 👑 VIP 단골) ----
  G.hearts = [];
  G.walkerHints = [];
  const heartN = (G.decor && typeof G.decor.hearts === 'number') ? G.decor.hearts : regularHeartsOf(S.sim ? (S.sim.rep || 0) : 0);
  for (let i = 0; i < 3; i++) {
    const cur = custObjs[i], c = S.customers[i];
    if (!cur || !c) continue;
    const g = cur.group;
    const badgeTop = (g.userData && g.userData.kind === 'glb') ? 1.80 : (g.userData && g.userData.kind === 'dalia' ? 1.86 : 1.95);
    _v.setFromMatrixPosition(g.matrixWorld);
    const p = project(_v.x, _v.y + badgeTop, _v.z);
    if (p.z > 1) continue;
    let txt = '';
    if (c.pref === 'crispy') txt = '🔥 바삭하게';
    if (c.lured) txt = '🥨 시식';
    if (c.extra && SPECIAL[c.extra]) txt = SPECIAL[c.extra].badge;
    if (c.type === 'vip') txt = '👑 VIP 단골';
    if (c.who) txt = c.who === 'dalia' ? '🐻 달리아TV' : custEmoji(c) + ' ' + custLabel(c);
    if (txt) {
      const spx = SPECIAL[c.extra];
      const stl = c.type === 'vip'
        ? { fs: 10, bh: 16, bg: 'rgba(64, 42, 4, 0.94)', border: 'rgba(255, 214, 90, 0.98)', fg: '#fff2b8' }
        : (c.extra && spx ? { fs: 10, bh: 16, bg: 'rgba(46, 44, 62, 0.92)', border: 'rgba(255, 196, 92, 0.95)', fg: '#fff0cc' }
          : { fs: 10, bh: 16, bg: 'rgba(46, 24, 62, 0.90)', border: 'rgba(200, 150, 255, 0.85)', fg: '#f0e0ff' });
      badgeChip(ctx, clamp(p.x, 40, Wp - 40), clamp(p.y - 8, 26, Hp - 20), txt, Object.assign({ kind: 'cust', slot: i }, stl));
    }
    if (c.greetAt && now - c.greetAt < 1900) {
      badgeChip(ctx, clamp(p.x, 60, Wp - 60), clamp(p.y - 26, 26, Hp - 22), '금방 구워드릴게요~', { fs: 10, bh: 16, bg: 'rgba(240, 228, 198, 0.95)', border: 'rgba(200, 160, 90, 0.9)', fg: '#4a2c08', kind: 'cust', slot: i });
    }
    // v24: 단골 평판(★)이 높을수록 손님 머리 위/주변에 ❤️ 단골 마크 1~4개
    if (heartN > 0) {
      const bob = Math.sin(now / 320 + i * 1.7) * 2.2;
      const hx0 = clamp(p.x, 26, Wp - 26), hy0 = clamp(p.y - 2, 20, Hp - 14);
      const offs = [[-19, -4], [19, -6], [-11, -17], [11, -19], [0, -27], [-26, -18], [26, -20], [0, -4]];
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let k = 0; k < Math.min(4, heartN); k++) {
        const ox = offs[k % offs.length][0], oy = offs[k % offs.length][1] + bob * (k % 2 ? -1 : 1);
        const px = clamp(hx0 + ox, 12, Wp - 12), py = clamp(hy0 + oy, 10, Hp - 10);
        ctx.font = '800 13px "Noto Sans KR", sans-serif';
        ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillText('❤️', px + 1, py + 1);
        ctx.fillStyle = '#fff'; ctx.fillText('❤️', px, py);
      }
      ctx.restore();
      G.hearts.push({ slot: i, n: Math.min(4, heartN), x: Math.round(hx0), y: Math.round(hy0) });
    }
  }

  // ---- v11: 손님 앞 보온 쟁반 맛 배지 스트립 · 3D 알바생 상태 배지 ----
  drawTrayOverlay(ctx, now);
  drawStaffBadge(ctx, now);
  // ---- v36: 골목 행인 관심 말풍선(머리 위 ❗ 호떡! / 👀 호떡?) ----
  drawWalkerHints(ctx, now);

  // v25: 도마 빚기 3단계 안내 칩 (도마 위) — 1/3 펴기 → 2/3 속 넣기 → 3/3 오므리기
  if (G.boardShape && G.boardShape.step > 0 && S.phase === 'play') {
    const bs = G.boardShape;
    const ing = ING[bs.ing] || ING.honey;
    const bp = project(LAYOUT.bench.board.x, LAYOUT.bench.board.y + 0.12, LAYOUT.bench.board.z);
    const txt = bs.step === 1 ? ('1/3 🫓 반죽 펴기 · 톡 → ' + ing.emoji + ' ' + ing.name + ' 속 넣기')
      : bs.step === 2 && S.bench.shape && S.bench.shape.fromBtn ? (S.bench.shape.honey ? '🍯 꿀 듬뿍! · 도마 톡 → 철판' : ing.emoji + ' ' + ing.name + ' 담음 · 도마 톡 → 철판')
      : bs.step === 2 ? (S.bench.shape && S.bench.shape.honey ? '2/3 🍯 꿀 듬뿍! · 톡 → 오므리기' : bs.extra ? '2/3 ✨ 속 듬뿍! · 톡 → 오므리기' : '2/3 ' + ing.emoji + ' 속 넣음 · 톡 → 오므리기')
      : (S.bench.shape && S.bench.shape.honey ? '3/3 🍯 꿀 듬뿍 완료 · 철판으로 끌기' : '3/3 🙌 오므리기 완료 · 철판으로 끌기');
    ctx.font = '800 11px Jua, "Noto Sans KR", sans-serif';
    const chipW = Math.ceil(ctx.measureText(txt).width + 16), chipH = 18;
    const es = G.hudSlots && G.hudSlots.extraFill;
    // v26: 도마 안내 칩 전용 후보 — 속 듬뿍 버튼 오른쪽 → 왼쪽 → 위, 도마 위/아래, 그리고 화면 빈 자리 스캔
    const cands = [];
    const cxm = clamp(bp.x, chipW / 2 + 4, Wp - chipW / 2 - 4);
    if (bs.step === 2 && !bs.extra && es) {
      cands.push([es.x + es.w + 6 + chipW / 2, es.y], [es.x - 6 - chipW / 2, es.y], [cxm, Math.max(4, es.y - 26)]);
    }
    cands.push([cxm, clamp(bp.y - 48, 4, Hp - chipH - 2)], [cxm, clamp(bp.y + 26, 4, Hp - chipH - 2)]);
    let chipX = cxm, chipTop = clamp(bp.y - 48, 4, Hp - chipH - 2), chipOk = false;
    const tryChip = (cx, cy) => {
      const x0 = Math.round(clamp(cx - chipW / 2, 2, Math.max(2, Wp - chipW - 2))), y0 = Math.round(clamp(cy, 2, Math.max(2, Hp - chipH - 2)));
      if (occHitRect(x0, y0, chipW, chipH, 1)) return false;
      chipX = x0 + chipW / 2; chipTop = y0; return true;
    };
    for (const [cx, cy] of cands) { if (tryChip(cx, cy)) { chipOk = true; break; } }
    if (!chipOk) {
      outerChip: for (let y = Hp - chipH - 2; y >= 2; y -= 2) for (let x = 2; x + chipW <= Wp - 2; x += 4) {
        if (!occHitRect(x, y, chipW, chipH, 1)) { chipX = x + chipW / 2; chipTop = y; chipOk = true; break outerChip; }
      }
    }
    if (!chipOk) { chipX = cxm; chipTop = clamp(bp.y - 48, 4, Hp - chipH - 2); }
    const info = badgeChip(ctx, chipX, chipTop, txt, { bg: bs.extra ? 'rgba(72,48,4,0.94)' : 'rgba(30,20,8,0.90)', border: bs.extra ? 'rgba(255,224,102,0.98)' : 'rgba(255,206,110,0.85)', fg: '#fff0c4', fs: 11, id: 'boardStep', kind: 'board' });
    G.boardShape.chip = { x: +(chipX - info.w / 2).toFixed(1), y: +chipTop.toFixed(1), w: +info.w.toFixed(1), h: +info.h.toFixed(1), text: txt };
    G.drawnBadges.push({ id: 'boardStep', text: txt });
  }

  // ---- 반죽별 진행 링 · 배지 · 압력 게이지 ----
  const list = S.items.slice().sort((a, b) => a.y - b.y);
  for (const it of list) {
    const hp = itemProj(it);
    if (hp.z > 1 || hp.x < -60 || hp.x > Wp + 60) continue;
    const x = hp.x, y = hp.y;
    const r = Math.max(9, hp.r);            // 화면 투영 반지름
    if (it.stage === 'reserved') {
      ctx.save(); ctx.strokeStyle = 'rgba(255,215,94,0.75)'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.ellipse(x, y + r * 0.35, r * 1.05, r * 0.55, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      continue;
    }
    if (it.stage === 'burnt') {
      // 탄 숯덩이 — 굵은 빨간 테두리 + '탐! 버리기' 배지
      const pulse = 0.6 + 0.4 * Math.sin(now / 110);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,80,60,' + pulse + ')'; ctx.lineWidth = 4.4;
      ctx.beginPath(); ctx.ellipse(x, y, r * 1.22, r * 0.78, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      G.itemRings.set(it.id, { x, y, rx: r * 1.22, ry: r * 0.78, kind: 'burnt' });
      badgeChip(ctx, x, y - r * 1.75 - 4, '탐! 버리기', { bg: 'rgba(64, 12, 8, 0.92)', border: 'rgba(255,120,90,0.95)', fg: '#ffd0c4', fs: 12 });
      G.drawnBadges.push({ id: it.id, text: '탐! 버리기' });
      continue;
    }
    if (it.frozenUntil > now) {
      ctx.save(); ctx.strokeStyle = 'rgba(160,225,255,0.9)'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.ellipse(x, y, r * 1.25, r * 0.8, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      badgeChip(ctx, x, y - r * 1.9, '❄ 얼음! 탭×' + (it.freezeHp || 0), { bg: 'rgba(14,40,64,0.9)', border: 'rgba(150,220,255,0.9)', fg: '#d6f2ff', fs: 11 });
      continue;
    }

    // ===== v8: 실시간 누름 압력 게이지 (stage 'press') — 손가락에 안 가리는 가로형 바 =====
    if (it.stage === 'press') {
      const q = clamp(it.pressQ || 0, 0, 1);
      // v25: ✨ 속 듬뿍(extra) 호떡은 과압 구간이 78%부터 — 호떡별 과압 구간 사용
      const overZone = pressOverZoneOf(it);
      const inGood = q >= PRESS_ZONE_GOOD && q <= overZone;
      const inOver = q > overZone;
      // 호떡 바로 둘레의 보조 링(손가락 아래 — 가늘지만 현재 압력 색으로 또렷하게)
      const R = Math.max(r * 1.30, 22);
      const a0 = -Math.PI / 2;
      // v25: 압착 중 기름이 넉넉하면 호떡 둘레에 반짝이는 기름막 후광(지글 연출)
      if (it.pressing && (S.oil >= OIL_WARN || now < S.oilBonusUntil)) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,224,120,' + (0.32 + 0.18 * Math.sin(now / 80)) + ')'; ctx.lineWidth = 7; ctx.lineCap = 'round';
        ctx.shadowColor = '#ffcf5c'; ctx.shadowBlur = 12;
        ctx.beginPath(); ctx.ellipse(x, y, R + 6, (R + 6) * 0.68, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      ctx.save(); ctx.lineCap = 'round';
      ctx.lineWidth = 4.8; ctx.strokeStyle = 'rgba(16, 12, 8, 0.6)';
      ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 3.6;
      ctx.strokeStyle = inOver ? '#ff6b4a' : (inGood ? '#ffe066' : '#a8e67e');
      ctx.shadowColor = inOver ? '#ff5a3a' : (inGood ? '#ffcf5c' : '#8fe27a'); ctx.shadowBlur = inGood || inOver ? 12 : 4;
      if (q > 0.004) { ctx.beginPath(); ctx.arc(x, y, R, a0, a0 + Math.PI * 2 * q); ctx.stroke(); }
      ctx.shadowBlur = 0;
      ctx.restore();
      G.itemRings.set(it.id, { x, y, rx: R, ry: R, kind: 'press' });
      // 큰 가로형 압력 게이지 바 — 호떡 중심에서 위로 PRESS_BAR_UP px 띄운 곳
      let barInfo = null, txt;
      if (pressActive === it) {
        barInfo = drawPressBar(ctx, x, y, q, { id: it.id, inGood, inOver, pressing: !!it.pressing, now, overZone, extra: !!it.extra });
        txt = barInfo.label;
      } else {
        txt = inOver ? ('⚠ 과압! ' + Math.round(q * 100) + '%') : (inGood ? ('👌 딱 좋음! ' + Math.round(q * 100) + '%') : (it.pressing ? ('누르는 중… ' + Math.round(q * 100) + '%') : (it.pressQ > 0.02 ? ('또 누르기 ' + Math.round(q * 100) + '%') : '꾹 눌러 압착!')));
        badgeChip(ctx, x, y - R - 22, txt, { fs: 12 });
      }
      G.drawnBadges.push({ id: it.id, text: txt });
      // 게이지 수치 + 바 지오메트리 (테스트/디버그 훅)
      G.pressGauge = { id: it.id, q: +q.toFixed(3), inGood, inOver, pressing: !!it.pressing, extra: !!it.extra, overZone: +overZone.toFixed(2),
        bar: barInfo ? { x: barInfo.x, y: barInfo.y, w: barInfo.w, h: barInfo.h, cx: barInfo.cx, cy: barInfo.cy, offsetY: barInfo.offsetY, gapY: barInfo.gapY, mode: barInfo.mode, zones: barInfo.zones } : null };
      continue;
    }

    // ===== 굽기 진행 링 (front/back) =====
    const inGold = it.cook >= GOLD_START && it.cook < BURN_AT;
    const inPerfect = it.cook >= PERFECT_A && it.cook <= PERFECT_B;
    const inWarn = it.cook >= WARN_START && it.cook < BURN_AT;
    const crispBonus = now < (S.oilBonusUntil || 0);
    const crispyReady = last(it) && (it.cook >= CRISPY_COOK_MIN || crispBonus);
    // 익힘 링: 평소엔 얇고 흐리게, 완벽 구간(PERFECT_A~B)만 밝은 띠로 표시, 타기 직전에만 굵은 빨강 + 검은 연기
    const R = Math.max(r * 1.2, 17);
    const a0 = -Math.PI / 2;
    const at = (v) => a0 + Math.PI * 2 * (v / 100);
    const rx = R + 4, ry = R * 0.82 + 4;
    G.itemRings.set(it.id, { x, y, rx, ry, kind: 'cook' });
    ctx.save(); ctx.lineCap = 'butt';
    const arc = (from, to, col, lw, blur, scol) => {
      ctx.lineWidth = lw; ctx.strokeStyle = col;
      if (blur) { ctx.shadowColor = scol; ctx.shadowBlur = blur; } else ctx.shadowBlur = 0;
      ctx.beginPath();
      const steps = Math.max(6, Math.ceil((to - from) / 0.14));
      for (let i = 0; i <= steps; i++) { const a = from + (to - from) * i / steps; const px2 = x + Math.cos(a) * rx, py2 = y + Math.sin(a) * ry; if (i === 0) ctx.moveTo(px2, py2); else ctx.lineTo(px2, py2); }
      ctx.stroke(); ctx.shadowBlur = 0;
    };
    const perfCol = crispyReady ? '#ffb02e' : (last(it) ? '#9fe7ff' : '#7dff9e');
    const warnPulse = 0.5 + 0.5 * Math.sin(now / 80);
    if (inWarn) {
      arc(a0, a0 + Math.PI * 2, 'rgba(255,70,50,' + (0.35 + 0.35 * warnPulse) + ')', 6, 18, '#ff3a20');
      arc(a0, at(clamp(it.cook, 0, 100)), '#ff4a32', 6, 10, '#ff3a20');
    } else {
      arc(a0, a0 + Math.PI * 2, 'rgba(8, 6, 3, 0.34)', 2.6);
      if (inPerfect) arc(a0, a0 + Math.PI * 2, perfCol, 3.4 + 0.8 * Math.sin(now / 90), 18, perfCol);   // 지금!
      // 완벽 구간 띠 — 언제 눌러야 하는지 처음부터 보인다
      arc(at(PERFECT_A), at(PERFECT_B), 'rgba(8, 6, 3, 0.7)', 8);
      arc(at(PERFECT_A), at(PERFECT_B), perfCol, 5.2, inPerfect ? 16 : 0, perfCol);
      if (it.cook > 0.5) arc(a0, at(Math.min(it.cook, PERFECT_A)), 'rgba(255,240,206,0.80)', 2.4);
    }
    const pEnd = at(clamp(it.cook, 0, 100));
    const dotR = inPerfect ? 4.6 + 0.9 * Math.sin(now / 90) : 3.6;
    ctx.fillStyle = inWarn ? '#fff0ea' : '#ffffff'; ctx.strokeStyle = 'rgba(8,6,3,0.7)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(x + Math.cos(pEnd) * rx, y + Math.sin(pEnd) * ry, dotR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (inWarn && !fever) {
      // 검은 연기 — 타기 직전 (흰 김 위에서도 보이게 진하고 크게)
      for (let k = 0; k < 9; k++) {
        const ph = ((now / 850) + k / 9) % 1;
        const sx = x + Math.sin(k * 2.4 + now / 420) * r * 0.55 + (ph * r * 0.5);
        const sy = y - r * 0.15 - ph * r * 2.0, sr = r * (0.3 + 0.42 * ph);
        const al = 0.92 * (1 - ph * 0.8);
        const g2 = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr);
        g2.addColorStop(0, 'rgba(24,18,16,' + al + ')'); g2.addColorStop(0.55, 'rgba(34,26,22,' + (al * 0.7) + ')'); g2.addColorStop(1, 'rgba(34,26,22,0)');
        ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,90,70,' + (0.65 + 0.35 * Math.sin(now / 70)) + ')';
      ctx.font = '900 ' + Math.round(r * 0.62) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('!', x + R * 0.9, y - R * 0.75);
    }
    if (fever) { const capA = a0 + Math.PI * 2 * FEVER_CAP / 100; ctx.strokeStyle = '#ff9b3d'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(x, y, rx + 5, ry + 5, 0, capA - 0.1, capA + 0.1); ctx.stroke(); }
    if (it.flashT && now - it.flashT < 620) {
      const k = (now - it.flashT) / 620; ctx.save(); ctx.globalAlpha = 1 - k; ctx.strokeStyle = last(it) ? '#9fe7ff' : '#ffe066'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(x, y, (rx + 4) * (1 + k * 0.6), (ry + 4) * (1 + k * 0.6), 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    ctx.restore();
    // 뒤집기 단계 핍 4개
    const pipY = y - ry - 9;
    for (let k = 0; k < FLIP_TOTAL + 1; k++) {
      const px = x + (k - FLIP_TOTAL / 2) * 9.5;
      const done = k < it.round, cur = k === it.round, isLast = k === FLIP_TOTAL;
      if (done) { ctx.fillStyle = '#ffd75e'; ctx.beginPath(); ctx.arc(px, pipY, 3, 0, Math.PI * 2); ctx.fill(); }
      else if (cur) { const pr = 3.4 + 1.1 * Math.sin(now / 150); ctx.fillStyle = isLast ? '#9fe7ff' : '#fff3c8'; ctx.shadowColor = isLast ? '#7fd8ff' : '#ffcf5c'; ctx.shadowBlur = 8; ctx.beginPath(); ctx.arc(px, pipY, pr, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0; }
      else { ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(px, pipY, 2.6, 0, Math.PI * 2); ctx.stroke(); }
    }
    // 보온 배지 (가장자리 + 다 익음)
    const g = plateGeom();
    const zoneName = g && Math.hypot((it.x - 0.5) * g.ar, it.y - 0.5) <= g.centerRn + g.rn * 0.12 ? 'center' : 'edge';
    if (zoneName === 'edge' && last(it) && it.cook >= GOLD_START) {
      badgeChip(ctx, x, y - ry - 28, '♨ 보온', { bg: 'rgba(16, 40, 50, 0.86)', border: 'rgba(159,231,255,0.75)', fg: '#c8f2ff', fs: 10, bh: 15 });
    }
    // 지금 할 차례 배지 (황금 구간)
    if (inGold && !inWarn) {
      const txt = last(it) ? (crispyReady ? '🔥 바삭!' : '건져내기!') : ('뒤집기 ' + (it.round + 1) + '/' + FLIP_TOTAL);
      badgeChip(ctx, x, y + ry + 4, txt, { bg: crispyReady ? 'rgba(74, 32, 4, 0.9)' : (last(it) ? 'rgba(10, 36, 52, 0.88)' : 'rgba(34, 22, 4, 0.84)'),
        border: crispyReady ? 'rgba(255,186,74,0.95)' : (last(it) ? 'rgba(159,231,255,0.8)' : 'rgba(255,214,96,0.75)'),
        fg: crispyReady ? '#ffe2a6' : (last(it) ? '#c8f2ff' : '#ffe08a'), fs: 11, bh: 17 });
      G.drawnBadges.push({ id: it.id, text: txt });
    }
    // 화재 배지
    if (S.fire && S.fire.active) {
      const fp = normToPx(S.fire.x, S.fire.y);
      const fd = Math.hypot(fp.x - x, fp.y - y);
      // 배지 자체는 아래에서 한 번만
      void fd;
    }
  }

  // ---- v17: 호떡 맛 배지 (작고 깔끔한 이모지 칩) — 굽는 중인 모든 호떡 옆/아래에 겹치지 않게 자동 배치 ----
  //   · 3D 토핑 위에 2D 로도 🍯/🌻/🧀/🍠 를 붙여 한눈에 즉시 구분 된다(생반죽·탄 호떡 제외).
  //   · 후보 위치: 왼쪽 → 오른쪽 → 아래 → 위 → 대각선 — 이미 그린 배지·압력 바·다른 호떡과 겹치면 다음 후보.
  G.tasteBadges = [];
  {
    const TASTE = {
      honey: { emoji: '🍯', border: 'rgba(255,196,80,0.96)', bg: 'rgba(64,38,6,0.94)' },
      seed: { emoji: '🌻', border: 'rgba(216,172,110,0.96)', bg: 'rgba(44,30,12,0.94)' },
      cheese: { emoji: '🧀', border: 'rgba(255,226,96,0.96)', bg: 'rgba(60,46,6,0.94)' },
      sweet: { emoji: '🍠', border: 'rgba(214,142,255,0.96)', bg: 'rgba(48,22,66,0.94)' },
    };
    const overlaps = (a, b) => !(a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5);
    const obs = G.badgeRects.slice();
    if (G.pressBar) { obs.push({ x: G.pressBar.x, y: G.pressBar.y, w: G.pressBar.w, h: G.pressBar.h }); if (G.pressBar.labelY !== G.pressBar.y || G.pressBar.labelH !== G.pressBar.h) obs.push({ x: G.pressBar.labelX, y: G.pressBar.labelY, w: G.pressBar.labelW, h: G.pressBar.labelH }); }
    const tbw = Wp < 480 ? 19 : 20, tbh = Wp < 480 ? 15 : 16, tfs = Wp < 480 ? 10 : 11;
    for (const it of list) {
      if (it.stage === 'reserved' || it.stage === 'burnt') continue;
      const ing = ING[it.ing] ? it.ing : 'honey';
      const td = TASTE[ing] || TASTE.honey;
      const hp = itemProj(it);
      if (hp.z > 1 || hp.x < -30 || hp.x > Wp + 30) continue;
      const x = hp.x, y = hp.y, r = Math.max(9, hp.r);
      const rx = it.stage === 'press' ? Math.max(r * 1.30, 22) : r * 1.32 + 5;
      const ry = it.stage === 'press' ? rx : r * 1.32 * 0.82 + 5;
      const cands = [
        { cx: x - rx - tbw / 2 - 1, cy: y - tbh / 2 },
        { cx: x + rx + tbw / 2 + 1, cy: y - tbh / 2 },
        { cx: x, cy: y + ry + 2 },
        { cx: x, cy: y - ry - tbh - 2 },
        { cx: x - rx * 0.72 - tbw / 2, cy: y + ry * 0.72 },
        { cx: x + rx * 0.72 + tbw / 2, cy: y + ry * 0.72 },
        { cx: x - rx * 0.72 - tbw / 2, cy: y - ry * 0.72 - tbh },
        { cx: x + rx * 0.72 + tbw / 2, cy: y - ry * 0.72 - tbh },
      ];
      let pick = null;
      for (const c of cands) {
        const rect = { x: Math.round(clamp(c.cx - tbw / 2, 2, Math.max(2, Wp - tbw - 2))), y: Math.round(clamp(c.cy, 2, Math.max(2, Hp - tbh - 2))), w: tbw, h: tbh };
        let hit = false;
        for (const b of obs) if (overlaps(rect, b)) { hit = true; break; }
        if (hit) continue;
        for (const o of list) {
          if (o.id === it.id) continue;
          const op = itemProj(o); if (op.z > 1) continue;
          const orx = Math.max(9, op.r) * 1.25 + tbw / 2, ory = Math.max(9, op.r) * 0.95 + tbh / 2;
          const nx = (rect.x + rect.w / 2 - op.x) / orx, ny = (rect.y + rect.h / 2 - op.y) / ory;
          if (nx * nx + ny * ny < 1) { hit = true; break; }
        }
        if (!hit) { pick = rect; break; }
      }
      if (!pick) pick = { x: Math.round(clamp(x - tbw / 2, 2, Math.max(2, Wp - tbw - 2))), y: Math.round(clamp(y + ry + 2, 2, Math.max(2, Hp - tbh - 2))), w: tbw, h: tbh };
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 4;
      ctx.fillStyle = td.bg; rr(ctx, pick.x, pick.y, pick.w, pick.h, pick.h / 2); ctx.fill();
      ctx.shadowBlur = 0; ctx.strokeStyle = td.border; ctx.lineWidth = 1.3;
      rr(ctx, pick.x, pick.y, pick.w, pick.h, pick.h / 2); ctx.stroke();
      ctx.font = '800 ' + tfs + 'px Jua, "Noto Sans KR", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff6dc'; ctx.fillText(td.emoji, pick.x + pick.w / 2, pick.y + pick.h / 2 + 1);
      ctx.restore();
      const rec = { kind: 'taste', id: 'taste-' + it.id, item: it.id, ing, emoji: td.emoji, text: td.emoji, x: pick.x, y: pick.y, w: pick.w, h: pick.h };
      G.badgeRects.push(rec); G.tasteBadges.push(rec); obs.push(rec); occPush(rec.x, rec.y, rec.w, rec.h, 'taste');
      G.drawnBadges.push({ id: 'taste-' + it.id, text: td.emoji });
    }
  }

  // ---- 화재 배지 (v26: 먼저 놓인 HUD·배지·압력 바 자리를 피해 빈 곳에 띄운다) ----
  if (S.fire && S.fire.active) {
    const fp = normToPx(S.fire.x, S.fire.y);
    const fTxt = '🔥 불이야! 소화기 꾹', fFs = 12;
    ctx.font = '800 ' + fFs + 'px Jua, "Noto Sans KR", sans-serif';
    const fW = Math.ceil(ctx.measureText(fTxt).width + 16), fH = Math.max(18, fFs + 7);
    const fax = clamp(fp.x, 70, Wp - 70), fay = clamp(fp.y - 58, 44, Hp - 30);
    let fcx = fax, fy0 = fay, fOk = false;
    const fCands = [[fax, fay], [fax, fay - fH - 4], [fax, fay + fH + 4], [fax - 70, fay], [fax + 70, fay], [Wp / 2, 4], [Wp / 2, Hp - fH - 4]];
    for (const [cx, cy] of fCands) {
      const x0 = Math.round(clamp(cx - fW / 2, 2, Math.max(2, Wp - fW - 2))), y0 = Math.round(clamp(cy, 2, Math.max(2, Hp - fH - 2)));
      if (!occHitRect(x0, y0, fW, fH, 1)) { fcx = x0 + fW / 2; fy0 = y0; fOk = true; break; }
    }
    if (!fOk) {
      outerFire: for (let y = 2; y + fH <= Hp - 2; y += 2) for (let x = 2; x + fW <= Wp - 2; x += 4) {
        if (!occHitRect(x, y, fW, fH, 1)) { fcx = x + fW / 2; fy0 = y; fOk = true; break outerFire; }
      }
    }
    badgeChip(ctx, fcx, fy0, fTxt, { bg: 'rgba(70, 16, 6, 0.92)', border: 'rgba(255,140,80,0.95)', fg: '#ffd8b8', fs: fFs });
    G.drawnBadges.push({ id: 'fire', text: fTxt });
  }

  // ---- 재료통 HUD 라벨은 DOM 버튼(.tubbtn)이 담당 — 3D 도마·쓰레기통 위 미세 라벨 (v26: 먼저 놓인 HUD·칩을 피해 자리를 고른다) ----
  const labelAt = (key, txt, o) => {
    const c = benchCenter(key); if (!c) return;
    const cc = clientToCanvas(c.x, c.y);
    const fs = (o && o.fs) || 10, bh = (o && o.bh) || 15;
    ctx.font = '800 ' + fs + 'px Jua, "Noto Sans KR", sans-serif';
    const w = Math.ceil(ctx.measureText(txt).width + 16);
    const ax = clamp(cc.x, 34, Wp - 34), ay = clamp(cc.y + ((o && o.dy) || 20), 14, Hp - 20);
    const cands = [[ax, ay], [ax - 28, ay], [ax + 28, ay], [ax - 56, ay], [ax + 56, ay], [ax, ay - bh - 4], [ax, ay - bh * 2 - 8], [ax, 4], [ax, Hp - bh - 3]];
    let pick = null;
    for (const [cx, cy] of cands) {
      const x0 = Math.round(clamp(cx - w / 2, 2, Math.max(2, Wp - w - 2))), y0 = Math.round(clamp(cy, 2, Math.max(2, Hp - bh - 2)));
      if (!occHitRect(x0, y0, w, bh, 1)) { pick = { x: x0, y: y0 }; break; }
    }
    if (!pick) pick = { x: Math.round(clamp(ax - w / 2, 2, Math.max(2, Wp - w - 2))), y: Math.round(clamp(ay, 2, Math.max(2, Hp - bh - 2))) };
    badgeChip(ctx, pick.x + w / 2, pick.y, txt, o);
  };
  labelAt('board', '도마 · 생반죽', { fs: 10, bh: 15, bg: 'rgba(24, 16, 8, 0.72)', border: 'rgba(190,150,90,0.55)', fg: '#f4dcb0', dy: 22 });
  labelAt('trash', '🗑 쓰레기', { fs: 10, bh: 15, bg: 'rgba(20, 22, 26, 0.72)', border: 'rgba(150,160,175,0.55)', fg: '#d8dee8', dy: 26 });
  // v35: 속재료 통 이름은 통 겉면 라벨에 인쇄돼 있어 떠 있는 글자 라벨을 따로 그리지 않는다(겹침 방지)

  // ---- v31: 🧂 상시 시나몬 병 바닥 라벨 — 병 바로 아래를 우선, 다른 HUD·라벨·소품·기름 게이지를 피해 자리를 잡는다 ----
  {
    const c3 = G.cinna3d;
    if (c3 && c3.homeRect) {
      const txt = '🧂 시나몬', fs = 10, bh = 15;
      ctx.font = '800 ' + fs + 'px Jua, "Noto Sans KR", sans-serif';
      const w = Math.ceil(ctx.measureText(txt).width + 16);
      const hr = c3.homeRect, cx0 = (hr.x0 + hr.x1) / 2;
      const B = LAYOUT.bench;
      const blockers = (G.occ || []).slice();
      try {
        blockers.push(hr);
        for (const bb of [boxWorldP(B.board.x - B.board.w / 2 - 0.035, B.board.x + B.board.w / 2 + 0.035, 0.92, 1.16, B.board.z - B.board.d / 2 - 0.035, B.board.z + B.board.d / 2 + 0.035),
          boxWorldP(B.oil.x - 0.07, B.oil.x + 0.07, 0.92, 1.20, B.oil.z - 0.07, B.oil.z + 0.07),
          boxWorldP(B.trash.x - 0.12, B.trash.x + 0.12, 0.92, 1.20, B.trash.z - 0.12, B.trash.z + 0.12)]) blockers.push({ x0: bb.x0, y0: bb.y0, x1: bb.x1, y1: bb.y1 });
        for (const pp of [...INTERIOR.propsR, ...INTERIOR.propsL]) { const bb = boxWorldP(pp.x0, pp.x1, pp.y0, pp.y1, pp.z0, pp.z1); if (bb && isFinite(bb.x0)) blockers.push({ x0: bb.x0, y0: bb.y0, x1: bb.x1, y1: bb.y1 }); }
        if (G.oilGauge && G.oilGauge.bar) { const o = G.oilGauge.bar; blockers.push({ x0: o.x, y0: o.y, x1: o.x + o.w, y1: o.y + o.h }); }
        // v35: '🛢 기름 보충!' 배지(#oilQuick · 펄스로 살짝 커짐)도 피한다 — 기름병이 시나몬 병 옆으로 오면서 배지와 겹칠 수 있다
        if (G.oilGauge && G.oilGauge.refillBadge) { const o = G.oilGauge.refillBadge; blockers.push({ x0: o.x - 6, y0: o.y - 6, x1: o.x + o.w + 6, y1: o.y + o.h + 6 }); }
      } catch (e) {}
      const free = (x, y) => {
        const r = { x0: x, y0: y, x1: x + w, y1: y + bh };
        if (r.x0 < 1 || r.y0 < 1 || r.x1 > Wp - 1 || r.y1 > Hp - 1) return false;
        for (const b of blockers) {
          const q = b.x0 !== undefined ? b : { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h };
          if (!(r.x1 <= q.x0 + 1 || q.x1 <= r.x0 + 1 || r.y1 <= q.y0 + 1 || q.y1 <= r.y0 + 1)) return false;
        }
        return true;
      };
      // v35: 시나몬 병 바로 위 자리가 식용유 병(오른쪽 옆자리로 옮겨짐)과 살짝 걸리면 → 그 위·좌우로 비켜 놓는다
      const cands = [[cx0, hr.y1 + 2], [cx0 - 16, hr.y1 + 2], [cx0 + 16, hr.y1 + 2], [cx0 - 32, hr.y1 + 2], [cx0 + 32, hr.y1 + 2],
        [hr.x1 + 4 + w / 2, (hr.y0 + hr.y1) / 2], [hr.x0 - 4 - w / 2, (hr.y0 + hr.y1) / 2], [cx0, hr.y0 - bh - 3], [cx0 + 12, hr.y0 - bh - 3], [cx0 - 12, hr.y0 - bh - 3], [cx0, Hp - bh - 3]];
      let pick = null;
      for (const [px, py] of cands) {
        const x = Math.round(clamp(px - w / 2, 2, Math.max(2, Wp - w - 2))), y = Math.round(clamp(py, 2, Math.max(2, Hp - bh - 2)));
        if (free(x, y)) { pick = { x, y }; break; }
      }
      if (!pick) pick = { x: Math.round(clamp(cx0 - w / 2, 2, Math.max(2, Wp - w - 2))), y: Math.round(clamp(hr.y1 + 2, 2, Math.max(2, Hp - bh - 2))) };
      badgeChip(ctx, pick.x + w / 2, pick.y, txt, { fs, bh, bg: 'rgba(46, 26, 8, 0.82)', border: 'rgba(255, 186, 98, 0.75)', fg: '#ffe3b0', id: 'cinnaLabel', kind: 'cinnaLabel' });
    }
  }

  // ---- 3D 짧은 손 로그 (빚기 · 뒤집기 · 누르기 · 밀기 · 기름) ----
  const quantize = (x, y) => ({ x: clamp(x, 10, Wp - 10), y: clamp(y, 10, Hp - 10) });
  const pushHand = (kind, cx, cy, ang, len) => {
    const cl = quantize(cx, cy);
    G.handLog.push({ x: Math.round(cl.x), y: Math.round(cl.y), ang: Math.round((ang || 0) * 100) / 100, len: Math.round(len || 34), kind });
  };
  // 빚기 손 (도마 → 철판)
  const task = S.bench.task;
  if (task) {
    const k = clamp((now - task.t0) / (task.dur || 460), 0, 1);
    const bc = benchCenter('board'), bcC = bc ? clientToCanvas(bc.x, bc.y) : { x: Wp * 0.25, y: Hp * 0.8 };
    const dst = normToPx(task.x !== undefined ? task.x : 0.5, task.y !== undefined ? task.y : 0.52);
    const e = k * k * (3 - 2 * k);
    const hx = bcC.x + (dst.x - bcC.x) * e;
    const hy = bcC.y + (dst.y - bcC.y) * e - Math.sin(Math.PI * k) * 22;
    pushHand('craft', hx, hy, Math.atan2(dst.y - bcC.y, dst.x - bcC.x), 34);
  }
  // 뒤집기 손 (뒤집개)
  if (handFlip) {
    const age = now - handFlip.t0;
    if (age > 340) handFlip = null;
    else {
      const it = S.items.find((x) => x.id === handFlip.id);
      if (it) { const hp = itemProj(it); pushHand('flip', hp.x + 10, hp.y - 12 - Math.sin(Math.PI * clamp(age / 340, 0, 1)) * 16, -0.9, 30); }
    }
  }
  // 누르기 손 (누르개 위치)
  if (presserObj && presserObj.group.visible) {
    const pp = project(presserObj.group.position.x, presserObj.group.position.y + 0.3, presserObj.group.position.z);
    pushHand('press', pp.x, pp.y, -Math.PI / 2, 36);
  }
  // 밀기 손 (드래그 중)
  for (const it of S.items) if (it.dragging) { const hp = itemProj(it); pushHand('push', hp.x + 12, hp.y - 6, -0.5, 32); }
  // 기름 붓기 손
  if (now - (S.oilWave ? S.oilWave.t0 : -99999) < 900) {
    const oc = benchCenter('oil'); if (oc) { const cc = clientToCanvas(oc.x, oc.y); pushHand('oil', cc.x, cc.y - 18, -0.6, 34); }
  }
  // ---- v17/v18: 도마 생반죽 · 재료통을 철판으로 끄는 시각 고스트 + 드롭 자리 링 + 현재 맛(이모지+이름) 배지 ----
  if (G.drag) {
    const d = G.drag;
    const ing = ING[d.ing] || ING.honey;
    const raw = d.fromBoard || d.src === 'dough' || d.src === 'board';
    const emoji = raw ? '🥟' : ing.emoji;
    const gx = clamp(d.x, 16, Wp - 16), gy = clamp(d.y, 16, Hp - 16);
    // 드롭 자리 링(빈 철판 위) — 반죽이 앉을 반지름 미리보기
    let ring = null;
    if (d.targetPlate) {
      const p = normToPx(clamp(d.nx, 0.02, 0.98), clamp(d.ny, 0.02, 0.98));
      const rr0 = Math.max(16, G.itemR * 1.08);
      ring = { x: +p.x.toFixed(1), y: +p.y.toFixed(1), rx: +(rr0 * 1.22).toFixed(1), ry: +(rr0 * 0.86).toFixed(1) };
      ctx.save();
      ctx.strokeStyle = raw ? 'rgba(255, 224, 130, 0.95)' : 'rgba(159, 231, 255, 0.95)';
      ctx.lineWidth = 3; ctx.setLineDash([7, 5]); ctx.lineDashOffset = -(now / 40) % 12;
      ctx.shadowColor = raw ? 'rgba(255, 200, 80, 0.9)' : 'rgba(120, 200, 255, 0.85)'; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, ring.rx, ring.ry, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]); ctx.shadowBlur = 0;
      ctx.fillStyle = raw ? 'rgba(255, 224, 130, 0.16)' : 'rgba(159, 231, 255, 0.16)';
      ctx.fill();
      ctx.restore();
      const tip = ing.emoji + ' ' + ing.name + ' 놓기!';
      badgeChip(ctx, clamp(p.x, 46, Wp - 46), clamp(p.y - ring.ry - 18, 2, Hp - 18), tip, { fs: 10, bh: 16, bg: 'rgba(30, 20, 8, 0.86)', border: raw ? 'rgba(255, 224, 130, 0.9)' : 'rgba(159, 231, 255, 0.9)', fg: '#fff2cc', kind: 'dragTip', id: 'dragTip' });
    }
    // 손가락을 따라오는 반죽 고스트
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 8;
    ctx.fillStyle = raw ? 'rgba(248, 232, 200, 0.96)' : 'rgba(30, 22, 10, 0.92)';
    ctx.beginPath(); ctx.arc(gx, gy - 16, 15, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = raw ? '#ffd76e' : 'rgba(255, 214, 120, 0.95)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = '800 15px Jua, "Noto Sans KR", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff6da'; ctx.fillText(emoji, gx, gy - 15);
    ctx.restore();
    // v18: 고스트 아래에 '현재 선택된 맛' 배지 — 이모지 + 맛 이름(🍯 꿀 · 🌻 씨앗 · 🧀 치즈 · 🍠 고구마)
    const label = ing.emoji + ' ' + ing.name;
    const df = DRAG_TASTE[ing.id] || DRAG_TASTE.honey;
    ctx.save();
    ctx.font = '800 11px Jua, "Noto Sans KR", sans-serif';
    const lw = Math.round(clamp(ctx.measureText(label).width + 16, 46, Wp - 4)), lh = 17;
    const lx = Math.round(clamp(gx - lw / 2, 2, Math.max(2, Wp - lw - 2)));
    const ly = Math.round(clamp(gy + 4, 2, Math.max(2, Hp - lh - 2)));
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 6;
    ctx.fillStyle = df.bg; rr(ctx, lx, ly, lw, lh, lh / 2); ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = df.border; ctx.lineWidth = 1.6; rr(ctx, lx, ly, lw, lh, lh / 2); ctx.stroke();
    ctx.fillStyle = df.fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, lx + lw / 2, ly + lh / 2 + 1);
    ctx.restore();
    const labelRect = { x: lx, y: ly, w: lw, h: lh };
    G.badgeRects.push({ kind: 'dragGhostLabel', id: 'dragGhostLabel', text: label, x: lx, y: ly, w: lw, h: lh });
    G.drawnBadges.push({ id: 'dragGhostLabel', text: label });
    G.dragGhost = { ing: ing.id, emoji, raw, tasteEmoji: ing.emoji, tasteName: ing.name, label, x: Math.round(gx), y: Math.round(gy - 16), labelRect, targetPlate: !!d.targetPlate, nx: d.nx, ny: d.ny, ring, src: d.src || null, fromTub: !!d.fromTub, fromBoard: !!d.fromBoard };
  }
  // ---- v31: 🧂 시나몬 병 드래그 고스트 (병 아이콘 + '시나몬 놓기!' + 철판 호떡 드롭 링) ----
  if (G.cinnaDrag) {
    const d = G.cinnaDrag;
    const gx = clamp(d.x, 16, Wp - 16), gy = clamp(d.y, 16, Hp - 16);
    let ring = null;
    if (d.targetItem !== null && d.targetItem !== undefined && d.targetItem >= 0) {
      const it = (S.items || []).find((x) => x.id === d.targetItem);
      if (it) {
        const hp = itemPx(it); const rr0 = Math.max(16, G.itemR * 1.25);
        ring = { x: +hp.x.toFixed(1), y: +hp.y.toFixed(1), rx: +(rr0 * 1.25).toFixed(1), ry: +(rr0 * 0.9).toFixed(1) };
        ctx.save(); ctx.strokeStyle = 'rgba(255, 196, 110, 0.98)'; ctx.lineWidth = 3; ctx.setLineDash([7, 5]); ctx.lineDashOffset = -(now / 40) % 12;
        ctx.shadowColor = 'rgba(255, 170, 80, 0.95)'; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.ellipse(hp.x, hp.y, ring.rx, ring.ry, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(255, 196, 110, 0.18)'; ctx.fill(); ctx.restore();
      }
    }
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 8;
    ctx.fillStyle = 'rgba(58, 32, 8, 0.94)';
    ctx.beginPath(); ctx.arc(gx, gy - 16, 16, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = '#ffc46a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = '800 16px Jua, "Noto Sans KR", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe9c4'; ctx.fillText('🧂', gx, gy - 15);
    ctx.restore();
    const label = '🧂 시나몬 놓기!';
    ctx.save();
    ctx.font = '800 11px Jua, "Noto Sans KR", sans-serif';
    const lw = Math.round(clamp(ctx.measureText(label).width + 16, 46, Wp - 4)), lh = 17;
    const lx = Math.round(clamp(gx - lw / 2, 2, Math.max(2, Wp - lw - 2)));
    const ly = Math.round(clamp(gy + 4, 2, Math.max(2, Hp - lh - 2)));
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 6;
    ctx.fillStyle = 'rgba(58, 32, 8, 0.94)'; rr(ctx, lx, ly, lw, lh, lh / 2); ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255, 196, 110, 0.98)'; ctx.lineWidth = 1.6; rr(ctx, lx, ly, lw, lh, lh / 2); ctx.stroke();
    ctx.fillStyle = '#ffe9c4'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, lx + lw / 2, ly + lh / 2 + 1);
    ctx.restore();
    G.badgeRects.push({ kind: 'cinnaDragLabel', id: 'cinnaDragLabel', text: label, x: lx, y: ly, w: lw, h: lh });
    G.drawnBadges.push({ id: 'cinnaDragLabel', text: label });
    G.cinnaGhost = { x: Math.round(gx), y: Math.round(gy - 16), label, labelRect: { x: lx, y: ly, w: lw, h: lh }, targetItem: d.targetItem === undefined ? null : d.targetItem, targetTray: !!d.targetTray, ring };
  }
  // ---- v32: 🍯 꿀+ 버튼 드래그 고스트 (꿀 단지 아이콘 + '꿀+ 놓기!' + 철판 호떡 드롭 링) ----
  if (G.honeyDrag) {
    const d = G.honeyDrag;
    const gx = clamp(d.x, 16, Wp - 16), gy = clamp(d.y, 16, Hp - 16);
    let ring = null;
    if (d.targetItem !== null && d.targetItem !== undefined && d.targetItem >= 0) {
      const it = (S.items || []).find((x) => x.id === d.targetItem);
      if (it) {
        const hp = itemPx(it); const rr0 = Math.max(16, G.itemR * 1.25);
        ring = { x: +hp.x.toFixed(1), y: +hp.y.toFixed(1), rx: +(rr0 * 1.25).toFixed(1), ry: +(rr0 * 0.9).toFixed(1) };
        ctx.save(); ctx.strokeStyle = 'rgba(255, 224, 102, 0.98)'; ctx.lineWidth = 3; ctx.setLineDash([7, 5]); ctx.lineDashOffset = -(now / 40) % 12;
        ctx.shadowColor = 'rgba(255, 190, 70, 0.95)'; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.ellipse(hp.x, hp.y, ring.rx, ring.ry, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(255, 224, 102, 0.18)'; ctx.fill(); ctx.restore();
      }
    }
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 8;
    ctx.fillStyle = 'rgba(64, 38, 6, 0.94)';
    ctx.beginPath(); ctx.arc(gx, gy - 16, 16, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = '800 16px Jua, "Noto Sans KR", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe9c4'; ctx.fillText('🍯', gx, gy - 15);
    ctx.restore();
    const label = '🍯 꿀+ 놓기!';
    ctx.save();
    ctx.font = '800 11px Jua, "Noto Sans KR", sans-serif';
    const lw = Math.round(clamp(ctx.measureText(label).width + 16, 46, Wp - 4)), lh = 17;
    const lx = Math.round(clamp(gx - lw / 2, 2, Math.max(2, Wp - lw - 2)));
    const ly = Math.round(clamp(gy + 4, 2, Math.max(2, Hp - lh - 2)));
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 6;
    ctx.fillStyle = 'rgba(64, 38, 6, 0.94)'; rr(ctx, lx, ly, lw, lh, lh / 2); ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255, 224, 102, 0.98)'; ctx.lineWidth = 1.6; rr(ctx, lx, ly, lw, lh, lh / 2); ctx.stroke();
    ctx.fillStyle = '#fff2c4'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, lx + lw / 2, ly + lh / 2 + 1);
    ctx.restore();
    G.badgeRects.push({ kind: 'honeyDragLabel', id: 'honeyDragLabel', text: label, x: lx, y: ly, w: lw, h: lh });
    G.drawnBadges.push({ id: 'honeyDragLabel', text: label });
    G.honeyGhost = { x: Math.round(gx), y: Math.round(gy - 16), label, labelRect: { x: lx, y: ly, w: lw, h: lh }, targetItem: d.targetItem === undefined ? null : d.targetItem, targetTray: !!d.targetTray, ring };
  }
  // ---- v32: 🍯 꿀+ 즉시 토핑 모션 — 목표 호떡 위로 꿀 방울이 줄줄 내려앉고 반짝이는 웅덩이가 번진다 ----
  drawHoneyFx(ctx, now);
}

function drawHoneyFx(ctx, now) {
  const h = S.honey || {};
  const active = !!(h.active && S.phase === 'play');
  if (!active) { G.honeyFx = { active: false, phase: 'idle' }; return; }
  const age = Math.max(0, now - (h.startedAt || now));
  const dur = 700;
  let tx = null, ty = null;
  if (h.targetKind === 'cup') {
    const t = cinnaTrayTarget(h.targetSlot);
    const p = project(t.x, t.y, t.z); tx = p.x; ty = p.y;
  } else if (h.targetKind === 'item') {
    const it = (S.items || []).find((x) => x.id === h.itemId);
    if (it) { const p = itemPx(it); tx = p.x; ty = p.y; }
  }
  if (tx == null) { G.honeyFx = { active: true, phase: 'idle', age: Math.round(age) }; return; }
  const k = clamp(age / dur, 0, 1);
  const phase = age < 120 ? 'fly' : (k < 0.82 ? 'pour' : 'settle');
  const Wp = G.W, Hp = G.H;
  ctx.save();
  const topY = Math.max(0, ty - 72);
  const n = 11;
  for (let i = 0; i < n; i++) {
    const delay = (i / n) * 0.45;
    const u = clamp((k - delay) / 0.42, 0, 1);
    if (u <= 0 || u >= 1) continue;
    const dropX = clamp(tx + Math.sin(i * 2.37 + age / 90) * (11 * (1 - u)) + (i - n / 2) * 2.4 * (1 - u), 2, Wp - 2);
    const dropY = topY + (ty - topY) * (u * u * (3 - 2 * u));
    const rad = 2.6 + (i % 3) * 0.9;
    ctx.globalAlpha = 0.92 * (1 - u * 0.35);
    ctx.fillStyle = '#ffb400';
    ctx.beginPath(); ctx.ellipse(dropX, dropY, rad * 0.72, rad * 1.25, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,245,200,0.9)';
    ctx.beginPath(); ctx.arc(dropX - rad * 0.22, dropY - rad * 0.35, rad * 0.28, 0, Math.PI * 2); ctx.fill();
  }
  const pk = clamp((k - 0.25) / 0.6, 0, 1);
  if (pk > 0) {
    ctx.globalAlpha = 0.5 * (1 - 0.35 * pk);
    ctx.fillStyle = '#ffc21f';
    ctx.beginPath(); ctx.ellipse(tx, ty + 2, 22 * pk, 9 * pk, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = '#fff0b0'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(tx, ty + 2, 22 * pk, 9 * pk, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
  G.honeyFx = { active: true, phase, targetKind: h.targetKind, targetSlot: h.targetSlot == null ? -1 : h.targetSlot, itemId: h.itemId || 0, age: Math.round(age), k: +k.toFixed(3), x: +tx.toFixed(1), y: +ty.toFixed(1), drops: Math.round(k * n) };
}

export function honeyFxScreen() {
  const fx = G.honeyFx; if (!fx || !fx.active) return null;
  return { x: fx.x, y: fx.y, phase: fx.phase, client: canvasToClient(fx.x, fx.y), targetKind: fx.targetKind, targetSlot: fx.targetSlot, itemId: fx.itemId, active: true };
}

// =============================================================
// v25: 집게·종이컵 포장 마무리 3D 모션 — 서빙할 때만 잠깐 보인다
//  · 집게로 반 접은 호떡을 집어 종이컵(종이 봉투)에 쏙 꼽고 손님에게 건넨다 (PACK_FX_MS)
// =============================================================
export function startPackFx(ci, cup, amount, info) {
  const now = performance.now();
  const idx = Math.max(0, Math.min(2, Math.round(Number(ci) || 0)));
  const ing = (info && info.ing) || (cup && cup.ing) || 'honey';
  packFxAnim = { t0: now, dur: PACK_FX_MS, ci: idx, ing, perfect: !!(info && info.perfect), extra: !!(info && info.extra), amount: amount || 0 };
  G.packCount = (G.packCount || 0) + 1;
  G.packFx = { active: true, phase: 'tongs', k: 0, ci: idx, ing, cupVisible: false, tongsVisible: false, folded: false, foldK: 0,
    count: G.packCount, x: 0, y: 0, z: 0, sx: 0, sy: 0, startAt: Math.round(now), dur: PACK_FX_MS, perfect: packFxAnim.perfect, extra: packFxAnim.extra };
  return G.packFx;
}
function updatePackFx(now, dt) {
  const P = W && W.pack;
  if (!P) return;
  if (!packFxAnim) {
    if (P.group.visible) P.group.visible = false;
    if (G.packFx && G.packFx.active) G.packFx = Object.assign({}, G.packFx, { active: false, phase: 'idle', k: 1, cupVisible: false, tongsVisible: false });
    return;
  }
  const k = clamp((now - packFxAnim.t0) / packFxAnim.dur, 0, 1);
  const from = { x: LAYOUT.tray.x, y: LAYOUT.tray.topY + 0.055, z: LAYOUT.tray.z };
  const ci = packFxAnim.ci;
  const to = { x: LAYOUT.custX[ci], y: LAYOUT.groundY + 1.24, z: LAYOUT.custZ };
  let phase, cupPos, cupTilt = 0, tongsPos = null, tongsVis = false, hotsVis = false, foldK = 0, cupVis = false;
  if (k < 0.22) {
    phase = 'tongs';
    const e = _easeOut(k / 0.22);
    cupVis = true; tongsVis = true; hotsVis = true;
    cupPos = { x: from.x, y: from.y - 0.035 + 0.03 * e, z: from.z };
    tongsPos = { x: from.x + 0.10 * (1 - e), y: from.y + 0.16 + 0.05 * (1 - e), z: from.z + 0.02 };
  } else if (k < 0.50) {
    phase = 'fold';
    const u = clamp((k - 0.22) / 0.28, 0, 1), e = _easeInOut(u);
    cupVis = true; tongsVis = true; hotsVis = u <= 0.55;
    cupPos = { x: from.x, y: from.y - 0.005 + 0.012 * Math.sin(Math.PI * u), z: from.z };
    tongsPos = { x: from.x + 0.03 * e, y: from.y + 0.12 - 0.09 * e, z: from.z + (0.10 - 0.07 * e) };
    foldK = e;
  } else if (k < 0.72) {
    phase = 'insert';
    const u = clamp((k - 0.50) / 0.22, 0, 1);
    cupVis = true; tongsVis = u < 0.5; hotsVis = false; foldK = 1;
    cupPos = { x: from.x, y: from.y + 0.012 + 0.016 * Math.sin(Math.PI * u), z: from.z };
    tongsPos = { x: from.x + 0.03 + 0.10 * u, y: from.y + 0.03 + 0.10 * u, z: from.z + 0.03 };
  } else {
    phase = 'hand';
    const u = clamp((k - 0.72) / 0.28, 0, 1), e = _easeInOut(u);
    cupVis = u < 0.96; hotsVis = false; tongsVis = false; foldK = 1;
    cupPos = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e + Math.sin(Math.PI * u) * 0.14, z: from.z + (to.z - from.z) * e };
    cupTilt = Math.sin(Math.PI * u) * 0.5;
  }
  P.group.visible = true;
  P.cup.visible = cupVis; P.cup.position.set(cupPos.x, cupPos.y, cupPos.z); P.cup.rotation.x = cupTilt; P.cup.rotation.z = 0.05;
  P.tongs.visible = tongsVis;
  if (tongsVis && tongsPos) {
    P.tongs.position.set(tongsPos.x, tongsPos.y, tongsPos.z);
    P.tongs.rotation.y = Math.PI + 0.35;
    const pinch = phase === 'tongs' ? 0.10 : (phase === 'fold' ? 0.10 * (1 - foldK * 0.5) : 0.26);
    if (P.bladeA) P.bladeA.rotation.y = -pinch;
    if (P.bladeB) P.bladeB.rotation.y = pinch;
  }
  P.hotteok.visible = hotsVis;
  if (hotsVis && tongsPos) {
    const hp = phase === 'tongs' ? { x: tongsPos.x - 0.01, y: tongsPos.y + 0.012, z: tongsPos.z + 0.03 }
      : { x: tongsPos.x - 0.02, y: tongsPos.y - 0.02 - 0.04 * foldK, z: tongsPos.z };
    P.hotteok.position.set(hp.x, hp.y, hp.z);
    P.hotteok.rotation.set(-0.25 + 0.25 * foldK, 0.4, 0.15);
    P.hotteok.scale.set(1, 1 + 0.35 * foldK, 1 - 0.55 * foldK);
    if (P.hotteokTop) P.hotteokTop.visible = foldK > 0.25;
    if (ING[packFxAnim.ing]) P.hotteokMat.color.set(ING[packFxAnim.ing].dough); else P.hotteokMat.color.setHex(0xd99a3e);
  }
  const scr = project(cupPos.x, cupPos.y + 0.05, cupPos.z);
  G.packFx = { active: k < 1, phase, k: +k.toFixed(3), ci, ing: packFxAnim.ing, cupVisible: cupVis, tongsVisible: tongsVis, folded: foldK > 0.5, foldK: +foldK.toFixed(3),
    count: G.packCount, x: +cupPos.x.toFixed(3), y: +cupPos.y.toFixed(3), z: +cupPos.z.toFixed(3), sx: +scr.x.toFixed(1), sy: +scr.y.toFixed(1), dur: packFxAnim.dur,
    perfect: packFxAnim.perfect, extra: packFxAnim.extra, startAt: Math.round(packFxAnim.t0) };
  if (k >= 1) { packFxAnim = null; P.group.visible = false; }
}

// =============================================================
// v31: 🧂 시나몬 상시 병 도구 — 조리대 시나몬 병이 목표 호떡 위로 날아가 기울며 가루를 뿌리고 제자리로 돌아온다
//   · 0~160ms 날아가기 → 160~560ms 기울여 뿌리기(가루 낙하) → 560~820ms 복귀
//   · 토핑(cup.cinna / it.cinna)은 누른/놓은 즉시 적용되고, 여기서는 병·가루 모션만 움직인다
// =============================================================
function cinnaTrayTarget(slot) {
  const T = LAYOUT.tray; const s2 = Math.max(0, Math.min(11, slot | 0));
  const col = s2 % 6, row = Math.floor(s2 / 6);
  return { x: T.x + (-0.35 + col * 0.14), y: T.topY + 0.055, z: T.z + (row === 0 ? -0.070 : 0.062) };
}
const _cinnaV = new THREE.Vector3();
function cinnaLocalToScreen(obj, lx, ly, lz) {
  obj.updateMatrixWorld(true);
  _cinnaV.set(lx, ly, lz).applyMatrix4(obj.matrixWorld);
  return project(_cinnaV.x, _cinnaV.y, _cinnaV.z);
}
function cinnaLocalWorld(obj, lx, ly, lz) {
  obj.updateMatrixWorld(true);
  _cinnaV.set(lx, ly, lz).applyMatrix4(obj.matrixWorld);
  return { x: _cinnaV.x, y: _cinnaV.y, z: _cinnaV.z };
}
const CINNA_FLY_MS = 160, CINNA_SHAKE_MS = 400;
function boxWorldP(x0, x1, y0, y1, z0, z1) {
  let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
    const p = project(x, y, z);
    if (p.z > 1) continue;
    if (p.x < ax) ax = p.x; if (p.x > bx) bx = p.x; if (p.y < ay) ay = p.y; if (p.y > by) by = p.y;
  }
  return { x0: +ax.toFixed(1), y0: +ay.toFixed(1), x1: +bx.toFixed(1), y1: +by.toFixed(1), w: +(bx - ax).toFixed(1), h: +(by - ay).toFixed(1) };
}
function projObjBox(obj, x0, x1, y0, y1, z0, z1) {
  if (!obj) return null;
  obj.updateMatrixWorld(true);
  const e = obj.matrixWorld.elements;
  let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
  for (const lx of [x0, x1]) for (const ly of [y0, y1]) for (const lz of [z0, z1]) {
    const wx2 = e[0] * lx + e[4] * ly + e[8] * lz + e[12];
    const wy2 = e[1] * lx + e[5] * ly + e[9] * lz + e[13];
    const wz2 = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
    const p = project(wx2, wy2, wz2);
    if (p.x < ax) ax = p.x; if (p.x > bx) bx = p.x; if (p.y < ay) ay = p.y; if (p.y > by) by = p.y;
  }
  return { x0: +ax.toFixed(1), y0: +ay.toFixed(1), x1: +bx.toFixed(1), y1: +by.toFixed(1), w: +(bx - ax).toFixed(1), h: +(by - ay).toFixed(1) };
}
function updateCinna(now, dt) {
  const C = W && W.cinnaTool;
  if (!C) { G.cinna3d = null; return; }
  const cIn = S.cinna || {};
  const active = !!(cIn.active && S.phase === 'play');
  const age = active ? Math.max(0, now - (cIn.startedAt || now)) : 1e9;
  const g = C.group, body = C.body;
  const home = C.home;
  // 목표 지점 (쟁반 컵 슬롯 또는 철판 호떡)
  let tgt = null;
  if (active) {
    if (cIn.targetKind === 'cup') tgt = cinnaTrayTarget(cIn.targetSlot);
    else if (cIn.targetKind === 'item') { const it = (S.items || []).find((x) => x.id === cIn.itemId); if (it) tgt = { x: wx(it.x), y: LAYOUT.plateY + 0.05, z: wz(it.y) }; }
  }
  const FLY = CINNA_FLY_MS, SHAKE = CINNA_SHAKE_MS, RET = Math.max(120, CINNA_SHOWER_MS - FLY - SHAKE);
  let phase = 'idle', tilt = 0, px = home.x, py = home.y, pz = home.z, shakeK = 0;
  if (active && tgt) {
    const TILT = 1.04;
    const hovX = tgt.x + Math.sin(TILT) * 0.20, hovY = tgt.y + 0.135 - Math.cos(TILT) * 0.20, hovZ = tgt.z + 0.02;
    const eio = (t) => t * t * (3 - 2 * t);
    if (age < FLY) {
      phase = 'fly'; const k = eio(clamp(age / FLY, 0, 1));
      px = home.x + (hovX - home.x) * k; py = home.y + (hovY - home.y) * k + Math.sin(Math.PI * k) * 0.06; pz = home.z + (hovZ - home.z) * k; tilt = TILT * k;
    } else if (age < FLY + SHAKE) {
      phase = 'shake'; const u = (age - FLY) / SHAKE; shakeK = 1 - u;
      px = hovX; py = hovY + Math.abs(Math.sin(u * 4.5 * Math.PI)) * 0.018 * shakeK; pz = hovZ;
      tilt = TILT + Math.sin(u * 4.5 * Math.PI * 2) * 0.20 * shakeK;
    } else if (age < FLY + SHAKE + RET) {
      phase = 'return'; const k = eio(clamp((age - FLY - SHAKE) / RET, 0, 1));
      px = hovX + (home.x - hovX) * k; py = hovY + (home.y - hovY) * k + Math.sin(Math.PI * k) * 0.05; pz = hovZ + (home.z - hovZ) * k; tilt = TILT * (1 - k);
    } else { phase = 'done'; }
  }
  if (!active) { tilt = 0.02 * Math.sin(now / 900); py = home.y + 0.003 * Math.sin(now / 700); }
  g.position.set(px, py, pz);
  body.rotation.z = tilt;
  // 후광 — 홈에 있을 때 은은하게, 뿌리는 동안 밝게
  if (C.halo) { C.halo.visible = true; C.halo.material.opacity = phase === 'shake' ? 0.42 + 0.14 * Math.sin(now / 90) : (active ? 0.34 : 0.21 + 0.07 * Math.sin(now / 520)); }
  // 3D 시나몬 가루 — 뿌리는 동안 병 입구(뚜껑 구멍)에서 목표 호떡 위로 떨어진다
  if (phase === 'shake' && dt > 0 && tgt) {
    const mouth = cinnaLocalWorld(body, 0, 0.212, 0);
    for (let k = 0; k < 3; k++) {
      if (C.powderData.length >= C.powderN) break;
      C.powderData.push({ x: mouth.x + (Math.random() - 0.5) * 0.02, y: mouth.y - 0.008, z: mouth.z + (Math.random() - 0.5) * 0.02,
        vx: (tgt.x - mouth.x) * (0.9 + Math.random() * 0.4) + (Math.random() - 0.5) * 0.05, vy: -0.06 - Math.random() * 0.10, vz: (tgt.z - mouth.z) * (0.9 + Math.random() * 0.4) + (Math.random() - 0.5) * 0.05,
        life: 0, max: 320 + Math.random() * 220 });
    }
  }
  const dts = dt / 1000;
  for (let i = C.powderData.length - 1; i >= 0; i--) {
    const p = C.powderData[i];
    p.life += dt; p.vy -= 0.5 * dts; p.x += p.vx * dts; p.y += p.vy * dts; p.z += p.vz * dts;
    if (p.life >= p.max || (tgt && p.y < tgt.y - 0.02)) { C.powderData.splice(i, 1); continue; }
  }
  for (let i = 0; i < C.powderN; i++) {
    const p = C.powderData[i];
    if (p) { C.powderPos[i * 3] = p.x; C.powderPos[i * 3 + 1] = p.y; C.powderPos[i * 3 + 2] = p.z; }
    else C.powderPos[i * 3 + 1] = -9;
  }
  C.powder.geometry.attributes.position.needsUpdate = true;
  C.powder.visible = C.powderData.length > 0;
  // 화면 사각형 — 현재 병(bottleRect) · 홈 자리(homeRect) · 병 입구(spout) · 목표(cupTop)
  const curRect = projObjBox(g, -0.050, 0.050, 0, 0.222, -0.050, 0.050);
  g.position.set(home.x, home.y, home.z); body.rotation.z = 0;
  const homeRect = projObjBox(g, -0.050, 0.050, 0, 0.222, -0.050, 0.050);
  g.position.set(px, py, pz); body.rotation.z = tilt;
  const spout = cinnaLocalToScreen(body, 0, 0.214, 0);
  const cupTopP = tgt ? project(tgt.x, tgt.y, tgt.z) : cinnaLocalToScreen(body, 0, 0.0, 0);
  G.cinna3d = { active, phase, visible: !!g.visible, via: cIn.via || '', targetKind: cIn.targetKind || '', targetSlot: cIn.targetSlot == null ? -1 : cIn.targetSlot, itemId: cIn.itemId || 0, cupFid: cIn.cupFid || 0,
    ing: cIn.ing || '', age: active ? Math.round(age) : -1, startedAt: cIn.startedAt || 0, doneAt: cIn.doneAt || 0, tilt: +tilt.toFixed(3), shakeK: +shakeK.toFixed(3),
    pos: { x: +px.toFixed(3), y: +py.toFixed(3), z: +pz.toFixed(3) }, home: { x: home.x, y: home.y, z: home.z },
    away: +Math.hypot(px - home.x, py - home.y, pz - home.z).toFixed(3),
    bottleRect: curRect, homeRect, spout: { x: +spout.x.toFixed(1), y: +spout.y.toFixed(1) }, cupTop: { x: +cupTopP.x.toFixed(1), y: +cupTopP.y.toFixed(1) },
    target: tgt ? { x: +tgt.x.toFixed(3), y: +tgt.y.toFixed(3), z: +tgt.z.toFixed(3) } : null,
    powder: C.powderData.length, haloOn: !!(C.halo && C.halo.visible), groupVisible: !!g.visible };
}

// =============================================================
// 메인 프레임: 3D 렌더 + 2D 오버레이
// =============================================================
export function draw(now, dt) {
  if (G.octx) G.octx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0), G.octx.clearRect(0, 0, G.W, G.H);
  if (!G.three.ready) return;
  try {
    W = G.three.world;
    if (S.phase === 'count' || S.screen !== 'game') { /* lobby에서는 그리지 않음 */ }
    updateEnv(now, dt);
    updateItems(now, dt);
    updatePackFx(now, dt);
    updateCinna(now, dt);
    updateSpatula(now);
    updateWalkers(now, dt);
    updateCustomers(now, dt);
    updateFireAndExt(now, dt);
    updateStaff3d(now, dt);
    updateCamera(now, dt);
    G.rect = G.cv.getBoundingClientRect();
    G.three.renderer.render(G.three.scene, G.three.camera);
    const info = G.three.renderer.info;
    G.three.calls = info.render.calls; G.three.triangles = info.render.triangles;
    G.three.geometries = info.memory.geometries; G.three.textures = info.memory.textures;
    drawOverlay(now, dt);
  } catch (err) {
    if (!G.three.errLogged) { G.three.errLogged = true; console.error('[render3d frame]', err); }
  }
}

// 테스트/디버그: 3D 반죽 메쉬의 현재 변환 (뒤집기 회전·점프 높이·압착 스케일)
export function item3D(id) {
  const o = itemObjs.get(id);
  if (!o) return null;
  return {
    rotX: +o.group.rotation.x.toFixed(3), rotZ: +o.group.rotation.z.toFixed(3),
    y: +o.group.position.y.toFixed(4), x: +o.group.position.x.toFixed(3), z: +o.group.position.z.toFixed(3),
    rx: +o.mesh.scale.x.toFixed(4), ry: +o.mesh.scale.y.toFixed(4), rz: +o.mesh.scale.z.toFixed(4),
    color: '#' + o.mat.color.getHexString(), flip: !!o.flip, stage: o.stage,
    rim: o.rim.visible ? '#' + o.rimMat.color.getHexString() : null, crust: o.crust.visible ? +o.crustMat.opacity.toFixed(2) : 0, bubbles: o.bubbles.visible ? o.bubbleN : 0,
    // v25: ✨ 속 듬뿍 · 압착 퍼짐(반지름/두께) · 기름 광택 · 지글 거품
    extra: !!(o.obj && o.obj.extra), shaped: !!(o.obj && o.obj.shaped), foot: +o.foot.toFixed(3), thick: +o.thick.toFixed(3),
    gloss: +(o.glossK || 0).toFixed(3), glossVisible: !!(o.gloss && o.gloss.visible), glossOpacity: o.glossMat ? +o.glossMat.opacity.toFixed(3) : 0,
    oilRich: !!o.oilRich, roughness: +o.mat.roughness.toFixed(2), sizzleN: o.sizzleN || 0,
    // v17: 질감 텍스처 + 맛별 3D 토핑 상태
    tex: { map: !!o.mat.map, bumpMap: !!o.mat.bumpMap, roughnessMap: !!o.mat.roughnessMap, bumpScale: o.mat.bumpScale },
    tops: o.topSets ? Object.keys(o.topSets).filter((k) => o.topSets[k].visible) : [],
    topsVisible: !!(o.tops && o.tops.visible), topMeshes: o.tops ? o.tops.children.reduce((n, g) => n + (g.visible ? g.children.length : 0), 0) : 0,
    topsScale: o.tops ? [+o.tops.scale.x.toFixed(4), +o.tops.scale.y.toFixed(4), +o.tops.scale.z.toFixed(4)] : null,
    topsKinds: o.topSets ? Object.keys(o.topSets).reduce((m, k) => { m[k] = o.topSets[k].children.length; return m; }, {}) : null,
    // v29: 배어 나오는 속(seep) · 골드 코팅 · 맛별 토핑 메쉬 수
    seep: !!(o.seep && o.seep.visible), seepColor: o.seepMat ? '#' + o.seepMat.color.getHexString() : '',
    goldCoat: !!(o.obj && o.obj.goldCoat), ing: o.obj ? o.obj.ing : '',
  };
}
export function doughTexInfo() { return doughTexStatus(); }

// v17: v17 카메라 확대 검증용 — 철판·쟁반·도마·소화기·손님 얼굴·경쟁 트럭이 스테이지 안에 어떻게 투영되는지 한 번에 재는 훅
//   · stage 안(0..W, 0..H) 비율과 컷 여부(잘림)를 테스트·프로브가 그대로 쓴다.
export function viewMetrics() {
  if (!G.three.ready) return null;
  const T = LAYOUT.tray, B = LAYOUT.bench;
  const box = (x0, x1, y0, y1, z0, z1) => {
    let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity, bz = -Infinity;
    for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
      const p = project(x, y, z);
      if (p.x < ax) ax = p.x; if (p.x > bx) bx = p.x;
      if (p.y < ay) ay = p.y; if (p.y > by) by = p.y;
      if (p.z > bz) bz = p.z;
    }
    return { x0: +ax.toFixed(1), y0: +ay.toFixed(1), x1: +bx.toFixed(1), y1: +by.toFixed(1), w: +(bx - ax).toFixed(1), h: +(by - ay).toFixed(1), z: +bz.toFixed(3) };
  };
  const pt = (x, y, z) => { const p = project(x, y, z); return { x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(3) }; };
  const trayBox = box(T.x - T.w / 2, T.x + T.w / 2, T.y, T.topY + 0.06, T.z - T.d / 2, T.z + T.d / 2);
  const boardBox = box(B.board.x - B.board.w / 2, B.board.x + B.board.w / 2, B.board.y, B.board.y + 0.14, B.board.z - B.board.d / 2, B.board.z + B.board.d / 2);
  const oilBox = box(B.oil.x - 0.06, B.oil.x + 0.06, B.oil.y, B.oil.y + 0.27, B.oil.z - 0.06, B.oil.z + 0.06);
  const trashBox = box(B.trash.x - 0.1, B.trash.x + 0.1, B.trash.y, B.trash.y + 0.23, B.trash.z - 0.1, B.trash.z + 0.1);
  const extBox = box(B.ext.x - 0.09, B.ext.x + 0.09, B.ext.y - 0.2, B.ext.y + 0.27, B.ext.z - 0.06, B.ext.z + 0.12);
  const custs = [0, 1, 2].map((i) => ({
    x: +LAYOUT.custX[i].toFixed(2),
    head: pt(LAYOUT.custX[i], LAYOUT.groundY + 1.78, LAYOUT.custZ),
    face: pt(LAYOUT.custX[i], LAYOUT.groundY + 1.50, LAYOUT.custZ),
    feet: pt(LAYOUT.custX[i], LAYOUT.groundY, LAYOUT.custZ),
  }));
  const rival = { head: pt(LAYOUT.rival.x, LAYOUT.rival.y + 1.75, LAYOUT.rival.z), base: pt(LAYOUT.rival.x, LAYOUT.rival.y + 0.6, LAYOUT.rival.z) };
  const staff = pt(LAYOUT.staff.x, 1.95, LAYOUT.staff.z);
  const slabBox = box(LAYOUT.slab.x0, LAYOUT.slab.x1, LAYOUT.slab.y0, LAYOUT.slab.y1, LAYOUT.slab.z0, LAYOUT.slab.z1);
  return {
    W: G.W, H: G.H, view: G.view, fov: +G.three.camera.fov.toFixed(2), camPos: G.three.camera.position.toArray().map((v) => +v.toFixed(3)),
    camLook: LAYOUT.camLook.map((v) => +v.toFixed(3)), content: G.content, plate: G.plate, slab: slabBox, itemR: +G.itemR.toFixed(2), zoneR: +G.zoneR.toFixed(2),
    contentWShare: +(G.content.w / G.W).toFixed(3), contentHShare: +(G.content.h / G.H).toFixed(3),
    plateWShare: +(G.plate.w / G.W).toFixed(3), slabWShare: +(slabBox.w / G.W).toFixed(3), slabHShare: +(slabBox.h / G.H).toFixed(3),
    tray: trayBox, board: boardBox, oil: oilBox, trash: trashBox, ext: extBox, custs, rival, staff,
  };
}

function lightsLitOf(D) {
  if (!D || !D.lights) return 0;
  let n = 0; for (const l of D.lights) if (l.mesh.visible) n++;
  return n;
}
// =============================================================
// v19: 트럭 실내·도구·조명 검증용 훅 — 새 소품들의 화면 사각형과 시야/터치 영역 겹침 여부를 한 번에 계산
//   · critical: 철판 content · 쟁반 · 도마 · 기름병 · 쓰레기통 · 소화기 · 알바생 · 손님 머리/얼굴
//   · props: 후드 립/본체 · 트랙 스팟 · 왼쪽 메뉴판 · OPEN 네온 · 오른쪽 선반 · 작업대 좌우 소품
// =============================================================
export function interiorMetrics() {
  if (!G.three.ready) return null;
  const Wd = G.three.world, I = INTERIOR;
  const box = (x0, x1, y0, y1, z0, z1) => {
    let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
    for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
      const p = project(x, y, z);
      if (p.z > 1) return { off: true, x0: 0, y0: 0, x1: 0, y1: 0, w: 0, h: 0 };
      if (p.x < ax) ax = p.x; if (p.x > bx) bx = p.x; if (p.y < ay) ay = p.y; if (p.y > by) by = p.y;
    }
    const r = { x0: +ax.toFixed(1), y0: +ay.toFixed(1), x1: +bx.toFixed(1), y1: +by.toFixed(1) };
    r.w = +(r.x1 - r.x0).toFixed(1); r.h = +(r.y1 - r.y0).toFixed(1);
    r.vis = r.x1 > 0.5 && r.y1 > 0.5 && r.x0 < G.W - 0.5 && r.y0 < G.H - 0.5;   // 스테이지와 한 픽셀이라도 겹치는가
    r.full = r.x0 >= -0.5 && r.y0 >= -0.5 && r.x1 <= G.W + 0.5 && r.y1 <= G.H + 0.5;
    return r;
  };
  const B = LAYOUT.bench, Tr = LAYOUT.tray, St = LAYOUT.staff;
  const critical = {
    content: box(CW.x0, CW.x1, LAYOUT.plateY, LAYOUT.plateY + 0.02, CW.z0, CW.z1),
    tray: box(Tr.x - Tr.w / 2, Tr.x + Tr.w / 2, Tr.y, Tr.topY + 0.06, Tr.z - Tr.d / 2, Tr.z + Tr.d / 2),
    board: box(B.board.x - B.board.w / 2 - 0.035, B.board.x + B.board.w / 2 + 0.035, 0.92, 1.16, B.board.z - B.board.d / 2 - 0.035, B.board.z + B.board.d / 2 + 0.035),
    oil: box(B.oil.x - 0.07, B.oil.x + 0.07, 0.92, 1.20, B.oil.z - 0.07, B.oil.z + 0.07),
    trash: box(B.trash.x - 0.12, B.trash.x + 0.12, 0.92, 1.20, B.trash.z - 0.12, B.trash.z + 0.12),
    cinna: box(B.cinna.x - 0.050, B.cinna.x + 0.050, 0.92, 1.170, B.cinna.z - 0.050, B.cinna.z + 0.050),   // v31: 🧂 상시 시나몬 병 도구
    ext: box(B.ext.x - 0.09, B.ext.x + 0.09, B.ext.y - 0.2, B.ext.y + 0.27, B.ext.z - 0.06, B.ext.z + 0.12),
    staff: box(St.x - 0.20, St.x + 0.20, 1.10, 1.72, St.z - 0.14, St.z + 0.14),
    cust0: box(LAYOUT.custX[0] - 0.21, LAYOUT.custX[0] + 0.21, LAYOUT.groundY + 1.22, LAYOUT.groundY + 1.72, LAYOUT.custZ - 0.14, LAYOUT.custZ + 0.14),
    cust1: box(LAYOUT.custX[1] - 0.21, LAYOUT.custX[1] + 0.21, LAYOUT.groundY + 1.22, LAYOUT.groundY + 1.72, LAYOUT.custZ - 0.14, LAYOUT.custZ + 0.14),
    cust2: box(LAYOUT.custX[2] - 0.21, LAYOUT.custX[2] + 0.21, LAYOUT.groundY + 1.22, LAYOUT.groundY + 1.72, LAYOUT.custZ - 0.14, LAYOUT.custZ + 0.14),
  };
  // v20: 메뉴판·OPEN 네온은 실제 Scene 그래프의 위치·스케일·회전(applySignLayout 이 세로=창틀 안쪽 빌보드 ↔ 가로=옆벽으로 옮긴다)로 투영한다
  const mG = Wd.interior && Wd.interior.menuL ? Wd.interior.menuL : null;
  const nG = Wd.interior && Wd.interior.neonR ? Wd.interior.neonR : null;
  // 객체 로컬 좌표 박스를 world 행렬로 변환해 투영 — 세로 빌보드(회전)에서도 실제 화면 사각형을 정확히 잡는다
  const boxOf = (obj, x0, x1, y0, y1, z0, z1) => {
    let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
    const e = obj ? (obj.updateMatrixWorld(true), obj.matrixWorld.elements) : null;
    for (const lx of [x0, x1]) for (const ly of [y0, y1]) for (const lz of [z0, z1]) {
      const wx = e ? e[0] * lx + e[4] * ly + e[8] * lz + e[12] : lx;
      const wy = e ? e[1] * lx + e[5] * ly + e[9] * lz + e[13] : ly;
      const wz = e ? e[2] * lx + e[6] * ly + e[10] * lz + e[14] : lz;
      const p = project(wx, wy, wz);
      if (p.z > 1) return { off: true, x0: 0, y0: 0, x1: 0, y1: 0, w: 0, h: 0 };
      if (p.x < ax) ax = p.x; if (p.x > bx) bx = p.x; if (p.y < ay) ay = p.y; if (p.y > by) by = p.y;
    }
    const r = { x0: +ax.toFixed(1), y0: +ay.toFixed(1), x1: +bx.toFixed(1), y1: +by.toFixed(1) };
    r.w = +(r.x1 - r.x0).toFixed(1); r.h = +(r.y1 - r.y0).toFixed(1);
    r.vis = r.x1 > 0.5 && r.y1 > 0.5 && r.x0 < G.W - 0.5 && r.y0 < G.H - 0.5;
    r.full = r.x0 >= -0.5 && r.y0 >= -0.5 && r.x1 <= G.W + 0.5 && r.y1 <= G.H + 0.5;
    return r;
  };
  const mLamp = !(Wd.interior && Wd.interior.menuLight && Wd.interior.menuLight.visible === false);
  const mw = I.menuL.x1 - I.menuL.x0 + 0.05, mh = I.menuL.y1 - I.menuL.y0 + 0.05;   // 프레임 박스 로컬 크기(0.85×0.75)
  const nw = I.neonR.x1 - I.neonR.x0, nh = I.neonR.y1 - I.neonR.y0;
  const props = {
    hoodLip: box(I.hood.x0, I.hood.x1, I.hood.lipY0, I.hood.lipY1, I.hood.lipZ - 0.03, I.hood.lipZ + 0.06),
    hoodBody: box(I.hood.x0, I.hood.x1, I.hood.bodyY0, I.hood.bodyY1, I.hood.bodyZ0, I.hood.bodyZ1),
    // 트랙 스팟 4개 — 후드 립 앞면(body 높이 안)에만 있어 시야를 가리지 않는다
    trackSpots: box(I.rail.x0, I.rail.x1, I.hood.lipY0 + 0.01, I.hood.lipY1, I.hood.lipZ, I.hood.lipZ + 0.075),
    menuL: boxOf(mG, -mw / 2, mw / 2, -mh / 2, mh / 2 + (mLamp ? 0.035 : 0), -0.014, 0.014),
    neonR: boxOf(nG, -nw / 2, nw / 2, -nh / 2, nh / 2, -0.006, 0.006),
    shelfL: box(I.shelfL.x0, I.shelfL.x1, I.shelfL.y, I.shelfL.y + 0.20, I.shelfL.z0, I.shelfL.z1),
  };
  for (const p of I.propsR) props[p.key] = box(p.x0, p.x1, p.y0, p.y1, p.z0, p.z1);
  for (const p of I.propsL) props[p.key] = box(p.x0, p.x1, p.y0, p.y1, p.z0, p.z1);
  // v24: 평판·업그레이드 꾸미기 — '🏆 맛집 인증' 배너 (레벨 2+ 표시)
  const bnObj = Wd.decor && Wd.decor.banner;
  if (bnObj && bnObj.visible) props.decorBanner = boxOf(bnObj, -0.5, 0.5, -0.5 / 3.4, 0.5 / 3.4, -0.002, 0.002);
  else props.decorBanner = { off: true, x0: 0, y0: 0, x1: 0, y1: 0, w: 0, h: 0, vis: false, full: false };
  // v20: 우측 상단 2D '소화기' 버튼(#extBtn) — 스테이지 안에 떠 있는 UI 사각형도 가림 검사 대상에 넣는다
  let extBtn = null;
  try {
    const el = typeof document !== 'undefined' ? document.getElementById('extBtn') : null;
    const rc = G.cv ? G.cv.getBoundingClientRect() : null;
    if (el && rc && rc.width > 0 && rc.height > 0) {
      const r = el.getBoundingClientRect();
      const cs = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
      if (r.width > 0 && r.height > 0 && (!cs || (cs.display !== 'none' && cs.visibility !== 'hidden'))) {
        const kx = G.W / rc.width, ky = G.H / rc.height;
        const x0 = (r.left - rc.left) * kx, y0 = (r.top - rc.top) * ky, x1 = (r.right - rc.left) * kx, y1 = (r.bottom - rc.top) * ky;
        extBtn = { x0: +x0.toFixed(1), y0: +y0.toFixed(1), x1: +x1.toFixed(1), y1: +y1.toFixed(1), w: +(x1 - x0).toFixed(1), h: +(y1 - y0).toFixed(1), vis: true, full: true };
        critical.extBtn = extBtn;
      }
    }
  } catch (e) {}
  const hit = (a, b, tol) => !(a.x1 <= b.x0 + (tol || 0.5) || b.x1 <= a.x0 + (tol || 0.5) || a.y1 <= b.y0 + (tol || 0.5) || b.y1 <= a.y0 + (tol || 0.5));
  const overlaps = [];
  for (const k in props) {
    const pr = props[k]; if (pr.off || !pr.vis) continue;
    for (const ck in critical) {
      const cr = critical[ck]; if (cr.off || !cr.vis) continue;
      if (hit(pr, cr)) overlaps.push({ prop: k, area: ck });
    }
  }
  // 브러시드 스테인리스 재질/텍스처 상태
  let steelMeshes = 0;
  try {
    G.three.scene.traverse((o) => {
      if (!o.isMesh) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      if (ms.some((m) => m && m.userData && m.userData.steel)) steelMeshes++;
    });
  } catch (e) {}
  const li = (name, l, kind) => ({ name, kind, color: '#' + l.color.getHexString(), intensity: +l.intensity.toFixed(2), pos: l.position.toArray().map((v) => +v.toFixed(2)) });
  const lights = [
    li('warm1', Wd.warm1, 'warm'), li('griddleLight', Wd.griddleLight, 'warm'),
    li('moon', Wd.moon, 'cool'), li('hemi', Wd.hemi, 'cool'), li('amb', Wd.amb, 'cool'), li('lampL', Wd.lampLight1, 'cool'), li('lampR', Wd.lampLight2, 'cool'),
  ];
  // 따뜻한 자체 발광 소스(라이트 개수를 늘리지 않고 분위기를 내는 메시·스프라이트·환경맵 반사)
  const emissive = [
    { name: 'hoodLed', kind: 'warm', color: '#ffd58c' }, { name: 'trackLens', kind: 'warm', color: '#ffe2a8' }, { name: 'canGlow', kind: 'warm', color: '#ffc06a' },
    { name: 'neon', kind: 'warm', color: '#ffcf7a' }, { name: 'warmBulbs', kind: 'warm', color: '#ffd66e' }, { name: 'steelEnvWarm', kind: 'warm', color: '#8f5e2e' },
    { name: 'steelEnvCool', kind: 'cool', color: '#1b305e' },
  ];
  return {
    W: G.W, H: G.H, view: G.view,
    props, critical, overlaps,
    hoodLipBottomY: props.hoodLip.y1, hoodLipVisible: props.hoodLip.vis, hoodLipFull: props.hoodLip.full,
    menu: { rect: props.menuL, visible: props.menuL.vis, full: props.menuL.full, items: (Wd.interior && Wd.interior.menus && Wd.interior.menus.L) ? Wd.interior.menus.L.items : [] },
    neon: { rect: props.neonR, visible: props.neonR.vis, full: props.neonR.full },
    // v20: 메뉴판·OPEN 네온 배치 검증 — 세로(창틀 안쪽 행잉) / 가로·데스크톱(옆벽) 모드와 화면내 투영 사각형
    signs: {
      mode: (Wd.interior && Wd.interior.signMode) || 'wall',
      portrait: (() => {
        const mr = props.menuL, nr = props.neonR;
        return { menu: { rect: mr, visible: mr.vis, full: mr.full, w: mr.w, h: mr.h, texture: (Wd.interior && Wd.interior.menuMat && Wd.interior.menuMat.map === Wd.interior.menuTexP) ? 'portrait' : 'wide', items: (Wd.interior && Wd.interior.menus && Wd.interior.menus.L) ? Wd.interior.menus.L.items.map((x) => [x[0], x[1]]) : [] },
                 neon: { rect: nr, visible: nr.vis, full: nr.full, w: nr.w, h: nr.h, text: '호떡 OPEN' } };
      })(),
    },
    steel: Object.assign({ meshes: steelMeshes }, steelTexStatus()),
    lights, emissive,
    // v24: 꾸미기·피버 황금 조명 상태
    decor: Object.assign({}, G.decor || {}, { bannerRect: G.decorBanner, bannerVisible: !!(bnObj && bnObj.visible), lightsLit: lightsLitOf(Wd.decor), lightsTotal: Wd.decor ? Wd.decor.lights.length : 0, heartMarks: (G.hearts || []).length }),
    hearts: (G.hearts || []).slice(),
    feverFx: G.feverFx,
    spatula: Object.assign({}, G.spatula), oilPour: Object.assign({}, G.oilPour), particles: JSON.parse(JSON.stringify(G.particles)),
    oilSparks: G.oilSparks,
    // v25: 도마 빚기 3단계 · 압착 퍼짐/기름 지글 · 종이컵 포장 상태
    boardShape: G.boardShape, pressFx: G.pressFx, packFx: G.packFx, packCount: G.packCount || 0, hudSlots: G.hudSlots,
  };
}

// 테스트/디버그: WebGL 캔버스 픽셀 평균 (2D offscreen 경유)
export function sampleGL(pts) {
  const src = G.cv; if (!src) return {};
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const x2 = c.getContext('2d'); x2.drawImage(src, 0, 0);
  const out = {};
  const sx = src.width / (G.W || 1), sy = src.height / (G.H || 1);
  for (const s of pts) {
    const px = Math.max(0, Math.round((s.x - s.rad) * sx)), py = Math.max(0, Math.round((s.y - s.rad) * sy));
    const w = Math.max(1, Math.round(s.rad * 2 * sx)), h = Math.max(1, Math.round(s.rad * 2 * sy));
    const d = x2.getImageData(px, py, w, h).data; let r = 0, g = 0, b = 0, n = 0;
    for (let k = 0; k < d.length; k += 4) { r += d[k]; g += d[k + 1]; b += d[k + 2]; n++; }
    out[s.k] = [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
  }
  return out;
}

// ===== v29: 트럭 3D 업그레이드(난로·황금 네온·어묵 매대) · 3D 메뉴판 상태 훅 =====
export function truckUpgInfo() {
  const U = W && W.truckUpg;
  const box = (g) => { if (!g) return null; const b = new THREE.Box3().setFromObject(g); return { min: [+b.min.x.toFixed(3), +b.min.y.toFixed(3), +b.min.z.toFixed(3)], max: [+b.max.x.toFixed(3), +b.max.y.toFixed(3), +b.max.z.toFixed(3)] }; };
  return { ready: !!(G.three && G.three.ready), state: G.truckUpg || null,
    stove: U && U.stove ? { visible: U.stove.visible, parts: U.stove.children.length, box: box(U.stove) } : null,
    neon: U && U.neon ? { visible: U.neon.visible, parts: U.neon.children.length, box: box(U.neon) } : null,
    stand: U && U.stand ? { visible: U.stand.visible, parts: U.stand.children.length, box: box(U.stand) } : null };
}
export function menuBoardInfo() {
  const it = W && W.interior;
  return { key: lastMenuKey, items: it && it.menuList ? it.menuList : null, count: it && it.menuList ? it.menuList.length : 0,
    texturePortrait: !!(it && it.menuTexP), textureWide: !!(it && it.menuTexW), signMode: it ? it.signMode : '' };
}
