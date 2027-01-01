// 달콤 바삭 호떡 타이쿤 — v7 1인칭 3D 월드 빌더 (Three.js r160 로컬 번들)
// 트럭 창문 안쪽 1인칭 시점: 아래쪽 무쇠 통철판·도마·기름병·쓰레기통·보온 쟁반·빨간 소화기,
// 창밖 겨울 밤 골목(눈 내리는 하늘·가로등·건물·눈길·3D 손님·맞은편 경쟁 트럭).
// v13: 손님·알바생은 CC0 Quaternius 스킨드 GLB + 골격 애니메이션(AnimationMixer) — 로더/디코더도 vendor 로컬 번들.
import * as THREE from '../../vendor/three.module.min.js';
import { GLTFLoader } from '../../vendor/GLTFLoader.js';
import * as SkeletonUtils from '../../vendor/SkeletonUtils.js';
import { MeshoptDecoder } from '../../vendor/meshopt_decoder.module.js';
import { CINNA_BOTTLE, FILL_BOWL, WALKER_MAX } from '../config.js';
import { mergeGeometries } from '../../vendor/BufferGeometryUtils.js';
import { pickLook } from './custLooks.js';
import { makeDalia } from './dalia.js';
import { REGULARS } from '../game/extras.js';

// ---- 월드 좌표 배치 (단위: m) ----
export const LAYOUT = {
  camPos: [0, 2.02, 1.46],
  camLook: [0, 0.92, -0.52],
  fov: 60,
  counterY: 0.92,
  plateY: 1.00,
  // 철판 안쪽 연속 좌표(0..1 ↔ nx,ny)의 월드 XZ — 폭 1.50 · 깊이 0.98 (세로 화면에서도 철판이 꽉 차게)
  content: { x0: -0.75, x1: 0.75, z0: -0.94, z1: 0.04 },
  slab: { x0: -0.83, x1: 0.83, z0: -1.02, z1: 0.12, y0: 0.90, y1: 1.00 },
  zone: { x: 0, z: -0.45, r: 0.2646 },                       // CENTER_ZONE 0.27 × 0.98
  win: { x0: -1.32, x1: 1.32, y0: 1.06, y1: 2.36, z: -1.04 },
  bench: {
    board: { x: -0.34, y: 0.92, z: 0.43, w: 0.27, d: 0.26 },
    oil:   { x: 0.255, y: 0.92, z: 0.29 },   // 속재료 통 자리를 비우려고 쓰레기통 오른쪽으로 옮김
    trash: { x: 0.090, y: 0.92, z: 0.44 },
    // v37: 빨간 미니 소화기 — 오른쪽 창문 기둥(목재 박스 x 1.32~1.43 · y 1.05~1.95 · 안쪽 앞면 z −0.955 · 안쪽 트림 앞면 z −0.945) 벽면에 브래킷으로 바짝 걸이
    //      기둥 중심 x=1.375 · 뒤판(로컬 z −0.10)이 기둥 앞면에 닿도록 z=−0.855 (종전 x 0.72, z −1.00 은 창문 유리 앞 허공이라 창밖 눈길 위에 떠 보였다)
    ext:   { x: 1.372, y: 1.36, z: -0.855 },
    // v31: 🧂 상시 시나몬 병 도구 — 식용유 병 옆(쓰레기통 오른쪽)에 늘 놓인 조리대 도구
    cinna: { x: CINNA_BOTTLE.x, y: CINNA_BOTTLE.y, z: CINNA_BOTTLE.z, r: CINNA_BOTTLE.r, h: CINNA_BOTTLE.h },
    // v34: 속재료 그릇 — 도마 앞 조리대(선택한 속재료가 보인다)
    bowl: { x: FILL_BOWL.x, y: FILL_BOWL.y, z: FILL_BOWL.z, r: FILL_BOWL.r },
  },
  // v11: 손님 앞 보온 쟁반 — 철판 뒤쪽·창문 바로 앞 카운터 턱(창틀 선반 위)에 놓인 서빙 트레이
  //      (도마·기름병·쓰레기통이 있던 철판 앞 작업대에서 손님들이 보이는 앞 선반으로 이동)
  tray: { x: 0, y: 1.1155, z: -0.91, w: 0.92, d: 0.30, topY: 1.1335 },
  // v13: 알바생 자리 — 손님 앞 쟁반 바로 오른쪽 옆 카운터(철판 오른쪽 모서리 바깥), 철판·손님 시야를 가리지 않는다
  //      치비 0.50m → 리얼 휴머노이드: 발바닥 y=0(카운터 0.92 뒤)에 서서 상반신·앞치마·셰프 모자가 카운터 위로 보인다
  staff: { x: 0.88, y: 0.22, z: -0.78, rotY: -0.42, scale: 1.0 },
  custX: [-0.68, 0, 0.68],
  custZ: -2.15,
  groundY: 0.05,
  rival: { x: 2.25, y: 0.05, z: -5.6 },
  lampL: { x: -1.95, y: 0.12, z: -3.1 },
  lampR: { x: 1.55, y: 0.12, z: -6.3 },
};

// =============================================================
// v14: 반응형 뷰 레이아웃 (세로 base ↔ 가로 wide)
//   · 와이드 스테이지(aspect 넓음)에서는 철판(content·slab)을 좌우로 넓히고, 가운데 화구(zone)도 살짝 키우며,
//     카메라 시선(camLook)을 살짝 올려 창밖 골목·손님·맞은편 경쟁 트럭·오른쪽 알바생이 한눈에 들어오게 한다.
//   · 세로 화면(t=0)에서는 기존 값과 완전히 동일하다.
//   · v17: 가로 화면이 더 길쭉해질수록(aspect 1.42 → 2.13, 폰 가로·저높이) 철판을 월드에서 좌우로 더 넓혀
//     카메라 확대(render.resize 의 zoom)와 함께 화면 대비 철판이 시원하게 꽉 차 보이게 한다.
//     (데스크톱 1280×800 aspect≈1.42 는 확장 0 — 기존과 동일하게 이미 철판이 화면을 채운다)
// =============================================================
const VIEW_BASE = { halfW: 0.75, slabHalf: 0.83, zoneR: 0.2646, camLook: [0, 0.958, -0.52], custX: 0.68, staffX: 0.88 };
const VIEW_WIDE = { halfW: 1.05, slabHalf: 1.13, zoneK: 1.12, camLook: [0, 1.149, -0.341], custX: 1.05, staffX: 1.28 };
const VIEW_LAND = { halfW: 1.42, slabHalf: 1.50, zoneK: 1.20, custX: 1.38, staffX: 1.62 };   // v17: aspect 2.00+ 폰 가로
const _lerp = (a, b, t) => a + (b - a) * t;
// v17: 길쭉한 가로 확장 계수 — aspect 1.42(확장 0) → 2.13(확장 1) 범위
// v22: 3열 대칭(양쪽 날개 + 정중앙 불판)에서 844×390 스테이지 aspect ≈ 2.0 — 2.13→2.00 으로 당겨
//      폰 가로(844×390·844×320)와 667×300 에서 철판·손님 간격이 최대 확장(land 판)에 바로 닿게 했다
// v23: 슬림 날개(clamp(86px,11.5vw,130px))로 데스크톱 1280×800 스테이지 aspect 가 1.445→1.538 로 넓어져
//      확장 시작점을 1.42→1.60 으로 올렸다 — 데스크톱은 종전 구도(wk=0 · 손님 ±1.05 · 알바 1.28 · slab 1.13) 그대로,
//      폰 가로(844×390 aspect 2.14+)는 여전히 최대 확장(wk=1)이다.
const WIDEN_T0 = 1.60, WIDEN_T1 = 2.00;
export function widenKOf(aspect) { return Math.max(0, Math.min(1, (aspect - WIDEN_T0) / (WIDEN_T1 - WIDEN_T0))); }
// t=0 세로(기본) … t=1 가로 와이드, wk=0..1 가로 확장. LAYOUT 의 가변 값과 3D 철판 메시를 함께 갱신한다.
export function applyViewLayout(t, W, wk) {
  t = Math.max(0, Math.min(1, Number(t) || 0));
  const wkk = Math.max(0, Math.min(1, Number(wk) || 0));
  const halfW = _lerp(_lerp(VIEW_BASE.halfW, VIEW_WIDE.halfW, t), VIEW_LAND.halfW, wkk);
  const slabHalf = _lerp(_lerp(VIEW_BASE.slabHalf, VIEW_WIDE.slabHalf, t), VIEW_LAND.slabHalf, wkk);
  const zoneK = _lerp(_lerp(1, VIEW_WIDE.zoneK, t), VIEW_LAND.zoneK, wkk);
  LAYOUT.content.x0 = -halfW; LAYOUT.content.x1 = halfW;
  LAYOUT.slab.x0 = -slabHalf; LAYOUT.slab.x1 = slabHalf;
  LAYOUT.zone.r = VIEW_BASE.zoneR * zoneK;
  LAYOUT.camLook[0] = 0;
  LAYOUT.camLook[1] = _lerp(VIEW_BASE.camLook[1], VIEW_WIDE.camLook[1], t);
  LAYOUT.camLook[2] = _lerp(VIEW_BASE.camLook[2], VIEW_WIDE.camLook[2], t);
  const cx = _lerp(_lerp(VIEW_BASE.custX, VIEW_WIDE.custX, t), VIEW_LAND.custX, wkk);
  LAYOUT.custX[0] = -cx; LAYOUT.custX[1] = 0; LAYOUT.custX[2] = cx;
  LAYOUT.staff.x = _lerp(_lerp(VIEW_BASE.staffX, VIEW_WIDE.staffX, t), VIEW_LAND.staffX, wkk);
  if (W) {
    const g = W.griddleParts;
    if (g) {
      const slabW = slabHalf * 2;
      if (g.body) g.body.scale.x = slabW / g.baseSlabW;
      if (g.rimL) g.rimL.position.x = LAYOUT.slab.x0 - 0.01;
      if (g.rimR) g.rimR.position.x = LAYOUT.slab.x1 + 0.01;
      if (g.rimT) g.rimT.scale.x = (slabW + 0.06) / (g.baseSlabW + 0.06);
      if (g.rimB) g.rimB.scale.x = (slabW + 0.06) / (g.baseSlabW + 0.06);
      if (g.handles) { g.handles[0].position.x = -(slabW / 2 + 0.09); g.handles[1].position.x = (slabW / 2 + 0.09); }
      if (g.edge) g.edge.scale.x = (slabW - 0.14) / (g.baseSlabW - 0.14);
      if (g.oil) g.oil.scale.x = (slabW - 0.16) / (g.baseSlabW - 0.16);
    }
    if (W.heatGlow) W.heatGlow.scale.setScalar(zoneK);
    if (W.oilRipple) W.oilRipple.scale.setScalar(zoneK);
    if (W.staff) W.staff.position.x = LAYOUT.staff.x;
    // v14 패치: 이미 만들어 둔 3D 손님 슬롯(holder 3개)도 새 간격으로 즉시 이동 —
    //  손님이 없는 빈 슬롯·퇴장 중인 슬롯은 updateCustomers 가 매 프레임 x 를 갱신하지 않으므로
    //  세로↔가로 회전 때 그 자리만 예전 간격(±0.68 ↔ ±1.05)에 남아 있던 문제를 여기서 함께 맞춘다.
    if (W.custGroups) {
      for (let i = 0; i < W.custGroups.length; i++) {
        const cg = W.custGroups[i];
        if (cg && cg.position) cg.position.x = LAYOUT.custX[i] !== undefined ? LAYOUT.custX[i] : 0;
      }
    }
    // v20: 메뉴판·OPEN 네온 배치는 아래 applySignLayout(t, W, cam, stageW, stageH, wk) 이 맡는다
    //      (세로=창틀 왼쪽 안쪽 컴팩트 행잉 배치 ↔ 가로·데스크톱=기존 옆벽 배치)
  }
  return { t, halfW, slabHalf, zoneK, wk: wkk };
}

// =============================================================
// v20: 세로 모드에서도 보이는 메뉴판 · '호떡 OPEN' 네온
//   · v19 에서는 옆벽(x ±1.46~2.38)에만 있어 세로(390×844, 시야 x ≈ ±1.10)에서 화면 밖이었다.
//   · 세로 화면(2열 사이드패널 가로 모드가 아닌 portrait)에서는 창틀 왼쪽 안쪽(손님 0번 머리 박스 왼쪽 띠)에
//     매다는 컴팩트 행잉 메뉴판(이름/가격 2줄 텍스처)과 그 아래 '호떡 OPEN' 네온을 빌보드로 배치한다.
//   · 세로 배치는 카메라 쪽을 향하는 빌보드(카메라 회전과 평행한 면)라서, 아래로 기울어 내려다보는
//     시야에서도 사다리꼴로 찌그러지지 않고 목표 화면 사각형 그대로(읽을 수 있는 폭) 투영된다.
//   · v21: 세로/가로 판별을 스테이지 aspect 의 미세값이 아니라 CSS 레이아웃(=가로 2열 사이드패널
//     @media (orientation: landscape) and (min-width: 520px)) 기준으로 한다 — render.resize 가 세로 화면일 때
//     forcePortrait=true 를 넘겨 sk=1(세로 빌보드 100% + 세로 메뉴 텍스처)이 되게 한다.
//     실제 폰 세로(1080×2400급 · 주소창/앱바로 .stage 가 390×313 처럼 aspect 1.15~1.22)에서도 세로 배치가 100% 적용.
//   · v21: 세로 배치 사각형은 고정 비율이 아니라, 현재 카메라로 실제 투영한 critical 박스(손님 0번 머리 · 후드 립 ·
//     철판)의 왼쪽 띠 안에 메뉴판+네온이 들어가도록 폭·높이를 자동 맞춤한다 → 스테이지 비율(0.9~1.4)·폰 폭(320~430)이
//     달라도 겹침 0 · 100% 가시.
//   · 가로 2열(844×390·844×320·1280×800 등)은 기존 옆벽 배치(sk=0 · 와이드 텍스처) 그대로다.
// =============================================================
export const SIGN_PORTRAIT = {
  depth: 2.20,                                 // 카메라 시선축 기준 거리(m) — 창문·후드 립 바로 앞
  menu: { aspect: 0.564, maxWFrac: 0.173 },    // 달콤 호떡 메뉴(세로 컴팩트 텍스처 256×448) — 최대 폭 = 스테이지 폭의 17.3%
  neonGapK: 0.022,                             // 메뉴판 아래 간격(메뉴판 폭 대비 · 최소 1.5px)
  fadeT: 0.5,                                  // 가로 2열이 아닌 전환 구간에서 viewT 가 이 이상이면 옆벽 배치
  neonSlideWk: 0.40,                           // 길쭉한 가로에서 네온을 왼쪽으로 당겨 소화기 버튼을 피하는 거리(m)
};
const _qP = new THREE.Quaternion(), _qI = new THREE.Quaternion(), _svP = new THREE.Vector3();
// t=viewT · cam=현재 카메라(aspect·fov·위치·행렬 반영 완료) · stageW/H=스테이지 CSS px · wk=가로 확장 계수
// forcePortrait=true(가로 2열 사이드패널이 아닌 세로 화면) → 스테이지 aspect 와 무관하게 sk=1(세로 빌보드)
export function applySignLayout(t, W, cam, stageW, stageH, wk, forcePortrait) {
  if (!W || !W.interior) return null;
  const inter = W.interior, I = INTERIOR, SP = SIGN_PORTRAIT;
  const tt = Math.max(0, Math.min(1, Number(t) || 0));
  const wkk = Math.max(0, Math.min(1, Number(wk) || 0));
  const pk = forcePortrait ? 1 : 1 - Math.max(0, Math.min(1, tt / SP.fadeT));    // 1=세로(창틀 안쪽) · 0=옆벽
  const sk = pk * pk * (3 - 2 * pk);
  const mw = I.menuL.x1 - I.menuL.x0 + 0.05, mh = I.menuL.y1 - I.menuL.y0 + 0.05;   // 프레임 박스 크기(0.85×0.75)
  const nw = I.neonR.x1 - I.neonR.x0, nh = I.neonR.y1 - I.neonR.y0;
  // 옆벽 기준 위치(가로·데스크톱): 메뉴판 고정, OPEN 네온은 길쭉한 가로(wk)에서 왼쪽으로 당겨 소화기 버튼을 피한다
  const wall = { mx: (I.menuL.x0 + I.menuL.x1) / 2, my: (I.menuL.y0 + I.menuL.y1) / 2, mz: I.menuL.z,
                 nx: (I.neonR.x0 + I.neonR.x1) / 2 - SP.neonSlideWk * wkk, ny: (I.neonR.y0 + I.neonR.y1) / 2, nz: I.neonR.z + 0.014, ms: 1, ns: 1 };
  const p = { mx: wall.mx, my: wall.my, mz: wall.mz, msx: 1, msy: 1, nx: wall.nx, ny: wall.ny, nz: wall.nz, ns: 1 };
  if (sk > 0 && cam && stageW > 0 && stageH > 0) {
    const focal = (stageH / 2) / Math.tan((cam.fov * Math.PI / 180) / 2);    // 세로 초점거리(px)
    const D = SP.depth, e = cam.matrixWorld.elements;
    const rx = e[0], ry = e[1], rz = e[2], ux = e[4], uy = e[5], uz = e[6], fx = -e[8], fy = -e[9], fz = -e[10];
    const at = (px, py) => {   // 화면 px → 카메라 앞 D 깊이의 월드 좌표
      const xc = (px - stageW / 2) * D / focal, yc = (stageH / 2 - py) * D / focal;
      return { x: cam.position.x + rx * xc + ux * yc + fx * D, y: cam.position.y + ry * xc + uy * yc + fy * D, z: cam.position.z + rz * xc + uz * yc + fz * D };
    };
    // ---- v21: 창틀 왼쪽 띠의 실제 화면 경계 (render.interiorMetrics 의 critical 박스와 같은 월드 좌표) ----
    const projectBox = (x0, x1, y0, y1, z0, z1) => {
      let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
      for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
        _svP.set(x, y, z).project(cam);
        const px = (_svP.x * 0.5 + 0.5) * stageW, py = (0.5 - _svP.y * 0.5) * stageH;
        if (px < ax) ax = px; if (px > bx) bx = px; if (py < ay) ay = py; if (py > by) by = py;
      }
      return { x0: ax, y0: ay, x1: bx, y1: by };
    };
    const c0 = projectBox(LAYOUT.custX[0] - 0.21, LAYOUT.custX[0] + 0.21, LAYOUT.groundY + 1.22, LAYOUT.groundY + 1.72, LAYOUT.custZ - 0.14, LAYOUT.custZ + 0.14);
    const hd = projectBox(I.hood.x0, I.hood.x1, I.hood.lipY0, I.hood.lipY1, I.hood.lipZ - 0.03, I.hood.lipZ + 0.06);
    const gr = projectBox(LAYOUT.content.x0, LAYOUT.content.x1, LAYOUT.plateY, LAYOUT.plateY + 0.02, LAYOUT.content.z0, LAYOUT.content.z1);
    const stripR = c0.x0 - 1.5;                      // 손님 0번 머리 박스 왼쪽
    const stripT = Math.max(0, hd.y1) + 2;           // 후드 립 아래
    const stripB = gr.y0 - 2;                        // 철판 위
    const padL = Math.max(2.5, stageW * 0.008);
    const m = SP.menu, aspect = m.aspect;            // 메뉴판 평면 h = w / 0.564 (프레임 포함 사각형은 화면상 ≈ ×1.015)
    const neonAspect = nh / nw;                      // 0.28 / 0.54
    const K = 1.015 / aspect + neonAspect * 1.008;   // 메뉴판+네온(간격 제외) 세로 비율 ≈ 2.32 × 폭
    const availW = Math.max(0, stripR - padL), availH = Math.max(0, stripB - stripT);
    const fitW = (availW - 1.0) / 1.03;              // 메뉴판 사각형(≈1.03 × 평면 폭)이 띠 폭 안에 들어오는 최대 평면 폭
    const fitH = (availH - 1.5) / K;                 // 메뉴판 + 간격 + 네온이 띠 높이 안에 들어오는 최대 평면 폭
    const mwpx = Math.max(8, Math.min(m.maxWFrac * stageW, fitW, fitH));   // 메뉴판·네온 공통 평면 폭(px)
    const mhpx = mwpx / aspect;
    const gap = Math.max(1.5, mwpx * SP.neonGapK);
    const mcxPx = padL + 0.515 * mwpx, mcyPx = stripT + (1.015 * mhpx) / 2;
    const mc = at(mcxPx, mcyPx);
    p.mx = mc.x; p.my = mc.y; p.mz = mc.z; p.msx = (mwpx * D / focal) / mw; p.msy = (mhpx * D / focal) / mh;
    const nhpx = mwpx * neonAspect;
    const nc = at(padL + 0.504 * mwpx, stripT + 1.015 * mhpx + gap + (1.008 * nhpx) / 2);
    p.nx = nc.x; p.ny = nc.y; p.nz = nc.z; p.ns = (mwpx * D / focal) / nw;
  }
  // v22 → v23: 가로·데스크톱(옆벽) 자동 맞춤 — 3열 대칭(양쪽 날개 + 정중앙 불판) + 슬림 날개(가운데 스테이지 확대)에서
  //   폰 가로(844×390 · 844×320 · 915×412·960×412 울트라와이드 포함)의 왼쪽 메뉴판과 오른쪽 '호떡 OPEN' 네온이
  //   스테이지 양옆 경계 안쪽에 100% 온전히 들어오고, 메뉴판은 손님 0번 머리(|전)·네온은 손님 2번과 소화기 버튼 사이
  //   안전 띠에 들어오게 실제 투영 사각형을 재서 위치를 당기고(모자라면 균일 축소까지) 반복 보정한다.
  //   · 손님 박스·소화기 버튼(#extBtn) 자리는 render.interiorMetrics 의 critical 박스와 같은 월드 좌표/공식
  //   · 데스크톱 1280×800 의 기존 옆벽 구도(메뉴판 왼쪽 일부만 보임 · 네온 화면 밖)는 그대로 둔다(보임 <35%).
  if (sk < 0.5 && cam && stageW > 0 && stageH > 0) {
    const pxAt = (x, y, z) => { _svP.set(x, y, z).project(cam); return { x: (_svP.x * 0.5 + 0.5) * stageW, y: (0.5 - _svP.y * 0.5) * stageH }; };
    const boxOf = (x0, x1, y0, y1, z0, z1) => {
      let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
      for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
        const p = pxAt(x, y, z);
        if (p.x < ax) ax = p.x; if (p.x > bx) bx = p.x; if (p.y < ay) ay = p.y; if (p.y > by) by = p.y;
      }
      return { x0: ax, y0: ay, x1: bx, y1: by };
    };
    // 옆벽 사인은 z 두께(±0.014)를 가진 평면 박스 — 위치(cx,cy,cz) · 균일 스케일 s · 위 사진등 여유(topPad)까지 투영
    const rectOfSign = (cx, cy, cz, w, h, s, topPad) => {
      let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
      const hw = (w / 2) * s, hh = (h / 2) * s, tp = (topPad || 0) * s;
      for (const dx of [-hw, hw]) for (const dy of [-hh, hh + tp]) for (const dz of [-0.014, 0.014]) {
        const p = pxAt(cx + dx, cy + dy, cz + dz);
        if (p.x < ax) ax = p.x; if (p.x > bx) bx = p.x; if (p.y < ay) ay = p.y; if (p.y > by) by = p.y;
      }
      return { x0: ax, y0: ay, x1: bx, y1: by, w: bx - ax, h: by - ay };
    };
    const roomy = stageW >= 420;     // 667×300 이상 — 양쪽 사인을 화면 안으로 당겨도 손님과 겹치지 않는 가운데 스테이지
    const padL = Math.max(3, stageW * 0.006), padR = Math.max(3, stageW * 0.006), padV = 3, gapC = 4;
    const cust0 = boxOf(LAYOUT.custX[0] - 0.21, LAYOUT.custX[0] + 0.21, LAYOUT.groundY + 1.22, LAYOUT.groundY + 1.72, LAYOUT.custZ - 0.14, LAYOUT.custZ + 0.14);
    const cust2 = boxOf(LAYOUT.custX[2] - 0.21, LAYOUT.custX[2] + 0.21, LAYOUT.groundY + 1.22, LAYOUT.groundY + 1.72, LAYOUT.custZ - 0.14, LAYOUT.custZ + 0.14);
    const ex0 = stageW - Math.max(27, Math.round(stageW * 0.033)) - 10;   // 소화기 버튼 핫스팟(27~30px) + 10px 여유
    const fitOne = (isMenu) => {
      const w = isMenu ? mw : nw, h = isMenu ? mh : nh, cz = isMenu ? wall.mz : wall.nz, topPad = isMenu ? 0.04 : 0;
      let cx = isMenu ? wall.mx : wall.nx, cy = isMenu ? wall.my : wall.ny, s = 1;
      const r0 = rectOfSign(cx, cy, cz, w, h, 1, topPad);
      const visW = Math.max(0, Math.min(r0.x1, stageW) - Math.max(r0.x0, 0));
      const visFrac = r0.w > 0 ? visW / r0.w : 0;
      // 데스크톱(넓은 스테이지)의 기존 옆벽 구도 보존 — 거의 화면 밖(보임 <35%)이면 손대지 않는다(1280×800 메뉴판 x0 ≈ −270)
      if (stageW >= 800 && visFrac < 0.35) return;
      // 네온이 오른쪽 화면 밖이면(1280×800) 숨긴 구도 그대로
      if (!isMenu && r0.x0 >= stageW) return;
      // 안전 띠: 메뉴판 = [왼쪽 여백, 손님 0번 머리 왼쪽] · 네온 = [손님 2번 오른쪽, 소화기 버튼 왼쪽]
      const band0 = isMenu ? padL : Math.max(padL, cust2.x1 + gapC);
      const band1 = isMenu ? Math.min(stageW - padR, cust0.x0 - gapC) : Math.min(ex0, stageW - padR);
      if (!(band1 - band0 > 24)) return;
      for (let k = 0; k < 12; k++) {
        const r = rectOfSign(cx, cy, cz, w, h, s, topPad);
        const availW = band1 - band0, availH = stageH - padV * 2;
        let ns = s;
        if (r.w > availW) ns = Math.min(ns, s * (availW / r.w) * 0.999);
        if (r.h > availH) ns = Math.min(ns, s * (availH / r.h) * 0.999);
        if (ns < s - 1e-4) { s = Math.max(0.2, ns); continue; }     // 크기부터 줄이고 다시 측정
        const dxPx = isMenu ? (band0 - r.x0) : (band1 - r.x1);      // 메뉴판은 왼쪽 끝, 네온은 오른쪽 끝을 띠 끝에 붙인다
        let dyPx = 0;
        if (r.y0 < padV) dyPx = padV - r.y0;
        else if (r.y1 > stageH - padV) dyPx = (stageH - padV) - r.y1;
        if (Math.abs(dxPx) < 0.3 && Math.abs(dyPx) < 0.3) break;
        const a0 = pxAt(cx, cy, cz), ax = pxAt(cx + 0.05, cy, cz), ay = pxAt(cx, cy + 0.05, cz);
        const ppmX = (ax.x - a0.x) / 0.05, ppmY = (ay.y - a0.y) / 0.05;     // 월드 1m 당 화면 px(현재 사인 자리)
        if (Math.abs(dxPx) >= 0.3 && Math.abs(ppmX) > 1) cx += dxPx / ppmX;
        if (Math.abs(dyPx) >= 0.3 && Math.abs(ppmY) > 1) cy += dyPx / ppmY;
      }
      if (isMenu) { wall.mx = cx; wall.my = cy; wall.ms = s; } else { wall.nx = cx; wall.ny = cy; wall.ns = s; }
    };
    if (roomy) { fitOne(true); fitOne(false); }
  }
  const L = (a, b, k) => a + (b - a) * k;
  _qI.identity(); if (cam) _qP.copy(cam.quaternion);
  if (inter.menuL) {
    inter.menuL.position.set(L(wall.mx, p.mx, sk), L(wall.my, p.my, sk), L(wall.mz, p.mz, sk));
    inter.menuL.scale.set(L(wall.ms, p.msx, sk), L(wall.ms, p.msy, sk), 1);
    inter.menuL.quaternion.copy(_qI).slerp(_qP, sk);
  }
  if (inter.menuLight) inter.menuLight.visible = sk <= 0.5;   // 세로 행잉 메뉴판 위 사진등은 숨김(프레임 위로 삐져나오지 않게)
  if (inter.neonR) {
    inter.neonR.position.set(L(wall.nx, p.nx, sk), L(wall.ny, p.ny, sk), L(wall.nz, p.nz, sk));
    inter.neonR.scale.setScalar(L(wall.ns, p.ns, sk));
    inter.neonR.quaternion.copy(_qI).slerp(_qP, sk);
  }
  if (inter.neonGlow) {
    const gs = 1.15 * L(wall.ns, p.ns, sk);
    inter.neonGlow.position.set(L(wall.nx, p.nx, sk), L(wall.ny, p.ny, sk), L(wall.nz, p.nz, sk) + 0.016);
    inter.neonGlow.scale.set(gs, gs, 1);
  }
  // 세로에서는 세로용 컴팩트 메뉴 텍스처(이름/가격 2줄), 가로·데스크톱에서는 기존 와이드 메뉴 텍스처
  const useP = sk > 0.5;
  if (inter.menuMat && inter.menuTexP && inter.menuTexW && inter.menuMat.map !== (useP ? inter.menuTexP : inter.menuTexW)) {
    const tx = useP ? inter.menuTexP : inter.menuTexW;
    inter.menuMat.map = tx; inter.menuMat.emissiveMap = tx; inter.menuMat.needsUpdate = true;
  }
  inter.signMode = useP ? 'portrait' : 'wall';
  return { sk: +sk.toFixed(3), mode: inter.signMode };
}

export const CUST_STYLE = {
  normal:  { coat: 0x3f6d8f, coat2: 0x2f5470, scarf: 0xd2533a, hat: 0x28465e, hatType: 'beanie', skin: 0xf0c39a, pants: 0x232b3d, hair: 0x2a1c12, belt: 0x2b2118, accent: 0xb33a3a },
  busy:    { coat: 0x3d4763, coat2: 0x2b3348, scarf: 0xb33a3a, hat: 0x241c14, hatType: 'hair',   skin: 0xf2c79f, pants: 0x1d2331, hair: 0x241c14, belt: 0x15171d, accent: 0x8fa3b8 },
  gourmet: { coat: 0x7a4a2a, coat2: 0x5c3620, scarf: 0xd9a441, hat: 0x4a2f1c, hatType: 'fedora', skin: 0xeec096, pants: 0x2a2118, hair: 0x4a2f1c, belt: 0x241a10, accent: 0xd9a441 },
  group:   { coat: 0x4a7a52, coat2: 0x365e3d, scarf: 0xe0c060, hat: 0x39533f, hatType: 'beanie', skin: 0xf0c39a, pants: 0x25303c, hair: 0x2f2015, belt: 0x1f2a22, accent: 0xe0c060 },
  bomb:    { coat: 0xb3412a, coat2: 0x8a2e1d, scarf: 0xf0d040, hat: 0xd8a020, hatType: 'beanie', skin: 0xf0c39a, pants: 0x2a2220, hair: 0x2a1c12, belt: 0x1c1512, accent: 0xf0d040 },
  // v24: 👑 VIP 단골 — 금빛 외투 · 금관
  vip:     { coat: 0x7a5a12, coat2: 0x4f3908, scarf: 0xffd45e, hat: 0xffd24a, hatType: 'crown', skin: 0xf3cba4, pants: 0x2a2018, hair: 0x3a2614, belt: 0x2a1e0c, accent: 0xffe066 },
};

function std(color, o) {
  o = o || {};
  const m = new THREE.MeshStandardMaterial({ color, roughness: o.rough !== undefined ? o.rough : 0.78, metalness: o.metal || 0 });
  if (o.emissive !== undefined) { m.emissive = new THREE.Color(o.emissive); m.emissiveIntensity = o.emissiveIntensity !== undefined ? o.emissiveIntensity : 1; }
  if (o.transparent) { m.transparent = true; m.opacity = o.opacity !== undefined ? o.opacity : 0.6; }
  if (o.side) m.side = o.side;
  if (o.map) m.map = o.map;
  if (o.bumpMap) { m.bumpMap = o.bumpMap; m.bumpScale = o.bumpScale !== undefined ? o.bumpScale : 0.8; }
  if (o.roughnessMap) m.roughnessMap = o.roughnessMap;
  return m;
}
function basic(color, o) {
  o = o || {};
  const m = new THREE.MeshBasicMaterial({ color });
  if (o.transparent) { m.transparent = true; m.opacity = o.opacity !== undefined ? o.opacity : 0.8; }
  if (o.additive) { m.blending = THREE.AdditiveBlending; m.depthWrite = false; }
  if (o.side) m.side = o.side;
  if (o.map) m.map = o.map;
  return m;
}
function mesh(geo, mat, x, y, z) {
  const m = new THREE.Mesh(geo, mat);
  if (x !== undefined) m.position.set(x, y, z);
  return m;
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); draw(x, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function glowTexture() {
  return canvasTex(128, 128, (x, w, h) => {
    const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.28, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.62, 'rgba(255,255,255,0.16)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  });
}
function flakeTexture() {
  return canvasTex(64, 64, (x, w, h) => {
    const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(238,246,255,0.75)'); g.addColorStop(1, 'rgba(220,235,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  });
}
// v10: 접지 그림자(Blob Shadow) — 부드러운 원형 반투명 검정 텍스처
function blobTexture() {
  return canvasTex(128, 128, (x, w, h) => {
    const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.82)'); g.addColorStop(0.42, 'rgba(0,0,0,0.52)'); g.addColorStop(0.76, 'rgba(0,0,0,0.18)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  });
}
// 접지 그림자 플레인(바닥에 수평) — depthWrite 꺼서 반투명이 자연스럽게 겹친다
export function makeBlobShadow(tex, w, d, opacity) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: opacity !== undefined ? opacity : 0.42, depthWrite: false, color: 0x000000 }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}

// =============================================================
// v17: 호떡 표면 빵·기름 구움 질감 — 프로시저럴 CanvasTexture 공유 캐시
//   · map  : 노릇한 그을림 얼룩 · 누르개 동심원 요철 · 기름에 튀긴 반죽 기포 · 빵결 노이즈 (재질 색 mat.color 와 곱해진다)
//   · bump : 기포 돌기 / 동심원 눌린 홈 / 미세 그레인
//   · rough: 기름진 매끈한 부위(어두움) ↔ 바삭한 거친 부위(밝음)
//   · 한 번만 만들어 모든 호떡·도마 반죽·쟁반 미니가 공유한다(WebGL 텍스처 메모리 3장 고정, 프레임 비용 0).
// =============================================================
let DOUGH_TEX = null;
const DOUGH_TEX_SIZE = 512;
function _seeded(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
export function doughTextures() {
  if (DOUGH_TEX) return DOUGH_TEX;
  const SZ = DOUGH_TEX_SIZE;
  const mk = (draw) => {
    const c = document.createElement('canvas'); c.width = SZ; c.height = SZ;
    draw(c.getContext('2d'), SZ);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  const map = mk((x, w) => {
    x.fillStyle = '#f4ecdf'; x.fillRect(0, 0, w, w);
    const r = _seeded(20261227);
    for (let i = 0; i < 46; i++) {
      const px = r() * w, py = r() * w, rad = 18 + r() * 62, a = 0.10 + r() * 0.22;
      const g = x.createRadialGradient(px, py, 0, px, py, rad);
      g.addColorStop(0, 'rgba(122, 68, 20, ' + a.toFixed(3) + ')');
      g.addColorStop(0.6, 'rgba(150, 92, 34, ' + (a * 0.5).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(150, 92, 34, 0)');
      x.fillStyle = g; x.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }
    x.save(); x.translate(w / 2, w / 2);
    for (let k = 0; k < 9; k++) {
      x.beginPath(); x.arc(0, 0, 22 + k * 24 + (r() - 0.5) * 6, 0, Math.PI * 2);
      x.strokeStyle = k % 2 ? 'rgba(255, 244, 220, 0.20)' : 'rgba(96, 56, 16, 0.16)';
      x.lineWidth = 3 + r() * 2.5; x.stroke();
    }
    x.restore();
    for (let i = 0; i < 360; i++) {
      const px = r() * w, py = r() * w, rad = 1.5 + r() * 6.5;
      x.beginPath(); x.arc(px, py, rad, 0, Math.PI * 2);
      x.fillStyle = r() < 0.55 ? 'rgba(255, 246, 224, ' + (0.18 + r() * 0.30).toFixed(3) + ')' : 'rgba(112, 66, 22, ' + (0.08 + r() * 0.18).toFixed(3) + ')';
      x.fill();
      if (r() < 0.5) { x.strokeStyle = 'rgba(92, 52, 16, ' + (0.10 + r() * 0.16).toFixed(3) + ')'; x.lineWidth = 1; x.stroke(); }
    }
    for (let i = 0; i < 2600; i++) {
      const px = r() * w, py = r() * w, len = 3 + r() * 10, a = r() * Math.PI;
      x.strokeStyle = r() < 0.5 ? 'rgba(255, 240, 214, ' + (0.06 + r() * 0.10).toFixed(3) + ')' : 'rgba(90, 54, 20, ' + (0.05 + r() * 0.10).toFixed(3) + ')';
      x.lineWidth = 0.8 + r() * 0.9;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len); x.stroke();
    }
  });
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = mk((x, w) => {
    x.fillStyle = '#808080'; x.fillRect(0, 0, w, w);
    const r = _seeded(77123);
    x.save(); x.translate(w / 2, w / 2);
    for (let k = 0; k < 8; k++) {
      x.beginPath(); x.arc(0, 0, 26 + k * 26, 0, Math.PI * 2);
      x.strokeStyle = k % 2 ? 'rgba(212,212,212,0.36)' : 'rgba(40,40,40,0.36)';
      x.lineWidth = 5 + r() * 3; x.stroke();
    }
    x.restore();
    for (let i = 0; i < 420; i++) {
      const px = r() * w, py = r() * w, rad = 1.5 + r() * 7.5, b = r() < 0.6 ? 255 : 30;
      const g = x.createRadialGradient(px, py, 0, px, py, rad);
      g.addColorStop(0, 'rgba(' + b + ',' + b + ',' + b + ',0.75)'); g.addColorStop(0.7, 'rgba(' + b + ',' + b + ',' + b + ',0.35)'); g.addColorStop(1, 'rgba(128,128,128,0)');
      x.fillStyle = g; x.beginPath(); x.arc(px, py, rad, 0, Math.PI * 2); x.fill();
    }
    for (let i = 0; i < 3500; i++) {
      const v = Math.floor(r() * 255);
      x.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.16)'; x.fillRect(r() * w, r() * w, 0.8 + r() * 1.6, 0.8 + r() * 1.6);
    }
  });
  bumpMap.colorSpace = THREE.NoColorSpace;
  const roughnessMap = mk((x, w) => {
    x.fillStyle = '#d2d2d2'; x.fillRect(0, 0, w, w);
    const r = _seeded(9907);
    for (let i = 0; i < 220; i++) {
      const px = r() * w, py = r() * w, rad = 8 + r() * 34, gloss = r() < 0.55;
      const g = x.createRadialGradient(px, py, 0, px, py, rad);
      g.addColorStop(0, gloss ? 'rgba(90,90,90,0.5)' : 'rgba(255,255,255,0.45)');
      g.addColorStop(1, gloss ? 'rgba(90,90,90,0)' : 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }
  });
  roughnessMap.colorSpace = THREE.NoColorSpace;
  DOUGH_TEX = { map, bumpMap, roughnessMap, size: SZ };
  return DOUGH_TEX;
}
// 테스트/디버그: 질감 캐시 상태
export function doughTexStatus() {
  return { made: !!DOUGH_TEX, size: DOUGH_TEX_SIZE, map: !!(DOUGH_TEX && DOUGH_TEX.map), bumpMap: !!(DOUGH_TEX && DOUGH_TEX.bumpMap), roughnessMap: !!(DOUGH_TEX && DOUGH_TEX.roughnessMap),
    shared: !!(DOUGH_TEX && DOUGH_TEX.map && DOUGH_TEX.map.isTexture) };
}

// =============================================================
// v19: 브러시드 스테인리스 PBR — 공유 CanvasTexture(map/roughnessMap/bumpMap) + PMREM 환경맵
//   · Kebab Chefs! 스타일 준실사 트럭 내부: 카운터 상판·보온 쟁반·환풍기 후드·철판 테두리가
//     따뜻한 매장 불빛(주황)과 차가운 겨울 밤빛(파랑)을 함께 반사한다.
//   · 텍스처 3장은 한 번만 만들어 모든 스테인리스 재질이 공유한다(텍스처 메모리 3장 고정 · 프레임 비용 0).
// =============================================================
let STEEL_TEX = null;
const STEEL_TEX_SIZE = 256;
function _steelCanvas(draw, srgb) {
  const c = document.createElement('canvas'); c.width = STEEL_TEX_SIZE; c.height = STEEL_TEX_SIZE;
  draw(c.getContext('2d'), STEEL_TEX_SIZE);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}
export function steelTextures() {
  if (STEEL_TEX) return STEEL_TEX;
  const SZ = STEEL_TEX_SIZE;
  // 미세한 가로 방향 브러시 결(헤어라인) — 재질 색과 곱해지는 밝은 스틸 바탕
  const map = _steelCanvas((x, w) => {
    const g = x.createLinearGradient(0, 0, 0, w); g.addColorStop(0, '#b6bdc6'); g.addColorStop(0.5, '#c6ccd4'); g.addColorStop(1, '#aeb5be');
    x.fillStyle = g; x.fillRect(0, 0, w, w);
    const r = _seeded(4242);
    for (let i = 0; i < 950; i++) {
      const y = r() * w, x0 = r() * w, len = 30 + r() * 230, a = 0.04 + r() * 0.11;
      x.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,' + a.toFixed(3) + ')' : 'rgba(74,86,104,' + a.toFixed(3) + ')';
      x.lineWidth = 0.6 + r() * 1.3;
      x.beginPath(); x.moveTo(x0, y); x.lineTo(x0 + len, y + (r() - 0.5) * 1.6); x.stroke();
    }
  }, true);
  // 러프니스 — 헤어라인을 따라 매끄러움(어두움)↔거침(밝음)이 미세하게 엇갈린다
  const roughnessMap = _steelCanvas((x, w) => {
    x.fillStyle = '#6c6c6c'; x.fillRect(0, 0, w, w);
    const r = _seeded(8181);
    for (let i = 0; i < 700; i++) {
      const y = r() * w, x0 = r() * w, len = 40 + r() * 220, v = r() < 0.5 ? 255 : 40, a = 0.06 + r() * 0.16;
      x.strokeStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + a.toFixed(3) + ')';
      x.lineWidth = 0.8 + r() * 1.6;
      x.beginPath(); x.moveTo(x0, y); x.lineTo(x0 + len, y); x.stroke();
    }
  }, false);
  const bumpMap = _steelCanvas((x, w) => {
    x.fillStyle = '#808080'; x.fillRect(0, 0, w, w);
    const r = _seeded(1313);
    for (let i = 0; i < 700; i++) {
      const y = r() * w, x0 = r() * w, len = 40 + r() * 220, v = r() < 0.5 ? 205 : 60, a = 0.10 + r() * 0.18;
      x.strokeStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + a.toFixed(3) + ')';
      x.lineWidth = 0.8 + r() * 1.4;
      x.beginPath(); x.moveTo(x0, y); x.lineTo(x0 + len, y); x.stroke();
    }
  }, false);
  STEEL_TEX = { map, roughnessMap, bumpMap, size: SZ };
  return STEEL_TEX;
}
export function steelTexStatus() {
  return { made: !!STEEL_TEX, size: STEEL_TEX_SIZE, map: !!(STEEL_TEX && STEEL_TEX.map), roughnessMap: !!(STEEL_TEX && STEEL_TEX.roughnessMap), bumpMap: !!(STEEL_TEX && STEEL_TEX.bumpMap), env: !!STEEL_ENV,
    mats: STEEL_STAT.made, envApplied: STEEL_STAT.env, bumpApplied: STEEL_STAT.bump, lowSpec: LOWSPEC };
}
let STEEL_STAT = { made: 0, env: 0, bump: 0 };
// PMREM 환경맵 — 트럭 안팎 색을 담은 아주 작은 큐브 장면을 1회만 렌더한다(빌드 시 1회 · 프레임 비용 0).
//   천장 따뜻한 전구 띠 · 화구 주황 · 창밖 파란 밤 · 어두운 나무 바닥.
let STEEL_ENV = null;
export function makeSteelEnv(renderer) {
  if (STEEL_ENV || !renderer) return STEEL_ENV;
  try {
    const env = new THREE.Scene();
    env.background = new THREE.Color(0x0a1428);
    const add = (color, x, y, z, w, h, d) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color }));
      m.position.set(x, y, z); env.add(m);
    };
    add(0x8f5e2e, 0, 5.0, 0.5, 6, 0.6, 5);        // 천장 전구 띠(따뜻한 주황 · 반사용이라 어둡게 억제)
    add(0x91501f, -2.6, 2.2, 1.2, 1.4, 1.4, 0.4);  // 왼쪽 화구 불빛
    add(0x9a7540, 2.8, 2.4, 1.0, 1.2, 1.2, 0.4);    // 오른쪽 작업대 불빛
    add(0x1b305e, 0, 1.6, -5.5, 9, 5, 0.4);         // 정면 창밖 파란 겨울 밤
    add(0x5a6f9c, -3.2, 3.4, -5.2, 1.3, 1.3, 0.3);  // 차가운 가로등
    add(0x130e09, 0, -1.8, 0, 12, 0.4, 12);         // 바닥 어두운 나무
    const pm = new THREE.PMREMGenerator(renderer);
    const rt = pm.fromScene(env, 0.04);
    pm.dispose();
    env.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    STEEL_ENV = rt.texture;
  } catch (e) { STEEL_ENV = null; }
  return STEEL_ENV;
}
export function steelEnv() { return STEEL_ENV; }
// 브러시드 스테인리스 재질 팩토리 — 모든 스테인리스 부품이 이 함수로 재질을 만든다.
let LOWSPEC = false;   // v19: 소프트웨어 WebGL(SwiftShader 등)에서는 비싼 PBR 기능(큰 면의 환경맵 반사·범프맵)을 덜어 프레임 비용을 줄인다(실제 GPU 는 전체 품질)
export function setLowSpec(v) { LOWSPEC = !!v; }
export function isLowSpec() { return LOWSPEC; }
export function makeSteelMaterial(color, o) {
  o = o || {};
  const t = steelTextures();
  const m = new THREE.MeshStandardMaterial({
    color: color === undefined ? 0xd6dbe1 : color,
    roughness: o.rough !== undefined ? o.rough : 0.36,
    metalness: o.metal !== undefined ? o.metal : 0.88,
    map: o.noMap ? null : t.map,
    roughnessMap: t.roughnessMap,
    bumpMap: LOWSPEC ? null : t.bumpMap,
    bumpScale: o.bump !== undefined ? o.bump : 0.35,
  });
  if (STEEL_ENV && !(LOWSPEC && o.big)) { m.envMap = STEEL_ENV; m.envMapIntensity = o.env !== undefined ? o.env : 1.15; }
  STEEL_STAT.made++; if (m.envMap) STEEL_STAT.env++; if (m.bumpMap) STEEL_STAT.bump++;
  if (o.side) m.side = o.side;
  if (o.transparent) { m.transparent = true; m.opacity = o.opacity; }
  m.userData.steel = true;
  return m;
}

// =============================================================
// v19: 트럭 실내 소품 배치 (월드 좌표 · m) — applyViewLayout·테스트가 함께 읽는다
// =============================================================
export const INTERIOR = {
  // 상단 스테인리스 환풍기 후드 — 창문 상단 빔(1.905~2.005)과 같은 높이에서 시작해 위로만 뻗는다(손님 얼굴·머리 가림 0)
  hood: { x0: -1.47, x1: 1.47, lipY0: 1.905, lipY1: 2.025, lipZ: -0.928, bodyY0: 2.025, bodyY1: 2.30, bodyZ0: -0.98, bodyZ1: -0.58 },
  // 천장 레일 조명 — 후드 립 앞면에 붙은 얇은 스테인리스 레일 + 트랙 스팟 4개(립 높이 안에만 있어 시야를 전혀 가리지 않는다)
  rail: { x0: -1.16, x1: 1.16, y: 1.952, z: -0.905, canX: [-0.98, -0.36, 0.36, 0.98], canY: 1.952, canZ: -0.890 },
  // 벽걸이 메뉴판(왼쪽 벽) — 가로 와이드 뷰에서만 시야에 들어온다
  menuL: { x0: -2.26, x1: -1.46, y0: 1.20, y1: 1.90, z: -0.985 },
  // 오른쪽 벽 — 천장 가까이의 따뜻한 OPEN 네온 간판(알바생 머리 위) + 왼쪽 벽 메뉴판 아래 스테인리스 선반(컵·봉투)
  neonR: { x0: 1.84, x1: 2.38, y0: 1.74, y1: 2.02, z: -0.985 },
  shelfL: { x0: -2.30, x1: -1.50, y: 1.06, z0: -0.99, z1: -0.84 },
  // 작업대 오른쪽 가장자리 소품(쓰레기통 히트박스 x 0.04~0.28 바깥 · 세로에서도 보이는 자리)
  // v31: 🧂 시나몬 병 도구 자리를 비켜 — 양념통(설탕) · 꽃이 · 작은 컵 스택을 조금 오른쪽으로 옮겼다
  propsR: [
    // v31: 오른쪽 조리대는 🧂 시나몬 병 도구 + 기름 게이지 자리 — 꽂이·작은 컵 스택은 왼쪽 가장자리(세로에선 화면 밖)로 옮겼다
  ],
  // 작업대 왼쪽 가장자리 소품 — 도마 왼쪽(세로에서는 화면 밖 → 시야 가림 0)
  propsL: [
    { key: 'cupStackA', x0: -0.845, x1: -0.755, y0: 0.92, y1: 1.12, z0: 0.415, z1: 0.505 },
    { key: 'cupStackB', x0: -0.965, x1: -0.875, y0: 0.92, y1: 1.09, z0: 0.355, z1: 0.445 },
    { key: 'bagHolder', x0: -0.955, x1: -0.805, y0: 0.92, y1: 1.095, z0: 0.235, z1: 0.335 },
  ],
};

// =============================================================
// v17: 철판 위 호떡 맛 구분 3D 토핑 — 꿀(황금 시럽 풀·방울) · 씨앗(해바라기씨·견과) · 치즈(노란 결) · 고구마(보라/주황 큐브)
//   · 지오메트리·재질은 공유 캐시, 각 호떡은 unit 구체(반지름 1) 표면 좌표로 배치한 그룹을 회전·스케일 따라 쓰게 한다.
// =============================================================
let TOP_CACHE = null;
function topCache() {
  if (TOP_CACHE) return TOP_CACHE;
  const sphere = new THREE.SphereGeometry(1, 8, 6);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const disc = new THREE.CylinderGeometry(1, 1, 1, 14);
  const mat = {
    honey: new THREE.MeshStandardMaterial({ color: 0xe0961a, roughness: 0.14, metalness: 0.05, emissive: 0x7a4000, emissiveIntensity: 0.85 }),
    seedDark: new THREE.MeshStandardMaterial({ color: 0x3f2410, roughness: 0.82 }),
    seedLight: new THREE.MeshStandardMaterial({ color: 0xcfa25e, roughness: 0.72 }),
    cheese: new THREE.MeshStandardMaterial({ color: 0xffc42a, roughness: 0.34, emissive: 0x6a4200, emissiveIntensity: 0.85 }),
    cheeseLight: new THREE.MeshStandardMaterial({ color: 0xffe98a, roughness: 0.42, emissive: 0x6a5400, emissiveIntensity: 0.6 }),
    sweetP: new THREE.MeshStandardMaterial({ color: 0x8a44c4, roughness: 0.5, emissive: 0x2f1150, emissiveIntensity: 0.75 }),
    sweetO: new THREE.MeshStandardMaterial({ color: 0xf08b32, roughness: 0.5, emissive: 0x5a2a08, emissiveIntensity: 0.6 }),
    // v29: 초코 바나나 — 진한 다크 초코 덩어리·글레이즈 · 노란 바나나 슬라이스
    chocoDark: new THREE.MeshStandardMaterial({ color: 0x43230f, roughness: 0.42, emissive: 0x1a0b03, emissiveIntensity: 0.5 }),
    chocoGloss: new THREE.MeshStandardMaterial({ color: 0x5a3016, roughness: 0.12, metalness: 0.08, emissive: 0x2a1204, emissiveIntensity: 0.55 }),
    banana: new THREE.MeshStandardMaterial({ color: 0xffe04a, roughness: 0.5, emissive: 0x6a5000, emissiveIntensity: 0.55 }),
    bananaCore: new THREE.MeshStandardMaterial({ color: 0xfff3c0, roughness: 0.6, emissive: 0x554a20, emissiveIntensity: 0.35 }),
    // v29: 아이스크림 — 하얀 스쿱 + 알록달록 스프링클 + 체리
    scoop: new THREE.MeshStandardMaterial({ color: 0xfff7e8, roughness: 0.46, emissive: 0x555044, emissiveIntensity: 0.35 }),
    sprinkleA: new THREE.MeshStandardMaterial({ color: 0xff7fa8, roughness: 0.5, emissive: 0x501a28, emissiveIntensity: 0.4 }),
    sprinkleB: new THREE.MeshStandardMaterial({ color: 0x7fd8ff, roughness: 0.5, emissive: 0x103040, emissiveIntensity: 0.4 }),
    sprinkleC: new THREE.MeshStandardMaterial({ color: 0xffe066, roughness: 0.5, emissive: 0x504010, emissiveIntensity: 0.4 }),
    cherry: new THREE.MeshStandardMaterial({ color: 0xd93636, roughness: 0.22, emissive: 0x4a0808, emissiveIntensity: 0.5 }),
  };
  TOP_CACHE = { sphere, box, disc, mat };
  return TOP_CACHE;
}
function _inst(geo, mat, list, name) {
  const m = new THREE.InstancedMesh(geo, mat, list.length);
  m.frustumCulled = false;
  const o = new THREE.Object3D();
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    o.position.set(it[0], it[1], it[2]);
    o.rotation.set(it[3] || 0, it[4] || 0, it[5] || 0);
    o.scale.set(it[6], it[7], it[8]);
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
  }
  m.instanceMatrix.needsUpdate = true;
  m.name = name || '';
  return m;
}
// unit 구체 윗면(반지름 1)의 (r, angle) → [x, y, z]
function _onDome(r, a, lift) { const rr = Math.min(0.92, r); return [Math.cos(a) * rr, Math.sqrt(Math.max(0, 1 - rr * rr)) + (lift || 0.015), Math.sin(a) * rr]; }
export function makeItemToppings(ing) {
  const T = topCache();
  const g = new THREE.Group();
  if (ing === 'honey') {
    // 황금 시럽 풀(윤기 있는 단지) + 흘러내린 시럽 방울
    const pool = new THREE.Mesh(T.disc, T.mat.honey);
    pool.position.set(0, 0.985, 0); pool.scale.set(0.52, 0.075, 0.52); g.add(pool);
    const drops = [[0.42, 0.5], [0.50, 2.3], [0.46, 3.9], [0.38, 5.2]].map(([r, a], i) => {
      const p = _onDome(r, a, 0.02); return [p[0], p[1], p[2], 0, a, 0, 0.10 + (i % 2) * 0.03, 0.055, 0.10 + (i % 2) * 0.03];
    });
    g.add(_inst(T.sphere, T.mat.honey, drops, 'honeyDrops'));
  } else if (ing === 'seed') {
    // 해바라기씨·견과 알갱이 점점이
    const dark = [[0.55, 0.3], [0.60, 1.4], [0.50, 2.6], [0.58, 3.6], [0.48, 4.7], [0.57, 5.6], [0.22, 0.9], [0.20, 3.1], [0.25, 4.3]].map(([r, a]) => {
      const p = _onDome(r, a, 0.025); return [p[0], p[1], p[2], 0.4, a, 0.3, 0.062, 0.038, 0.085];
    });
    const light = [[0.36, 0.8], [0.42, 2.0], [0.33, 3.4], [0.40, 4.5], [0.15, 2.2]].map(([r, a]) => {
      const p = _onDome(r, a, 0.03); return [p[0], p[1], p[2], 0, a, 0, 0.055, 0.034, 0.072];
    });
    g.add(_inst(T.sphere, T.mat.seedDark, dark, 'seedDark'));
    g.add(_inst(T.sphere, T.mat.seedLight, light, 'seedLight'));
  } else if (ing === 'cheese') {
    // 노란 치즈 결(녹은 치즈 반점) + 치즈 큐브
    const blobs = [[0, 0, 0.95, 0, 0, 0, 0.34, 0.075, 0.26], [0.46, 0.7, 0, 0, 0, 0, 0.20, 0.06, 0.24], [0.44, 2.4, 0, 0, 0, 0, 0.18, 0.06, 0.22], [0.40, 4.1, 0, 0, 0, 0, 0.20, 0.055, 0.17], [0.36, 5.4, 0, 0, 0, 0, 0.15, 0.055, 0.19]];
    const list1 = blobs.map(([r, a, y, rx, ry, rz, sx, sy, sz]) => {
      if (r === 0 && a === 0) return [0, y, 0, 0, 0, 0, sx, sy, sz];
      const p = _onDome(r, a, 0.025); return [p[0], p[1], p[2], 0.1, a, 0.15, sx, sy, sz];
    });
    g.add(_inst(T.disc, T.mat.cheese, list1, 'cheeseBlobs'));
    const cubes = [[0.28, 1.5], [0.46, 3.0], [0.30, 4.8], [0.10, 0.4]].map(([r, a], i) => {
      const p = _onDome(r, a, 0.05); return [p[0], p[1], p[2], 0.2 * i, a, 0.3, 0.095, 0.07, 0.095];
    });
    g.add(_inst(T.box, T.mat.cheeseLight, cubes, 'cheeseCubes'));
  } else if (ing === 'sweet') {
    // 고구마 — 보라(자색고구마) · 주황(고구마) 큐브 토핑
    const purple = [[0.30, 0.4], [0.52, 1.8], [0.44, 3.2], [0.26, 4.4], [0.55, 5.5]].map(([r, a], i) => {
      const p = _onDome(r, a, 0.045); return [p[0], p[1], p[2], 0.3 * i, a, 0.2, 0.13, 0.085, 0.13];
    });
    const orange = [[0.38, 1.0], [0.50, 2.6], [0.30, 3.8], [0.46, 4.9]].map(([r, a], i) => {
      const p = _onDome(r, a, 0.045); return [p[0], p[1], p[2], 0.25 * i, a + 0.5, 0.15, 0.125, 0.08, 0.125];
    });
    g.add(_inst(T.box, T.mat.sweetP, purple, 'sweetPurple'));
    g.add(_inst(T.box, T.mat.sweetO, orange, 'sweetOrange'));
  } else if (ing === 'choco') {
    // v29: 초코 바나나 — 진한 다크 초코 글레이즈 풀 + 초코 덩어리 + 노란 바나나 슬라이스
    const pool = new THREE.Mesh(T.disc, T.mat.chocoGloss);
    pool.position.set(0, 1.0, 0); pool.scale.set(0.56, 0.09, 0.56); g.add(pool);
    const chunks = [[0.34, 0.6], [0.52, 1.9], [0.30, 3.1], [0.50, 4.3], [0.22, 5.3]].map(([r, a], i) => {
      const p = _onDome(r, a, 0.06); return [p[0], p[1] + 0.01, p[2], 0.3 * i, a, 0.2, 0.115, 0.085, 0.105];
    });
    g.add(_inst(T.box, T.mat.chocoDark, chunks, 'chocoChunks'));
    const slices = [[0.42, 0.2], [0.38, 2.4], [0.44, 4.6]].map(([r, a], i) => {
      const p = _onDome(r, a, 0.085); return [p[0], p[1], p[2], 0.04 + 0.16 * i, a, 0.05, 0.17, 0.035, 0.17];
    });
    g.add(_inst(T.disc, T.mat.banana, slices, 'bananaSlices'));
    const cores = [[0.42, 0.2], [0.38, 2.4], [0.44, 4.6]].map(([r, a]) => {
      const p = _onDome(r, a, 0.105); return [p[0], p[1], p[2], 0, 0, 0, 0.07, 0.022, 0.07];
    });
    g.add(_inst(T.disc, T.mat.bananaCore, cores, 'bananaCores'));
  } else if (ing === 'icecream') {
    // v29: 아이스크림 — 하얀 스쿱(구운 호떡 위에 올라간다) + 알록달록 스프링클 + 체리
    const scoop = new THREE.Mesh(T.sphere, T.mat.scoop);
    scoop.position.set(0, 1.30, 0); scoop.scale.set(0.58, 0.46, 0.58); g.add(scoop);
    const scoopRim = new THREE.Mesh(T.sphere, T.mat.scoop);
    scoopRim.position.set(0.30, 1.12, 0.12); scoopRim.scale.set(0.30, 0.24, 0.30); g.add(scoopRim);
    const spA = [[0.10, 0.3, 1.58], [0.36, 1.7, 1.40], [0.18, 3.6, 1.52], [0.44, 4.9, 1.28]].map(([r, a, y], i) => {
      const p = _onDome(r, a, 0); return [p[0] * 0.86, y + Math.sin(i) * 0.01, p[2] * 0.86, 0.4 * i, a, 0.5, 0.075, 0.028, 0.028];
    });
    const spB = [[0.22, 1.0, 1.52], [0.40, 2.7, 1.34], [0.12, 4.2, 1.56], [0.46, 0.1, 1.26]].map(([r, a, y], i) => {
      const p = _onDome(r, a, 0); return [p[0] * 0.86, y, p[2] * 0.86, 0.5 * i, a, 0.3, 0.075, 0.028, 0.028];
    });
    const spC = [[0.30, 2.1, 1.46], [0.16, 5.2, 1.55], [0.38, 3.3, 1.36]].map(([r, a, y], i) => {
      const p = _onDome(r, a, 0); return [p[0] * 0.86, y, p[2] * 0.86, 0.3 * i, a, 0.2, 0.075, 0.028, 0.028];
    });
    g.add(_inst(T.box, T.mat.sprinkleA, spA, 'sprinkleA'));
    g.add(_inst(T.box, T.mat.sprinkleB, spB, 'sprinkleB'));
    g.add(_inst(T.box, T.mat.sprinkleC, spC, 'sprinkleC'));
    const cherry = new THREE.Mesh(T.sphere, T.mat.cherry);
    cherry.position.set(0, 1.74, 0); cherry.scale.set(0.15, 0.15, 0.15); g.add(cherry);
    const stem = new THREE.Mesh(T.box, T.mat.chocoDark);
    stem.position.set(0.03, 1.88, 0); stem.scale.set(0.03, 0.14, 0.03); stem.rotation.z = -0.4; g.add(stem);
  } else if (ing === 'cinna') {
    // v31: ✨ 시나몬 토핑 — 철판·쟁반 호떡 윗면에 얹히는 갈색 시나몬 가루 언덕 + 알갱이 (단위 돔 좌표 · 호떡 메시와 같은 타원으로 스케일)
    const dustMat = topCache().mat.cinnaDust || (topCache().mat.cinnaDust = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.9, emissive: 0x2a1608, emissiveIntensity: 0.5 }));
    const seedA = topCache().mat.cinnaSeedA || (topCache().mat.cinnaSeedA = new THREE.MeshStandardMaterial({ color: 0x6f4520, roughness: 0.92 }));
    const seedB = topCache().mat.cinnaSeedB || (topCache().mat.cinnaSeedB = new THREE.MeshStandardMaterial({ color: 0xc98a45, roughness: 0.92 }));
    const mound = new THREE.Mesh(T.disc, dustMat);
    mound.position.set(0, 0.975, 0); mound.scale.set(0.66, 0.085, 0.60); g.add(mound);
    const seeds1 = [[0.42, 0.4], [0.34, 2.1], [0.46, 3.5], [0.30, 4.9], [0.10, 1.2]].map(([r, a]) => _onDome(r, a, 0.06));
    const seeds2 = [[0.24, 0.9], [0.40, 2.8], [0.20, 3.9], [0.38, 5.6], [0.06, 3.0]].map(([r, a]) => _onDome(r, a, 0.065));
    g.add(_inst(T.sphere, seedA, seeds1.map((p) => [p[0], p[1], p[2], 0, 0, 0, 0.075, 0.05, 0.075]), 'cinnaSeedsA'));
    g.add(_inst(T.sphere, seedB, seeds2.map((p) => [p[0], p[1], p[2], 0, 0, 0, 0.06, 0.045, 0.06]), 'cinnaSeedsB'));
  } else if (ing === 'extraHoney') {
    // v32: 🍯 꿀+ 토핑 — 기본 꿀 토핑보다 넓고 진한 호박빛 시럽 웅덩이 + 반짝이는 꿀 방울 (단위 돔 좌표)
    const hpMat = topCache().mat.honeyPlus || (topCache().mat.honeyPlus = new THREE.MeshStandardMaterial({ color: 0xffc21f, roughness: 0.08, metalness: 0.08, emissive: 0x9a5a00, emissiveIntensity: 1.15 }));
    const hpGlow = topCache().mat.honeyPlusGlow || (topCache().mat.honeyPlusGlow = new THREE.MeshStandardMaterial({ color: 0xffe88a, roughness: 0.12, emissive: 0x8a6400, emissiveIntensity: 1.0 }));
    const pool = new THREE.Mesh(T.disc, hpMat);
    pool.position.set(0, 1.0, 0); pool.scale.set(0.62, 0.09, 0.58); g.add(pool);
    const dr = [[0.50, 0.3], [0.56, 1.5], [0.52, 2.7], [0.48, 3.8], [0.54, 5.0]].map(([r, a], i) => {
      const p = _onDome(r, a, 0.03); return [p[0], p[1], p[2], 0, a, 0, 0.11 + (i % 2) * 0.03, 0.06, 0.11 + (i % 2) * 0.03];
    });
    g.add(_inst(T.sphere, hpMat, dr, 'honeyPlusDrops'));
    const gl = [[0.18, 0.5], [0.30, 2.4], [0.22, 4.4]].map(([r, a]) => { const p = _onDome(r, a, 0.075); return [p[0], p[1], p[2], 0, a, 0, 0.08, 0.035, 0.08]; });
    g.add(_inst(T.sphere, hpGlow, gl, 'honeyPlusGlow'));
  }
  return g;
}
function addGlowSprite(parent, tex, color, size, x, y, z, opacity) {
  const mat = new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity: opacity !== undefined ? opacity : 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
  const s = new THREE.Sprite(mat); s.scale.set(size, size, 1); s.position.set(x, y, z);
  parent.add(s); return s;
}

// =============================================================
// 3D 손님 (타입별 패딩·목도리·모자 색 구분)
// =============================================================
// buildWorld 가 만든 공유 접지 그림자 텍스처 (makeCustomer 에서 사용)
let W_BLOB_TEX = null;

// =============================================================
// v13: 3D 리얼 휴머노이드 캐릭터 라이브러리 (CC0 Quaternius 'Ultimate Animated Character' GLB)
//   · 실사람 비율 스킨드 메시 + 32본 골격 + AnimationMixer 골격 애니메이션(Idle·Walk·PickUp·Victory·Walk_Carry)
//   · assets/models/*.glb (meshopt 압축) + vendor/GLTFLoader·SkeletonUtils·meshopt_decoder 로컬 번들 — 외부 CDN 없음
//   · GLB 는 비동기 로드: 로드 전 1~2프레임·로드 실패·헤드리스에서는 절차적 폴백(makeCustomerProc·makeStaffProc)이 버틴다
// =============================================================
export const CHAR_URLS = {
  staff: './assets/models/chef_male.glb',
  male: './assets/models/suit_male.glb',
  female: './assets/models/suit_female.glb',
};
export const CHAR_HEIGHT = { male: 1.52, female: 1.48, staff: 1.42, kid: 1.12 };   // 목표 키(머리끝, m) — 창문 구도(쟁반·상단 창틀) 안에 들어오는 연출 비율
const COAT_SPLIT_Y = { male: -0.3175, female: -0.2885 };           // suit_* Black(재킷+바지) 분할 높이 — 바인드 포즈 모델 좌표
const CHAR_FACE_Z = { male: 0.25, female: 0.309, staff: 0.283 };    // 눈(Face) 앞면 z — 모델 좌표(스케일 1)
const CHAR_FIST_REST = [-0.713, 1.052, -0.044];                     // 휴식 자세 오른손(FistR) — 모델 좌표
export const CHAR = { ready: false, loading: false, error: null, version: 0, loadedAt: 0, models: {}, _promise: null };

function splitCoatPants(geo, threshold) {
  const pos = geo.attributes.position, idx = geo.index;
  if (!pos || !idx) return false;
  const v = new THREE.Vector3();
  const n = Math.floor(idx.count / 3);
  const cls = new Uint8Array(n);
  for (let t = 0; t < n; t++) {
    let y = 0;
    for (let k = 0; k < 3; k++) { v.fromBufferAttribute(pos, idx.getX(t * 3 + k)); y += v.y; }
    cls[t] = (y / 3) > threshold ? 0 : 1;      // 0 = 재킷(위) · 1 = 바지(아래)
  }
  geo.clearGroups();
  let start = 0;
  for (let t = 1; t <= n; t++) {
    if (t === n || cls[t] !== cls[start]) { geo.addGroup(start * 3, (t - start) * 3, cls[start]); start = t; }
  }
  return true;
}

// Idle 자세에서 스킨드 정점을 직접 변형해 높이 측정 (모델 정규화 상수 검증용)
function skinnedPosedBox(root, clip, t) {
  const mx = new THREE.AnimationMixer(root);
  let act = null;
  if (clip) { act = mx.clipAction(clip); act.play(); mx.setTime(t || 0.6); mx.update(0); }
  root.updateMatrixWorld(true);
  const box = new THREE.Box3(); const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 3) {
      v.fromBufferAttribute(pos, i); o.applyBoneTransform(i, v); v.applyMatrix4(o.matrixWorld); box.expandByPoint(v);
    }
  });
  if (act) { act.stop(); mx.uncacheRoot(root); }
  return box;
}

function prepModel(key, gltf) {
  const clips = {}; const clipList = [];
  for (const c of (gltf.animations || [])) { const nm = String(c.name || '').split('|').pop(); clips[nm] = c; clipList.push(nm); }
  const mats = {}; const bones = []; let tris = 0;
  gltf.scene.traverse((o) => {
    if (o.isBone) bones.push(o.name);
    if (o.isSkinnedMesh) {
      const nm = (o.material && o.material.name) || '';
      o.userData.matName = nm;
      mats[nm] = o.material;
      o.frustumCulled = false;
      const g = o.geometry;
      if (g) {
        g.userData.shared = true;                       // 템플릿과 공유 — 인스턴스 해제 때 dispose 하지 않는다
        if (g.index) tris += g.index.count / 3;
        if (nm === 'Black' && COAT_SPLIT_Y[key] !== undefined) splitCoatPants(g, COAT_SPLIT_Y[key]);
      }
    }
  });
  const probe = SkeletonUtils.clone(gltf.scene);
  probe.traverse((o) => { if (o.isSkinnedMesh) o.frustumCulled = false; });
  const box = skinnedPosedBox(probe, clips.Idle, 0.6);
  const nominalH = Math.max(0.5, box.max.y - box.min.y);
  return { key, scene: gltf.scene, clips, clipList, mats, tris: Math.round(tris), bones, nominalH };
}

export function loadCharacters() {
  if (CHAR._promise) return CHAR._promise;
  CHAR.loading = true;
  let loader;
  try { loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder); } catch (e) { loader = new GLTFLoader(); }
  const keys = Object.keys(CHAR_URLS);
  CHAR._promise = Promise.all(keys.map((key) => new Promise((res, rej) => {
    loader.load(CHAR_URLS[key], (gltf) => {
      try { CHAR.models[key] = prepModel(key, gltf); res(CHAR.models[key]); } catch (err) { rej(err); }
    }, undefined, (err) => rej((err && err.message) || err || ('load error ' + key)));
  }))).then(() => {
    CHAR.ready = true; CHAR.loading = false; CHAR.error = null; CHAR.version++;
    CHAR.loadedAt = (typeof performance !== 'undefined' ? Math.round(performance.now()) : Date.now());
    return CHAR;
  }).catch((err) => {
    CHAR.loading = false; CHAR.error = String((err && err.message) || err);
    if (typeof console !== 'undefined') console.warn('[characters] GLB 로드 실패 — 절차적 폴백 모델 유지:', CHAR.error);
    return CHAR;
  });
  return CHAR._promise;
}

export function charStatus() {
  const models = {};
  for (const k of Object.keys(CHAR.models)) {
    const m = CHAR.models[k];
    models[k] = { loaded: true, clips: m.clipList.slice(), tris: m.tris, bones: m.bones.length, nominalH: +m.nominalH.toFixed(3), height: CHAR_HEIGHT[k] || 0, url: CHAR_URLS[k] };
  }
  return { ready: CHAR.ready, loading: CHAR.loading, error: CHAR.error, version: CHAR.version, loadedAt: CHAR.loadedAt, models, urls: Object.assign({}, CHAR_URLS) };
}

// ---- 캐릭터 머티리얼(복제) — GLB 원본 컬러/알파를 덮어쓰고 타입 팔레트로 입힌다 ----
function makeCharMat(src, colorHex, o) {
  o = o || {};
  const m = (src && src.clone) ? src.clone() : new THREE.MeshStandardMaterial();
  m.name = (src && src.name) || '';
  m.color.setHex(colorHex);
  m.map = null; m.alphaMap = null; m.emissiveMap = null; m.normalMap = null; m.roughnessMap = null; m.metalnessMap = null; m.aoMap = null; m.lightMap = null;
  m.transparent = false; m.opacity = 1; m.alphaTest = 0; m.depthWrite = true; m.side = THREE.FrontSide;
  m.roughness = o.rough !== undefined ? o.rough : 0.82;
  m.metalness = o.metal !== undefined ? o.metal : 0;
  m.emissive = new THREE.Color(o.emissive !== undefined ? o.emissive : 0x000000);
  m.emissiveIntensity = o.emissiveIntensity !== undefined ? o.emissiveIntensity : 1;
  m.needsUpdate = true;
  return m;
}

const CUST_MAT_DEF = {
  Skin: (st) => [st.skin, { rough: 0.78 }],
  Face: (st) => [st.brow !== undefined ? st.brow : 0x2a1810, { rough: 0.45 }],
  Hair: (st) => [st.hair !== undefined ? st.hair : 0x2a1c12, { rough: 0.86 }],
  Shirt: (st) => [st.coat2, { rough: 0.84 }],
  Details: (st) => [st.accent !== undefined ? st.accent : st.scarf, { rough: 0.72 }],
  Belt: (st) => [st.belt !== undefined ? st.belt : 0x2a2118, { rough: 0.7 }],
  Clothes: (st) => [st.coat, { rough: 0.84 }],
  DarkClothes: (st) => [st.pants, { rough: 0.88 }],
  Band: (st) => [st.scarf, { rough: 0.82 }],
  Hat: (st) => [st.hat, { rough: 0.86 }],
};

function applyCustomerMaterials(root, M, st) {
  const colors = {};
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const nm = o.userData.matName || (o.material && o.material.name) || '';
    const src = M.mats[nm] || o.material;
    if (nm === 'Black') {
      const coatM = makeCharMat(src, st.coat, { rough: 0.84 });
      const pantsM = makeCharMat(src, st.pants, { rough: 0.88 });
      o.material = [coatM, pantsM];
      colors.coat = '#' + coatM.color.getHexString(); colors.pants = '#' + pantsM.color.getHexString();
      return;
    }
    const def = CUST_MAT_DEF[nm];
    const arr = def ? def(st) : [0x888888, {}];
    const m = makeCharMat(src, arr[0], arr[1]);
    if (nm !== 'Face') m.emissive.copy(m.color).multiplyScalar(nm === 'Skin' ? 0.17 : 0.08);
    o.material = m;
    colors[nm] = '#' + m.color.getHexString();
  });
  return colors;
}

const _BONE_WANT = ['Head', 'Neck', 'Torso', 'Abdomen', 'Hips', 'ShoulderL', 'ShoulderR', 'UpperArmL', 'UpperArmR', 'LowerArmL', 'LowerArmR', 'FistL', 'FistR', 'UpperLegL', 'UpperLegR', 'LowerLegL', 'LowerLegR'];
function findBones(root) {
  const b = {};
  root.traverse((o) => { if (o.isBone && _BONE_WANT.indexOf(o.name) >= 0) b[o.name] = o; });
  return { head: b.Head, neck: b.Neck, torso: b.Torso, abdomen: b.Abdomen, hips: b.Hips, shoulderL: b.ShoulderL, shoulderR: b.ShoulderR,
    armL: b.UpperArmL, armR: b.UpperArmR, lowerArmL: b.LowerArmL, lowerArmR: b.LowerArmR, fistL: b.FistL, fistR: b.FistR,
    legL: b.UpperLegL, legR: b.UpperLegR, lowerLegL: b.LowerLegL, lowerLegR: b.LowerLegR, raw: b };
}

// 본에 소품 부착 — (x,y,z) 는 휴식 자세 캐릭터 공간의 절대 위치(m). 소품 지오메트리는 월드 m 단위로 저작.
const _abPos = new THREE.Vector3(), _abQ = new THREE.Quaternion(), _abRq = new THREE.Quaternion(), _abSc = new THREE.Vector3();
function attachToBone(root, bone, obj, x, y, z) {
  if (!bone || !obj) return obj;
  root.updateMatrixWorld(true);
  bone.getWorldQuaternion(_abQ);
  root.getWorldQuaternion(_abRq);
  obj.quaternion.copy(_abQ).invert().multiply(_abRq);
  bone.getWorldScale(_abSc);
  obj.scale.setScalar(1 / (_abSc.x || 1));
  bone.getWorldPosition(_abPos);
  _abPos.set(x, y, z);
  bone.worldToLocal(_abPos);
  obj.position.copy(_abPos);
  bone.add(obj);
  return obj;
}

// ---- 소품 빌더 (로컬 원점 = 부착점, 월드 m 단위) ----
function accBeanie(S, st) {
  const g = new THREE.Group();
  const r = 0.335 * S;
  const mat = std(st.hat, { rough: 0.92 });
  g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), mat));
  const brim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.93, 0.05 * S, 8, 18), std(st.hat !== undefined ? st.hat : 0x28465e, { rough: 0.92 }));
  brim.rotation.x = Math.PI / 2; brim.position.y = 0.015 * S; brim.scale.z = 1.08; g.add(brim);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.075 * S, 10, 8), std(0xf6f0e2, { rough: 0.92 }));
  pom.position.y = r + 0.035 * S; g.add(pom);
  g.userData.kind = 'beanie';
  return g;
}
function accFedora(S, st) {
  const g = new THREE.Group();
  const mat = std(st.hat, { rough: 0.85 });
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.42 * S, 0.44 * S, 0.03 * S, 18), mat));
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.25 * S, 0.28 * S, 0.22 * S, 16), mat); crown.position.y = 0.125 * S; g.add(crown);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.283 * S, 0.287 * S, 0.055 * S, 16), std(st.scarf, { rough: 0.8 })); band.position.y = 0.05 * S; g.add(band);
  g.userData.kind = 'fedora';
  return g;
}
function accGlasses(S) {
  const g = new THREE.Group();
  const mat = std(0x1b1b22, { rough: 0.3, metal: 0.5 });
  for (const sx of [-1, 1]) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.072 * S, 0.012 * S, 6, 14), mat); t.position.set(sx * 0.105 * S, 0, 0); g.add(t); }
  g.add(mesh(new THREE.BoxGeometry(0.07 * S, 0.014 * S, 0.014 * S), mat, 0, 0, 0));
  g.userData.kind = 'glasses';
  return g;
}
function accScarf(S, st) {
  const g = new THREE.Group();
  const mat = std(st.scarf, { rough: 0.88 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.20 * S, 0.062 * S, 8, 18), mat); ring.rotation.x = Math.PI / 2; ring.scale.z = 0.95; g.add(ring);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.10 * S, 0.30 * S, 0.055 * S), mat); tail.position.set(0.13 * S, -0.18 * S, 0.17 * S); tail.rotation.z = 0.12; g.add(tail);
  g.userData.kind = 'scarf';
  return g;
}
function accBriefcase(S) {
  const g = new THREE.Group();
  const mat = std(0x5a3b22, { rough: 0.72 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.26 * S, 0.19 * S, 0.075 * S), mat); box.position.set(0.02 * S, -0.02 * S, 0); box.rotation.z = -0.10; g.add(box);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.05 * S, 0.013 * S, 6, 12, Math.PI), std(0x3a2614, { rough: 0.6 })); handle.position.y = 0.085 * S; g.add(handle);
  g.userData.kind = 'bag';
  return g;
}
function accMegaphone(S) {
  const g = new THREE.Group();
  const h = new THREE.Group(); h.rotation.set(-0.55, 0.30, -0.35);      // 가슴 앞에서 비스듬히 위로 든 확성기
  const mat = std(0xf2d24a, { rough: 0.45, metal: 0.15 });
  const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.105 * S, 0.038 * S, 0.24 * S, 12, 1, true), std(0xf2d24a, { rough: 0.45, metal: 0.15, side: THREE.DoubleSide }));
  horn.rotation.x = Math.PI / 2; horn.position.set(0, 0.02 * S, 0.13 * S); h.add(horn);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.105 * S, 0.012 * S, 6, 14), mat); rim.position.set(0, 0.02 * S, 0.25 * S); h.add(rim);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022 * S, 0.022 * S, 0.09 * S, 8), std(0x2b2f36, { rough: 0.5 })); grip.position.set(0, -0.02 * S, 0.0); h.add(grip);
  g.add(h);
  g.userData.kind = 'megaphone';
  return g;
}
function accPaperCup(S) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.046 * S, 0.036 * S, 0.105 * S, 10), std(0xf6ecd8, { rough: 0.8 })); body.position.set(0, 0.05 * S, 0.05 * S); g.add(body);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.048 * S, 0.044 * S, 0.036 * S, 10, 1, true), std(0xd2533a, { rough: 0.7, side: THREE.DoubleSide })); band.position.set(0, 0.062 * S, 0.05 * S); g.add(band);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.042 * S, 0.042 * S, 0.014 * S, 10), std(0xc98732, { rough: 0.8 })); top.position.set(0, 0.105 * S, 0.05 * S); g.add(top);
  if (SHOP_ART_TEX) {   // 내 그림 포장 라벨 (앞·뒤)
    for (const back of [0, Math.PI]) {
      const lab = new THREE.Mesh(new THREE.CylinderGeometry(0.050 * S, 0.044 * S, 0.068 * S, 12, 1, true, back - 0.75, 1.5), new THREE.MeshBasicMaterial({ map: SHOP_ART_TEX }));
      lab.position.set(0, 0.05 * S, 0.05 * S); g.add(lab);
    }
  }
  g.userData.kind = 'cup';
  return g;
}
function accChefHat(S) {
  const g = new THREE.Group();
  const mat = std(0xfbf7ee, { rough: 0.84 });
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.265 * S, 0.27 * S, 0.07 * S, 16), mat));
  const puffs = [[0, 0.10, 0, 0.13], [0.115, 0.085, 0, 0.095], [-0.115, 0.085, 0, 0.095], [0, 0.085, 0.09, 0.09], [0, 0.085, -0.09, 0.09]];
  for (const [px, py, pz, pr] of puffs) { const p = new THREE.Mesh(new THREE.SphereGeometry(pr * S, 12, 9), mat); p.position.set(px * S, py * S, pz * S); p.scale.y = 0.8; g.add(p); }
  g.userData.kind = 'chefhat';
  return g;
}
// v24: 👑 VIP 단골 왕관 — 머리 본 부착 소품
function accCrown(S) {
  const g = new THREE.Group();
  const gold = std(0xffd24a, { rough: 0.26, metal: 0.85, emissive: 0x6a4a00, emissiveIntensity: 0.9 });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.118 * S, 0.105 * S, 0.05 * S, 14, 1, true), std(0xffd24a, { rough: 0.26, metal: 0.85, emissive: 0x6a4a00, emissiveIntensity: 0.9, side: THREE.DoubleSide }));
  g.add(band);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.026 * S, 0.075 * S, 6), gold);
    spike.position.set(Math.cos(a) * 0.098 * S, 0.055 * S, Math.sin(a) * 0.098 * S);
    g.add(spike);
    const gem = new THREE.Mesh(new THREE.SphereGeometry(0.016 * S, 6, 5), basic(k % 2 ? 0xff4a5a : 0x6ad0ff));
    gem.position.set(Math.cos(a) * 0.105 * S, 0.012 * S, Math.sin(a) * 0.105 * S);
    g.add(gem);
  }
  g.userData.kind = 'crown';
  return g;
}
function accApron(S) {
  const g = new THREE.Group();
  const apronM = std(0xb5432e, { rough: 0.86 });
  const apron2M = std(0x7d2a1c, { rough: 0.9 });
  const bib = new THREE.Mesh(new THREE.BoxGeometry(0.30 * S, 0.36 * S, 0.03 * S), apronM); bib.position.set(0, 0.06 * S, 0.195 * S); g.add(bib);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.36 * S, 0.38 * S, 0.03 * S), apronM); skirt.position.set(0, -0.31 * S, 0.185 * S); g.add(skirt);
  const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.17 * S, 0.10 * S, 0.02 * S), apron2M); pocket.position.set(0, -0.01 * S, 0.215 * S); g.add(pocket);
  for (const sx of [-1, 1]) { const strap = new THREE.Mesh(new THREE.BoxGeometry(0.035 * S, 0.26 * S, 0.03 * S), apron2M); strap.position.set(sx * 0.105 * S, 0.32 * S, 0.17 * S); strap.rotation.x = -0.20; g.add(strap); }
  const waist = new THREE.Mesh(new THREE.TorusGeometry(0.255 * S, 0.022 * S, 6, 18), apron2M); waist.rotation.x = Math.PI / 2; waist.position.set(0, -0.16 * S, 0.0); waist.scale.z = 0.72; g.add(waist);
  g.userData.kind = 'apron';
  return g;
}

// ---- AnimationMixer 클립 전환 (크로스페이드) ----
export function setCharClip(ud, name, opt) {
  opt = opt || {};
  const a = ud && ud.actions && ud.actions[name];
  if (!a) return false;
  const fade = opt.fade !== undefined ? opt.fade : 0.2;
  const ts = opt.timeScale !== undefined ? opt.timeScale : 1;
  const once = !!opt.once;
  if (ud.current === a && !opt.restart) {
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    if (Math.abs(a.timeScale - ts) > 1e-3) a.setEffectiveTimeScale(ts);
    return false;
  }
  const prev = ud.current;
  a.reset();
  a.enabled = true;
  a.setEffectiveTimeScale(ts);
  a.setEffectiveWeight(1);
  a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
  a.clampWhenFinished = once;
  a.play();
  if (prev && prev !== a) {
    if (fade > 0) { try { a.crossFadeFrom(prev, fade, false); } catch (e) { prev.stop(); } }
    else prev.stop();
  }
  ud.current = a; ud.clip = name;
  return true;
}

// 캐릭터(루트) 좌표계 축 회전을 본에 가산 — AnimationMixer 갱신 뒤에 호출해야 유지된다
// (three r160 PropertyMixer 는 트랙 값이 지난 프레임과 같으면 setValue 를 건너뛰므로,
//  mixer.update 뒤 resetCleanBones 로 '클립 순수 포즈' 를 복원한 다음 가산하고 markDirtyBones 로 표시한다)
export const AX_X = new THREE.Vector3(1, 0, 0), AX_Y = new THREE.Vector3(0, 1, 0), AX_Z = new THREE.Vector3(0, 0, 1);
const _rbQ1 = new THREE.Quaternion(), _rbQ2 = new THREE.Quaternion(), _rbQ3 = new THREE.Quaternion(), _rbQ4 = new THREE.Quaternion();
export function trackBone(ud, bone) {
  if (!bone || !ud) return;
  if (!ud._clean) { ud._clean = new Map(); ud._dirty = new Map(); }
  if (!ud._clean.has(bone)) { ud._clean.set(bone, bone.quaternion.clone()); ud._dirty.set(bone, null); }
}
export function resetCleanBones(ud) {
  if (!ud || !ud._clean) return;
  for (const [bone, q] of ud._clean) {
    const cur = bone.quaternion, dirty = ud._dirty.get(bone);
    if (dirty === null || !cur.equals(dirty)) q.copy(cur);      // 믹서가 새 클립 값을 썼다
  }
  for (const [bone, q] of ud._clean) bone.quaternion.copy(q);   // 가산 전 클립 순수 포즈로 복원
}
export function markDirtyBones(ud) {
  if (!ud || !ud._clean) return;
  for (const [bone] of ud._clean) ud._dirty.set(bone, bone.quaternion.clone());
}
export function rotateBoneChar(ud, bone, axis, angle) {
  if (!bone || !angle || !ud || !ud.model) return;
  trackBone(ud, bone);
  ud.model.getWorldQuaternion(_rbQ1);        // 루트 월드 회전
  bone.parent.getWorldQuaternion(_rbQ2);     // 부모 월드 회전
  _rbQ2.premultiply(_rbQ1.invert());         // P = 루트 공간 기준 부모 회전
  _rbQ3.setFromAxisAngle(axis, angle);       // R (루트 공간)
  _rbQ4.copy(_rbQ2).invert();
  _rbQ3.premultiply(_rbQ4).multiply(_rbQ2);  // P⁻¹ · R · P
  bone.quaternion.premultiply(_rbQ3);
}

function tickKid(ud, clip, dt, ts) {
  const kd = ud.kidData;
  if (!kd) return;
  setCharClip(kd, clip, { fade: 0.2, timeScale: ts || 1 });
  kd.mixer.update(dt);
}

export function custModelKey(type, slot) {
  if (type === 'busy' || type === 'bomb') return 'male';
  if (type === 'gourmet' || type === 'group' || type === 'vip') return 'female';
  return ((slot || 0) % 2 === 1) ? 'female' : 'male';
}

// 손님 모델 진입점 — GLB 준비 전/실패 시 절차적 폴백, 준비 후에는 리얼 휴머노이드
// (GLB 로드 전·실패 시에는 아래 절차적 폴백 makeCustomerProc 이 대신 만들어진다)
export function makeCustomer(type, slot, seed, who) {
  if (who === 'dalia') return makeDaliaCustomer(type);
  const reg = who ? REGULARS[who] : null;   // 단골은 성별·나이·옷차림이 늘 같다
  const key = reg ? reg.key : custModelKey(type, slot);
  if (CHAR.ready && CHAR.models[key]) return makeCustomerGLB(type, slot, key, reg ? reg.seed : (seed === undefined ? (slot || 0) : seed), reg ? reg.age : undefined);
  return makeCustomerProc(type);
}

// 달리아TV 특별 손님 — 도형으로 만든 치비 피규어. 조리대에 가리지 않게 발판 위에 올려 세운다
const DALIA_SCALE = 1.0, DALIA_LIFT = 0.16;
function makeDaliaCustomer(type) {
  const g = new THREE.Group();
  const fig = makeDalia();
  fig.scale.setScalar(DALIA_SCALE); fig.position.y = DALIA_LIFT;
  g.add(fig);
  if (W_BLOB_TEX) {
    const sh = makeBlobShadow(W_BLOB_TEX, 0.62, 0.46, 0.5);
    sh.position.set(0, 0.012, 0.02); sh.userData.blob = true; g.add(sh);
  }
  g.userData = { kind: 'dalia', type, fig, parts: { cup: null }, shape: { height: +(1.55 * DALIA_SCALE + DALIA_LIFT).toFixed(3) } };
  return g;
}

// ---- 가게 꾸미기: 직접 그린 그림 (간판 · 포장 컵) ----
let SHOP_ART_TEX = null;
export function setShopArtImage(img) {
  if (SHOP_ART_TEX) { SHOP_ART_TEX.dispose(); SHOP_ART_TEX = null; }
  if (img) { SHOP_ART_TEX = new THREE.Texture(img); SHOP_ART_TEX.colorSpace = THREE.SRGBColorSpace; SHOP_ART_TEX.needsUpdate = true; }
}

// ---- 부품 병합: 여러 조각을 한 메쉬(정점색)로 → 그리기 호출 절약 ----
function mergeParts(group, rough) {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert(), geos = [], olds = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(inv.clone().multiply(o.matrixWorld));
    g.deleteAttribute('uv');
    const n = g.attributes.position.count, col = new Float32Array(n * 3), c = o.material.color;
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geos.push(g); olds.push(o);
  });
  if (!geos.length) return group;
  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  if (!merged) return group;
  olds.forEach((o) => { o.geometry.dispose(); o.material.dispose(); o.parent.remove(o); });
  group.children.slice().forEach((c) => group.remove(c));
  const m = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough === undefined ? 0.75 : rough, side: THREE.DoubleSide, emissive: 0x0c0806 }));
  group.add(m);
  return group;
}
function part(g, geo, color, x, y, z, sx, sy, sz, rx, ry, rz) {
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color }));
  m.position.set(x, y, z); m.scale.set(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz);
  m.rotation.set(rx || 0, ry || 0, rz || 0); g.add(m); return m;
}
const _ball = () => new THREE.SphereGeometry(1, 12, 9);

// 부드러운 음영 — 같은 위치 정점의 법선을 평균(모델 지오메트리당 1회)
function smoothCharacter(root) {
  root.traverse((o) => { if (o.isSkinnedMesh && (Array.isArray(o.material) || /Skin/.test(o.material.name))) smoothNormals(o.geometry); });
}
function smoothNormals(geo) {
  if (geo.userData.smoothed) return; geo.userData.smoothed = true;
  geo.computeVertexNormals();
  const p = geo.attributes.position, n = geo.attributes.normal, sum = new Map(), keys = [];
  for (let i = 0; i < p.count; i++) {
    const k = p.getX(i) + ',' + p.getY(i) + ',' + p.getZ(i); keys.push(k);
    const v = sum.get(k) || new THREE.Vector3(); v.x += n.getX(i); v.y += n.getY(i); v.z += n.getZ(i); sum.set(k, v);
  }
  const out = new Float32Array(p.count * 3), t = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { t.copy(sum.get(keys[i])).normalize(); out.set([t.x, t.y, t.z], i * 3); }
  geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}

// 모자 쓴 손님: 모자 높이 위의 머리카락 삼각형을 뺀 지오메트리 (모델·높이별 1회 생성 후 공유)
const _trimmed = new Map();
function trimHair(root, S, maxY) {
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isSkinnedMesh || Array.isArray(o.material) || o.material.name !== 'Hair') return;
    const src = o.geometry, key = src.uuid + ':' + maxY;
    let geo = _trimmed.get(key);
    if (!geo) {
      o.skeleton.update();
      const idx = src.index ? src.index.array : null, n = idx ? idx.length : src.attributes.position.count, keep = [];
      const high = (i) => { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); return v.y / S > maxY; };
      for (let t = 0; t < n; t += 3) {
        const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2;
        if (!high(a) && !high(b) && !high(c)) keep.push(a, b, c);
      }
      geo = src.clone(); geo.setIndex(keep); geo.userData.shared = true;
      _trimmed.set(key, geo);
    }
    o.geometry = geo;
  });
}

// 눈·코·입·볼 (+ 어르신 주름·콧수염). 원점 = 두 눈 사이 얼굴 앞면
function accFace(S, look) {
  const g = new THREE.Group(), u = S / 0.825, senior = look && look.age === 'senior';
  for (const sx of [-1, 1]) {
    part(g, _ball(), 0x24140c, sx * 0.116 * u, 0, 0.004 * u, 0.025 * u, (senior ? 0.022 : 0.033) * u, 0.012 * u);
    part(g, _ball(), 0xffffff, (sx * 0.116 + 0.008) * u, 0.012 * u, 0.017 * u, 0.007 * u, 0.007 * u, 0.004 * u);
    part(g, _ball(), 0xe08670, sx * 0.14 * u, -0.063 * u, -0.014 * u, 0.033 * u, 0.017 * u, 0.008 * u);
    if (senior) part(g, new THREE.TorusGeometry(0.03, 0.003, 4, 8, Math.PI * 0.6), 0x9a6448, sx * 0.116 * u, -0.01 * u, 0, u, u, u, 0, 0, Math.PI * 1.2);
  }
  part(g, _ball(), 0xdd9e76, 0, -0.04 * u, 0.002 * u, 0.022 * u, 0.028 * u, 0.024 * u);
  part(g, new THREE.TorusGeometry(0.042, 0.007, 6, 14, Math.PI * 0.75), 0x8a3228, 0, -0.07 * u, 0.002 * u, u, 0.8 * u, u, 0, 0, Math.PI * 1.125);
  if (look && look.mustache) for (const sx of [-1, 1]) part(g, _ball(), look.st.hair, sx * 0.028 * u, -0.07 * u, 0.016 * u, 0.038 * u, 0.014 * u, 0.012 * u, 0, 0, sx * -0.25);
  g.userData.kind = 'face';
  return mergeParts(g, 0.5);
}
function accCap(S, st) {
  const g = new THREE.Group(), r = 0.34 * S;
  part(g, new THREE.SphereGeometry(r, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), st.hat, 0, 0, 0, 1, 0.9, 1.14);
  part(g, new THREE.CylinderGeometry(0.19 * S, 0.19 * S, 0.028 * S, 16), st.scarf, 0, 0.01 * S, r * 1.08, 1.25, 1, 1);
  part(g, _ball(), st.scarf, 0, r * 0.9, 0, 0.035 * S, 0.025 * S, 0.035 * S);
  g.userData.kind = 'cap';
  return g;
}
function accFlatcap(S, st) {
  const g = new THREE.Group();
  part(g, _ball(), st.hat, 0, 0.04 * S, 0, 0.36 * S, 0.15 * S, 0.39 * S);
  part(g, new THREE.CylinderGeometry(0.17 * S, 0.17 * S, 0.035 * S, 14), st.hat, 0, -0.005 * S, 0.34 * S, 1.3, 1, 0.8);
  g.userData.kind = 'flatcap';
  return g;
}
function accEarmuffs(S, st) {   // 원점 = 귀 높이 머리 중심
  const g = new THREE.Group();
  for (const sx of [-1, 1]) part(g, _ball(), st.scarf, sx * 0.345 * S, 0, 0, 0.075 * S, 0.12 * S, 0.12 * S);
  part(g, new THREE.TorusGeometry(0.35 * S, 0.024 * S, 6, 24, Math.PI), st.hat, 0, 0, 0, 1, 1.12, 1);
  g.userData.kind = 'earmuffs';
  return g;
}
function accHairdo(S, look) {   // 원점 = 귀 높이 머리 중심
  const g = new THREE.Group(), c = look.st.hair;
  const bare = look.st.hatType === 'hair';
  if (look.hairdo === 'bun') part(g, _ball(), c, 0, (bare ? 0.36 : 0.05) * S, -0.30 * S, 0.15 * S, 0.13 * S, 0.14 * S);
  if (look.hairdo === 'pigtails') for (const sx of [-1, 1]) {
    part(g, _ball(), c, sx * 0.39 * S, -0.10 * S, -0.02 * S, 0.11 * S, 0.17 * S, 0.11 * S, 0, 0, sx * 0.35);
    part(g, _ball(), look.st.scarf, sx * 0.34 * S, 0.04 * S, 0, 0.045 * S, 0.045 * S, 0.045 * S);
  }
  g.userData.kind = 'hairdo';
  return g;
}
function accTop(S, look) {   // 원점 = 가슴 (y 0.95·S)
  const g = new THREE.Group(), st = look.st;
  if (look.top === 'padded') {
    for (let k = 0; k < 3; k++) part(g, new THREE.TorusGeometry((0.19 + k * 0.01) * S, 0.058 * S, 8, 22), k % 2 ? st.coat2 : st.coat, 0, (0.07 - k * 0.12) * S, 0, 1.04, 0.86, 1, Math.PI / 2);
    part(g, new THREE.BoxGeometry(0.018 * S, 0.34 * S, 0.02 * S), 0xd8d2c4, 0, -0.05 * S, 0.232 * S);
  } else if (look.top === 'hoodie') {
    part(g, new THREE.TorusGeometry(0.21 * S, 0.09 * S, 8, 20), st.coat2, 0, 0.14 * S, -0.09 * S, 1.15, 1, 1, Math.PI / 2.4);
    for (const sx of [-1, 1]) part(g, new THREE.CylinderGeometry(0.009 * S, 0.009 * S, 0.2 * S, 6), 0xf0e8d8, sx * 0.055 * S, -0.04 * S, 0.215 * S);
    part(g, new THREE.BoxGeometry(0.24 * S, 0.11 * S, 0.03 * S), st.coat2, 0, -0.22 * S, 0.19 * S);
  } else if (look.top === 'coat') {
    for (let k = 0; k < 3; k++) part(g, _ball(), 0xe8d8b0, 0.05 * S, (0.02 - k * 0.11) * S, 0.205 * S, 0.026 * S, 0.026 * S, 0.014 * S);
    for (const sx of [-1, 1]) part(g, new THREE.BoxGeometry(0.075 * S, 0.19 * S, 0.02 * S), st.coat2, sx * 0.09 * S, 0.06 * S, 0.19 * S, 1, 1, 1, 0, 0, sx * 0.45);
  }
  g.userData.kind = 'top';
  return g;
}
function accBackpack(S, look) {   // 어깨끈 + 뒤 가방
  const g = new THREE.Group(), c = look.st.scarf;
  part(g, new THREE.BoxGeometry(0.42 * S, 0.40 * S, 0.18 * S), c, 0, -0.03 * S, -0.27 * S);
  for (const sx of [-1, 1]) part(g, new THREE.BoxGeometry(0.052 * S, 0.40 * S, 0.035 * S), c, sx * 0.17 * S, -0.02 * S, 0.215 * S, 1, 1, 1, -0.12, 0, sx * 0.08);
  g.userData.kind = 'backpack';
  return g;
}

// 손님 GLB 한 명 — 타입별 외투/바지/피부/머리색 + 겨울 소품(본 부착) + AnimationMixer
function makeCustomerGLB(type, slot, key, seed, fixedAge) {
  const look = pickLook(type, key, seed, CUST_STYLE[type] || CUST_STYLE.normal, fixedAge);
  const st = look.st;
  if (look.age === 'senior') st.brow = 0x8a847c;
  const M = CHAR.models[key];
  const g = new THREE.Group();
  const S = CHAR_HEIGHT[key] * look.heightK / M.nominalH;
  const root = SkeletonUtils.clone(M.scene);
  root.traverse((o) => { if (o.isSkinnedMesh) o.frustumCulled = false; });
  const colors = applyCustomerMaterials(root, M, st);
  root.scale.setScalar(S);
  g.add(root);
  root.updateMatrixWorld(true);
  const B = findBones(root);
  smoothCharacter(root);
  const parts = Object.assign({ model: root, skinned: [], cup: null, shadow: null, kid: null }, B);
  root.traverse((o) => { if (o.isSkinnedMesh) parts.skinned.push(o); });
  const fz = (CHAR_FACE_Z[key] || 0.25) * S;

  // 얼굴 · 머리모양 · 옷차림 (본에 부착)
  parts.face = accFace(S, look);
  attachToBone(root, B.head, parts.face, 0, 1.416 * S, fz);
  if (look.hairdo === 'bun' || look.hairdo === 'pigtails') {
    parts.hairdo = mergeParts(accHairdo(S, look));
    attachToBone(root, B.head, parts.hairdo, 0, 1.40 * S, 0);
  }
  if (look.top !== 'suit') {
    parts.top = mergeParts(accTop(S, look));
    attachToBone(root, B.torso, parts.top, 0, 0.95 * S, 0);
  }
  if (look.backpack) {
    parts.backpack = mergeParts(accBackpack(S, look));
    attachToBone(root, B.torso, parts.backpack, 0, 0.95 * S, 0);
  }

  // 겨울 소품 — 각각 실제 본(머리·목·오른손)에 부착해 골격을 따라 움직인다
  const brimY = { beanie: 1.54, cap: 1.55, flatcap: 1.55 }[st.hatType];
  if (brimY) trimHair(root, S, brimY);
  if (st.hatType === 'beanie') {
    parts.hat = accBeanie(S, st);
    mergeParts(parts.hat);
    parts.hat.children.forEach((m) => m.geometry && m.geometry.scale(1.07, 1.07, 1.22));
    attachToBone(root, B.head, parts.hat, 0, 1.575 * S, 0.01 * S);
  } else if (st.hatType === 'cap' || st.hatType === 'flatcap') {
    parts.hat = mergeParts(st.hatType === 'cap' ? accCap(S, st) : accFlatcap(S, st));
    attachToBone(root, B.head, parts.hat, 0, 1.60 * S, 0);
  } else if (st.hatType === 'earmuffs') {
    parts.hat = mergeParts(accEarmuffs(S, st));
    attachToBone(root, B.head, parts.hat, 0, 1.42 * S, 0);
  } else if (st.hatType === 'fedora') {
    parts.hat = mergeParts(accFedora(S, st));
    attachToBone(root, B.head, parts.hat, 0, 1.62 * S, 0.01 * S);
  } else if (st.hatType === 'crown') {
    // v24: VIP 단골 — 황금 왕관 (머리 본에 부착)
    parts.hat = accCrown(S);
    attachToBone(root, B.head, parts.hat, 0, 1.66 * S, 0.01 * S);
  }
  if (look.glasses) {
    parts.glasses = mergeParts(accGlasses(S), 0.35);
    attachToBone(root, B.head, parts.glasses, 0, 1.418 * S, fz + 0.032);
  }
  parts.scarf = mergeParts(accScarf(S, st));
  attachToBone(root, B.neck, parts.scarf, 0, 1.15 * S, 0.015 * S);
  if (type === 'busy') {
    // 바쁜 직장인 — 옆구리에 낀 서류가방 (창문 위로 보이는 높이 · Torso 본에 부착)
    parts.bag = accBriefcase(S);
    attachToBone(root, B.torso, parts.bag, -0.33 * S, 1.0 * S, -0.01 * S);
  }
  if (type === 'bomb') {
    // 단체 폭탄 — 가슴 앞으로 치켜든 확성기 (Torso 본에 부착)
    parts.megaphone = accMegaphone(S);
    attachToBone(root, B.torso, parts.megaphone, 0.27 * S, 1.02 * S, 0.14 * S);
  }
  // 종이컵 — 서빙 받은 뒤 오른손에 들고 호호 분다 (평소 숨김)
  parts.cup = accPaperCup(S);
  attachToBone(root, B.fistR, parts.cup, CHAR_FIST_REST[0] * S, CHAR_FIST_REST[1] * S, CHAR_FIST_REST[2] * S);
  parts.cup.visible = false;

  // 단체 — 실제 비율의 작은 동반자(아이) 클론
  let kidData = null;
  if (type === 'group') {
    const kKey = key === 'male' ? 'female' : 'male';
    const KM = CHAR.models[kKey];
    const KS = CHAR_HEIGHT.kid / KM.nominalH;
    const kroot = SkeletonUtils.clone(KM.scene);
    kroot.traverse((o) => { if (o.isSkinnedMesh) o.frustumCulled = false; });
    const kst = Object.assign({}, st, { coat: 0x6a8f5a, coat2: 0xe0c060, pants: 0x2a3142, hat: 0x39533f, hair: 0x3a2614, scarf: 0xe0c060 });
    applyCustomerMaterials(kroot, KM, kst);
    kroot.scale.setScalar(KS);
    kroot.position.set(0.40, 0, -0.02);
    const kw = new THREE.Group(); kw.add(kroot);
    g.add(kw);
    kroot.updateMatrixWorld(true);
    const KB = findBones(kroot);
    const khat = accBeanie(KS, kst);
    attachToBone(kroot, KB.head, khat, 0, 1.575 * KS, 0.01 * KS);
    smoothCharacter(kroot);
    attachToBone(kroot, KB.head, accFace(KS, null), 0, 1.416 * KS, (CHAR_FACE_Z[kKey] || 0.25) * KS);
    const kscarf = accScarf(KS, kst);
    attachToBone(kroot, KB.neck, kscarf, 0, 1.15 * KS, 0.015 * KS);
    const kmixer = new THREE.AnimationMixer(kroot);
    const kactions = {};
    for (const nm of KM.clipList) kactions[nm] = kmixer.clipAction(KM.clips[nm]);
    if (kactions.Idle) kactions.Idle.play();
    kidData = { kind: 'glb-kid', isKid: true, model: kroot, parts: { head: KB.head, model: kroot }, bones: KB, mixer: kmixer, actions: kactions, current: kactions.Idle || null, clip: 'Idle', group: kw, hat: khat, scarf: kscarf, scale: KS };
    parts.kid = kw;
  }

  // 발밑 접지 그림자
  if (W_BLOB_TEX) {
    const sh = makeBlobShadow(W_BLOB_TEX, 0.62, 0.46, 0.5);
    sh.position.set(0, 0.012, 0.02); sh.userData.blob = true; g.add(sh);
    parts.shadow = sh;
  }

  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  for (const nm of M.clipList) actions[nm] = mixer.clipAction(M.clips[nm]);
  if (actions.Idle) { actions.Idle.play(); }
  const ud = {
    kind: 'glb', type, slot, key, scale: S, model: root, parts, bones: B, skinned: parts.skinned,
    mixer, actions, current: actions.Idle || null, clip: 'Idle', materials: colors, kidData,
    look: { age: look.age, top: look.top, hairdo: look.hairdo, hat: st.hatType },
    shape: { height: +(CHAR_HEIGHT[key] * look.heightK).toFixed(3), headTop: 1.60 * S, hatType: st.hatType },
  };
  g.userData = Object.assign(ud, { type, parts });
  return g;
}

// 렌더 루프: 손님 입장/대기/조바심 — 클립 전환 + 절차적 고개·손 비비기·발 동동 (AnimationMixer 갱신 뒤 가산)
export function animCustomerGLB(g, o) {
  const ud = g && g.userData;
  if (!ud || ud.kind !== 'glb') return null;
  const B = ud.bones, P = ud.parts;
  let clip = 'Idle', ts = 1.0;
  if (o.k < 1) { clip = 'Walk'; ts = 1.2; }
  else if (o.mode === 'impatient') { clip = 'Idle'; ts = 1.75; }
  setCharClip(ud, clip, { fade: 0.18, timeScale: ts });
  const sdt = (o.dt || 16) / 1000;      // dt 는 ms — AnimationMixer 는 초 단위
  ud.mixer.update(sdt);
  resetCleanBones(ud);
  tickKid(ud, o.k < 1 ? 'Walk' : 'Idle', sdt, ts);
  if (o.k < 1) {
    markDirtyBones(ud);
    return { clip: ud.clip, mixT: +ud.mixer.time.toFixed(2), skinned: P.skinned.length, bones: Object.keys(B.raw).length, kid: !!ud.kidData };
  }
  // 시선 — 쟁반·사장님 쪽으로 고개를 살짝 돌리고 끄덕
  const yawBase = o.i === 0 ? 0.26 : (o.i === 2 ? -0.26 : 0);
  const lookYaw = yawBase + Math.sin(o.now / 2100 + o.i) * 0.10 + (o.mode === 'impatient' ? Math.sin(o.now / 260 + o.i) * 0.12 : 0);
  const lookPitch = -0.20 + Math.sin(o.now / 1700 + o.i * 1.3) * 0.03 + (o.mode === 'impatient' ? 0.05 : 0);
  rotateBoneChar(ud, B.head, AX_X, lookPitch);
  rotateBoneChar(ud, B.head, AX_Y, lookYaw);
  if (o.rub > 0.001) {
    const r = o.rub, wig = Math.sin(o.now / 125);
    rotateBoneChar(ud, B.armL, AX_X, -0.52 * r);
    rotateBoneChar(ud, B.armL, AX_Z, -0.28 * r);
    rotateBoneChar(ud, B.lowerArmL, AX_X, (-1.10 + wig * 0.14) * r);
    rotateBoneChar(ud, B.armR, AX_X, -0.52 * r);
    rotateBoneChar(ud, B.armR, AX_Z, 0.28 * r);
    rotateBoneChar(ud, B.lowerArmR, AX_X, (-1.10 - wig * 0.14) * r);
  }
  if (o.mode === 'impatient' && o.stamp > 0.01) {
    const legBone = (o.i % 2) ? B.legR : B.legL;
    const lowBone = (o.i % 2) ? B.lowerLegR : B.lowerLegL;
    rotateBoneChar(ud, legBone, AX_X, -0.34 * o.stamp);
    rotateBoneChar(ud, lowBone, AX_X, 0.42 * o.stamp);
  }
  markDirtyBones(ud);
  return { clip: ud.clip, mixT: +ud.mixer.time.toFixed(2), skinned: P.skinned.length, bones: Object.keys(B.raw).length, kid: !!ud.kidData };
}

// 서빙 받은 손님 — 기뻐 점프(Victory) → 종이컵 들고 걸어 나가기(Walk_Carry) + 고개 숙여 호호
export function animCustomerServed(g, t, dt, now) {
  const ud = g && g.userData;
  if (!ud || ud.kind !== 'glb') return null;
  const clip = t < 0.45 ? 'Victory' : 'Walk_Carry';
  setCharClip(ud, clip, { fade: clip === 'Victory' ? 0.08 : 0.22, once: clip === 'Victory', timeScale: clip === 'Victory' ? 1.35 : 1.15 });
  const sdt = (dt || 16) / 1000;
  ud.mixer.update(sdt);
  resetCleanBones(ud);
  tickKid(ud, 'Walk_Carry', sdt, 1.2);
  rotateBoneChar(ud, ud.bones.head, AX_X, 0.06 + Math.sin(now / 150) * 0.07);
  markDirtyBones(ud);
  return { clip: ud.clip, mixT: +ud.mixer.time.toFixed(2), skinned: ud.parts.skinned.length };
}

export function custGiveCup(g) {
  const ud = g && g.userData;
  if (ud && ud.kind === 'glb' && ud.parts.cup) { ud.parts.cup.visible = true; return ud.parts.cup; }
  return null;
}

export function cupWorldPos(g, out) {
  const ud = g && g.userData;
  if (ud && ud.kind === 'glb' && ud.parts.cup && ud.parts.cup.visible) return ud.parts.cup.getWorldPosition(out || new THREE.Vector3());
  return null;
}

// 인스턴스 해제 — 공유 지오메트리(템플릿)는 두고 복제 머티리얼·소품만 정리
export function releaseCharGroup(g) {
  if (!g) return;
  const uds = [g.userData];
  if (g.userData && g.userData.kidData) uds.push(g.userData.kidData);
  for (const ud of uds) {
    if (ud && ud.mixer) { try { ud.mixer.stopAllAction(); ud.mixer.uncacheRoot(ud.model); } catch (e) {} }
  }
  g.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) { if (m && m.dispose) m.dispose(); }
    if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
  });
}

// =============================================================
// v36: 창밖 골목 행인 — 저비용 절차적 보행자
//  · 카운터 뒤 눈 내리는 골목(z≈-2.96~-3.28)을 좌우로 지나다니는 배경 행인 + 관심을 보이고 빈 슬롯까지 걸어오는 방문객
//  · 몸통·머리·팔(2)·다리(2)를 각각 1메시로 병합(행인당 6 draw call) — 헤드리스·저사양에서도 부담 최소
//  · userData.parts = { body, head(목 피벗), headMesh, legs:[{pivot,sx}], arms:[{pivot,sx}] }
// =============================================================
const WALKER_STYLES = [
  { coat: 0xb5432e, coat2: 0x7d2a1c, pants: 0x2a3142, skin: 0xf0c39e, hair: 0x2a1c12, hat: 0x2f4f7a, scarf: 0xf0e2c0, hatType: 'beanie', k: 0.91, pack: 0 },
  { coat: 0x2f5d8a, coat2: 0x1f3f63, pants: 0x3a3340, skin: 0xe8b58e, hair: 0x1d140e, hat: 0xc9802e, scarf: 0xd2533a, hatType: 'beanie', k: 0.89, pack: 0x4a3a2a },
  { coat: 0x6a8f5a, coat2: 0x47643c, pants: 0x2d3440, skin: 0xf3c9a2, hair: 0x3a2614, hat: 0x3a2614, scarf: 0xe0c060, hatType: 'hair', k: 0.87, pack: 0 },
  { coat: 0xc98a2e, coat2: 0x8f5f18, pants: 0x2b3346, skin: 0xd9a57c, hair: 0x241811, hat: 0x8a3a2e, scarf: 0xf2ead6, hatType: 'beanie', k: 0.93, pack: 0 },
  { coat: 0x7d4a8c, coat2: 0x55305f, pants: 0x2a2f3c, skin: 0xf5cfae, hair: 0x30201a, hat: 0x55305f, scarf: 0xf0c0a0, hatType: 'cap', k: 0.89, pack: 0 },
  { coat: 0x3d4454, coat2: 0x262b36, pants: 0x1f242e, skin: 0xe6b48c, hair: 0x140f0c, hat: 0xa8b4c4, scarf: 0xb5432e, hatType: 'beanie', k: 0.92, pack: 0 },
  { coat: 0xa8563d, coat2: 0x74341f, pants: 0x33384a, skin: 0xf2c7a0, hair: 0x4a3320, hat: 0x4a3320, scarf: 0x2f5d8a, hatType: 'hair', k: 0.88, pack: 0x5a4630 },
  { coat: 0x4f6f78, coat2: 0x33505c, pants: 0x2c3040, skin: 0xeec09a, hair: 0x251a12, hat: 0xc9a23a, scarf: 0x8a3a2e, hatType: 'beanie', k: 0.90, pack: 0 },
];

export function makeWalker(idx) {
  const st = WALKER_STYLES[((idx % WALKER_STYLES.length) + WALKER_STYLES.length) % WALKER_STYLES.length];
  const g = new THREE.Group();
  // ---- 몸통(패딩 외투 + 목도리 + 가방) ----
  const body = new THREE.Group();
  part(body, new THREE.CylinderGeometry(0.20, 0.245, 0.60, 9), st.coat, 0, 0.99, 0, 1, 1, 0.8);
  part(body, new THREE.TorusGeometry(0.222, 0.026, 5, 12), st.coat2, 0, 0.80, 0, 1, 0.82, 1, Math.PI / 2);
  part(body, new THREE.TorusGeometry(0.205, 0.026, 5, 12), st.coat2, 0, 1.20, 0, 1, 0.82, 1, Math.PI / 2);
  part(body, new THREE.TorusGeometry(0.132, 0.05, 6, 14), st.scarf, 0, 1.325, 0.005, 1, 1, 0.9, Math.PI / 2);
  part(body, new THREE.BoxGeometry(0.075, 0.24, 0.045), st.scarf, 0.10, 1.17, 0.165, 1, 1, 1, 0, 0, 0.12);
  if (st.pack) part(body, new THREE.BoxGeometry(0.30, 0.34, 0.14), st.pack, 0, 1.0, -0.22);
  mergeParts(body, 0.85);
  g.add(body);
  // ---- 머리(목 피벗 · 고개 돌리기용) ----
  const headG = new THREE.Group(); headG.position.set(0, 1.33, 0);
  const hm = new THREE.Group(); hm.position.set(0, 0.14, 0.01);
  part(hm, _ball(), st.skin, 0, 0, 0, 0.135, 0.142, 0.132);
  for (const sx of [-1, 1]) {
    part(hm, _ball(), 0x24140c, sx * 0.052, 0.022, 0.128, 0.018, 0.022, 0.010);
    part(hm, _ball(), 0xe0867a, sx * 0.078, -0.018, 0.118, 0.024, 0.014, 0.008);
  }
  if (st.hatType === 'beanie') {
    part(hm, new THREE.SphereGeometry(0.148, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), st.hat, 0, 0.045, -0.004, 1, 1, 1);
    part(hm, new THREE.TorusGeometry(0.142, 0.028, 5, 12), st.hat, 0, 0.052, -0.004, 1, 1, 1, Math.PI / 2);
    part(hm, _ball(), 0xf6f0e2, 0, 0.185, -0.004, 0.036, 0.036, 0.036);
  } else if (st.hatType === 'cap') {
    part(hm, new THREE.SphereGeometry(0.146, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.48), st.hat, 0, 0.04, 0, 1, 0.95, 1.12);
    part(hm, new THREE.CylinderGeometry(0.085, 0.085, 0.022, 9), st.hat, 0, 0.052, 0.135, 1.25, 1, 1);
  } else {
    part(hm, new THREE.SphereGeometry(0.146, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.52), st.hair, 0, 0.035, -0.012, 1, 1, 1);
  }
  mergeParts(hm, 0.8);
  headG.add(hm); g.add(headG);
  // ---- 팔(어깨 피벗 · 걷기 스윙) ----
  const arms = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(sx * 0.245, 1.23, 0.01);
    const ag = new THREE.Group();
    part(ag, new THREE.CylinderGeometry(0.052, 0.060, 0.44, 6), st.coat, 0, -0.22, 0);
    part(ag, _ball(), st.skin, 0, -0.45, 0.01, 0.05, 0.05, 0.05);
    mergeParts(ag, 0.85);
    pivot.add(ag); pivot.rotation.z = sx * 0.10;
    g.add(pivot); arms.push({ pivot, sx });
  }
  // ---- 다리(엉덩이 피벗 · 걷기 스윙) ----
  const legs = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(sx * 0.095, 0.72, 0);
    const lg = new THREE.Group();
    part(lg, new THREE.CylinderGeometry(0.058, 0.050, 0.62, 6), st.pants, 0, -0.31, 0);
    part(lg, new THREE.BoxGeometry(0.115, 0.085, 0.175), 0x1a1a20, 0, -0.647, 0.032);
    mergeParts(lg, 0.9);
    pivot.add(lg);
    g.add(pivot); legs.push({ pivot, sx });
  }
  g.scale.setScalar(st.k);
  g.userData = { kind: 'walker', idx, style: idx % WALKER_STYLES.length, parts: { body, head: headG, headMesh: hm, legs, arms }, height: +(1.66 * st.k).toFixed(3) };
  return g;
}

// 절차적 폴백 손님 (GLB 로드 전 1~2프레임 · 로드 실패 시) — 구형 원통 모델
function makeCustomerProc(type) {
  const st = CUST_STYLE[type] || CUST_STYLE.normal;
  const g = new THREE.Group();
  const pantsM = std(st.pants, { rough: 0.9 });
  const coatM = std(st.coat, { rough: 0.82 });
  const coat2M = std(st.coat2, { rough: 0.82 });
  const scarfM = std(st.scarf, { rough: 0.85 });
  const skinM = std(st.skin, { rough: 0.75 });
  const hatM = std(st.hat, { rough: 0.85 });

  // 다리 + 부츠 (v10: 조바심 발 동동 모션용으로 leg 그룹에 묶는다)
  const legs = [];
  for (const sx of [-0.10, 0.10]) {
    const legG = new THREE.Group(); legG.position.set(sx, 0.66, 0);
    legG.add(mesh(new THREE.CylinderGeometry(0.062, 0.058, 0.62, 8), pantsM, 0, -0.31, 0));
    legG.add(mesh(new THREE.BoxGeometry(0.13, 0.09, 0.20), std(0x1a1a20, { rough: 0.7 }), 0, -0.605, 0.03));
    g.add(legG); legs.push(legG);
  }
  // 패딩 몸통 (원통 + 어깨)
  const torso = mesh(new THREE.CylinderGeometry(0.20, 0.245, 0.62, 10), coatM, 0, 0.95, 0);
  torso.scale.z = 0.78; g.add(torso);
  // 패딩 가로 주름
  for (const yy of [0.74, 0.90, 1.06, 1.20]) {
    const ring = mesh(new THREE.TorusGeometry(0.215 + (yy > 1 ? -0.01 : 0), 0.022, 6, 14), coat2M, 0, yy, 0);
    ring.rotation.x = Math.PI / 2; ring.scale.y = 0.78 * 1.0; ring.scale.z = 1; g.add(ring);
  }
  // 팔 (v10: 어깨 피벗 그룹 — 추울 때 손 비비기 · 조바심 · 서빙 후 컵 들고 호호 모션용)
  const arms = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(sx * 0.255, 1.25, 0.02);
    const arm = mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.46, 8), coatM, 0, -0.22, 0);
    arm.rotation.z = -sx * 0.04; pivot.add(arm);
    const hand = mesh(new THREE.SphereGeometry(0.058, 8, 6), skinM, 0, -0.47, 0.03); pivot.add(hand);
    pivot.rotation.z = sx * 0.16;
    g.add(pivot); arms.push({ pivot, hand, sx });
  }
  // 목도리
  const scarf = mesh(new THREE.TorusGeometry(0.135, 0.052, 8, 16), scarfM, 0, 1.31, 0);
  scarf.rotation.x = Math.PI / 2; scarf.scale.set(1, 1, 0.9); g.add(scarf);
  const tail = mesh(new THREE.BoxGeometry(0.075, 0.26, 0.05), scarfM, 0.11, 1.17, 0.17);
  tail.rotation.z = 0.12; g.add(tail);
  // 머리 + 얼굴
  const head = mesh(new THREE.SphereGeometry(0.145, 14, 12), skinM, 0, 1.53, 0.01);
  head.scale.set(1, 1.06, 0.98); g.add(head);
  for (const sx of [-0.055, 0.055]) {
    const eye = mesh(new THREE.SphereGeometry(0.016, 6, 6), std(0x16110c, { rough: 0.4 }), sx, 1.55, 0.135);
    g.add(eye);
    g.add(mesh(new THREE.SphereGeometry(0.024, 6, 6), std(0xe0867a, { rough: 0.9 }), sx * 1.65, 1.49, 0.12));
  }
  g.add(mesh(new THREE.SphereGeometry(0.03, 6, 6), std(0xd86a55, { rough: 0.8 }), 0, 1.47, 0.14));
  // 모자 / 머리
  if (st.hatType === 'beanie') {
    const cap = mesh(new THREE.SphereGeometry(0.158, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hatM, 0, 1.58, 0);
    g.add(cap);
    const brim = mesh(new THREE.TorusGeometry(0.15, 0.032, 6, 16), hatM, 0, 1.585, 0);
    brim.rotation.x = Math.PI / 2; g.add(brim);
    g.add(mesh(new THREE.SphereGeometry(0.042, 8, 6), std(0xf6f0e2, { rough: 0.9 }), 0, 1.76, 0));
  } else if (st.hatType === 'fedora') {
    g.add(mesh(new THREE.CylinderGeometry(0.135, 0.16, 0.14, 12), hatM, 0, 1.69, 0));
    const brim = mesh(new THREE.CylinderGeometry(0.24, 0.25, 0.028, 14), hatM, 0, 1.63, 0.01); g.add(brim);
    const band = mesh(new THREE.CylinderGeometry(0.162, 0.162, 0.04, 12), scarfM, 0, 1.645, 0); g.add(band);
    // 안경
    for (const sx of [-0.06, 0.06]) {
      const gl = mesh(new THREE.TorusGeometry(0.032, 0.008, 6, 12), std(0x1b1b22, { rough: 0.3, metal: 0.6 }), sx, 1.55, 0.142);
      g.add(gl);
    }
  } else {
    // busy: 짧은 머리
    const hair = mesh(new THREE.SphereGeometry(0.155, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), hatM, 0, 1.56, -0.012);
    g.add(hair);
  }
  // 타입 소품
  if (type === 'busy') {
    g.add(mesh(new THREE.BoxGeometry(0.11, 0.16, 0.03), basic(0x9fe6ff, { transparent: true, opacity: 0.95 }), -0.33, 0.80, 0.06));
  } else if (type === 'gourmet') {
    g.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.26, 6), std(0x6b4a2a, { rough: 0.7 }), 0.34, 0.86, 0.06));
  } else if (type === 'group') {
    // 단체 — 옆에 작은 동반자
    const kid = new THREE.Group();
    kid.add(mesh(new THREE.CylinderGeometry(0.085, 0.10, 0.40, 8), std(st.coat2, { rough: 0.85 }), 0, 0.42, 0));
    const kh = mesh(new THREE.SphereGeometry(0.095, 10, 8), skinM, 0, 0.71, 0); kid.add(kh);
    const kb = mesh(new THREE.SphereGeometry(0.10, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), hatM, 0, 0.73, 0); kid.add(kb);
    kid.position.set(0.34, 0, 0.02); kid.userData.kid = true; g.add(kid);
  } else if (type === 'bomb') {
    // 확성기
    const meg = mesh(new THREE.CylinderGeometry(0.07, 0.03, 0.16, 10, 1, true), std(0xf2d24a, { rough: 0.5, side: THREE.DoubleSide }), 0.34, 1.16, 0.10);
    meg.rotation.z = -1.15; meg.rotation.x = 0.2; g.add(meg);
    g.scale.setScalar(1.06);
  }
  // v10: 3D 손님 발밑 접지 그림자 (블로브 섀도)
  let shadow = null;
  if (W_BLOB_TEX) {
    shadow = makeBlobShadow(W_BLOB_TEX, 0.62, 0.46, 0.5);
    shadow.position.set(0, 0.012, 0.02);
    g.add(shadow);
  }
  g.userData = { kind: 'proc', type, parts: { head, torso, scarf, arms, legs, shadow }, shadow };
  return g;
}

// =============================================================
// v13: 3D 알바생 (리얼 휴머노이드 — CC0 chef_male.glb 스킨드 메시 + 골격 애니메이션)
//   · 흰 셰프 재킷·빨간 넥타이에 빨간 앞치마(Torso 본) · 셰프 모자(Head 본) · 2단계 금장(모자 금띠+가슴 ⚡) · 종이컵(FistR 본)
//   · userData.parts = { head, neck, torso, arms:[{pivot, hand, sx}], apron, hat, cup, lv2, lv2Emblem, lv2Hat, shadow, skinned, bones }
//   · 원점 = 발밑(y=0, 카운터 0.92 뒤) — 키 1.60m(CHAR_HEIGHT.staff), 카운터 위로 상반신·앞치마·모자가 보인다
// =============================================================
function makeStaffGLB() {
  const M = CHAR.models.staff;
  const g = new THREE.Group();
  const S = CHAR_HEIGHT.staff / M.nominalH;
  const root = SkeletonUtils.clone(M.scene);
  root.traverse((o) => { if (o.isSkinnedMesh) o.frustumCulled = false; });
  const MAT = {
    Clothes: [0xf6f0e4, { rough: 0.84 }], Band: [0xd2533a, { rough: 0.82 }], DarkClothes: [0x2b3346, { rough: 0.88 }],
    Skin: [0xf3c9a2, { rough: 0.78 }], Face: [0x2a1810, { rough: 0.45 }], Hair: [0x2a1c12, { rough: 0.86 }],
  };
  const colors = {};
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const nm = o.userData.matName || (o.material && o.material.name) || '';
    const def = MAT[nm] || [0x888888, {}];
    const m = makeCharMat(M.mats[nm] || o.material, def[0], def[1]);
    o.material = m; colors[nm] = '#' + m.color.getHexString();
  });
  root.scale.setScalar(S);
  g.add(root);
  root.updateMatrixWorld(true);
  const B = findBones(root);
  const parts = Object.assign({ model: root, skinned: [] }, B);
  smoothCharacter(root);
  attachToBone(root, B.head, accFace(S, null), 0, 1.416 * S, (CHAR_FACE_Z.staff || 0.28) * S);
  root.traverse((o) => { if (o.isSkinnedMesh) parts.skinned.push(o); });
  // [0] = 화면 왼쪽(모델 -X, 오른손) — 쟁반·손님 쪽으로 건네는 서빙 손
  parts.arms = [{ pivot: B.armR, hand: B.fistR, sx: -1 }, { pivot: B.armL, hand: B.fistL, sx: 1 }];

  // 빨간 앞치마 — Torso 본에 부착 (카운터 위로 가슴 앞치마가 보인다)
  parts.apron = accApron(S);
  attachToBone(root, B.torso, parts.apron, 0, 0.883 * S, 0.02 * S);
  // 셰프 모자 — Head 본에 부착 (밴드 + 퍼프 5개 = 자식 6개)
  parts.hat = accChefHat(S);
  attachToBone(root, B.head, parts.hat, 0, 1.80 * S, 0.01 * S);
  // 2단계(숙련 알바) 금장 — 모자 금띠 + 가슴 ⚡ 금장 + 주머니 금선 (평소 숨김)
  const goldM = std(0xffcf4a, { rough: 0.3, metal: 0.55, emissive: 0x6a4a00, emissiveIntensity: 0.9 });
  const lv2 = new THREE.Group(); lv2.visible = false;
  const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.052 * S, 0), goldM); emblem.position.set(0, 0, 0.015); emblem.scale.set(0.8, 1.15, 0.5); lv2.add(emblem);
  const pocketLine = new THREE.Mesh(new THREE.BoxGeometry(0.17 * S, 0.022 * S, 0.014 * S), goldM); pocketLine.position.set(0, -0.11 * S, 0.01); lv2.add(pocketLine);
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.20 * S, 0.022 * S, 0.02 * S), goldM); collar.position.set(0, 0.15 * S, 0.0); lv2.add(collar);
  attachToBone(root, B.torso, lv2, 0, 0.98 * S, 0.20 * S);
  parts.lv2 = lv2; parts.lv2Emblem = emblem;
  const lv2Hat = new THREE.Mesh(new THREE.CylinderGeometry(0.268 * S, 0.271 * S, 0.03 * S, 16), goldM);
  lv2Hat.position.y = 0.012 * S; lv2Hat.visible = false;
  parts.hat.add(lv2Hat);
  parts.lv2Hat = lv2Hat;
  // v29: 3단계 매니저 — 금장 위에 넥타이 + 골드 매니저 배지 (평소 숨김)
  const lv3 = new THREE.Group(); lv3.visible = false;
  const tieM = std(0x1f2a44, { rough: 0.6 });
  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.055 * S, 0.22 * S, 0.018 * S), tieM); tie.position.set(0, 0.10 * S, 0.012); lv3.add(tie);
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.040 * S, 0.040 * S, 0.014 * S, 12), goldM); badge.rotation.x = Math.PI / 2; badge.position.set(0.10 * S, -0.03 * S, 0.02); lv3.add(badge);
  attachToBone(root, B.torso, lv3, 0, 1.12 * S, 0.20 * S);
  parts.lv3 = lv3;
  // 종이컵 — 오른손(FistR) 본에 부착, 서빙할 때만 보인다
  parts.cup = accPaperCup(S);
  attachToBone(root, B.fistR, parts.cup, CHAR_FIST_REST[0] * S, CHAR_FIST_REST[1] * S, CHAR_FIST_REST[2] * S);
  parts.cup.visible = false;

  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  for (const nm of M.clipList) actions[nm] = mixer.clipAction(M.clips[nm]);
  if (actions.Idle) actions.Idle.play();
  g.userData = {
    kind: 'glb', staff: true, scale: S, model: root, parts, bones: B, skinned: parts.skinned,
    mixer, actions, current: actions.Idle || null, clip: 'Idle', materials: colors,
  };
  g.userData.parts = parts;
  return g;
}

// 알바생 모델 진입점 — GLB 준비 전에는 절차적 폴백, 준비 후에는 리얼 휴머노이드
export function makeStaff() {
  if (CHAR.ready && CHAR.models.staff) return makeStaffGLB();
  return makeStaffProc();
}

// 렌더 루프에서 GLB 로드 완료를 보면 폴백 알바생을 리얼 휴머노이드로 교체한다
export function upgradeStaffGroup(container) {
  if (!CHAR.ready || !CHAR.models.staff) return false;
  if (container.userData && container.userData.kind === 'glb') return false;
  const old = container.userData && container.userData.content;
  if (old) { container.remove(old); releaseCharGroup(old); }
  const content = makeStaffGLB();
  container.add(content);
  container.userData.kind = 'glb';
  container.userData.content = content;
  container.userData.parts = content.userData.parts;
  const blob = container.children.find((c) => c.userData && c.userData.blob);
  if (blob) content.userData.parts.shadow = blob;
  return true;
}

// =============================================================
// v11: 3D 알바생 (절차적 폴백 — GLB 로드 전/실패 시에만) — 로우폴리 · 앞치마 + 셰프 모자
//  · userData.parts = { head, torso, apron, hat, arms:[{pivot, hand, sx}], cup, lv2, lv2Emblem, shadow }
//  · 원점 = 발밑, 키 약 0.96 (0.52 배율로 약 0.50m 치비 스타일)
// =============================================================
function makeStaffProc() {
  const g = new THREE.Group();
  const pantsM = std(0x3b4458, { rough: 0.9 });
  const shirtM = std(0xf6ead4, { rough: 0.84 });
  const apronM = std(0xb5432e, { rough: 0.86 });
  const apron2M = std(0x7d2a1c, { rough: 0.88 });
  const skinM = std(0xf3c9a2, { rough: 0.74 });
  const hatM = std(0xfbf7ee, { rough: 0.82 });
  const hairM = std(0x2a1c12, { rough: 0.86 });
  const shoeM = std(0x1d1d24, { rough: 0.82 });

  // 신발 · 다리
  for (const sx of [-0.06, 0.06]) {
    g.add(mesh(new THREE.BoxGeometry(0.10, 0.06, 0.15), shoeM, sx, 0.03, 0.015));
    g.add(mesh(new THREE.CylinderGeometry(0.050, 0.054, 0.16, 8), pantsM, sx, 0.13, 0));
  }
  // 몸통 (셰프 상의)
  const torso = mesh(new THREE.CylinderGeometry(0.155, 0.185, 0.36, 12), shirtM, 0, 0.39, 0);
  torso.scale.z = 0.84; g.add(torso);
  // 앞치마 — 앞판 + 가슴판 + 허리끈
  const apron = new THREE.Group();
  apron.add(mesh(new THREE.BoxGeometry(0.25, 0.31, 0.022), apronM, 0, 0.355, 0.156));
  apron.add(mesh(new THREE.BoxGeometry(0.16, 0.14, 0.022), apronM, 0, 0.535, 0.146));
  const waist = mesh(new THREE.TorusGeometry(0.186, 0.017, 6, 16), apron2M, 0, 0.475, 0); waist.rotation.x = Math.PI / 2; waist.scale.y = 0.84; apron.add(waist);
  // 앞치마 주머니
  apron.add(mesh(new THREE.BoxGeometry(0.11, 0.075, 0.012), apron2M, 0, 0.30, 0.170));
  g.add(apron);
  // 목 스카프 (빨강)
  const scarf = mesh(new THREE.TorusGeometry(0.10, 0.030, 8, 14), apronM, 0, 0.595, 0.005); scarf.rotation.x = Math.PI / 2; g.add(scarf);
  // 팔 (어깨 피벗)
  const arms = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(sx * 0.20, 0.545, 0.02);
    pivot.add(mesh(new THREE.CylinderGeometry(0.046, 0.054, 0.27, 8), shirtM, 0, -0.135, 0));
    const cuff = mesh(new THREE.CylinderGeometry(0.050, 0.050, 0.03, 8), apronM, 0, -0.255, 0); pivot.add(cuff);
    const hand = mesh(new THREE.SphereGeometry(0.050, 8, 6), skinM, 0, -0.30, 0.01); pivot.add(hand);
    pivot.rotation.z = sx * 0.22;
    g.add(pivot); arms.push({ pivot, hand, sx });
  }
  // 머리 · 머리카락 · 얼굴
  const head = mesh(new THREE.SphereGeometry(0.145, 16, 12), skinM, 0, 0.725, 0.008); head.scale.set(1, 1.04, 0.98); g.add(head);
  const hair = mesh(new THREE.SphereGeometry(0.152, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), hairM, 0, 0.732, -0.014); g.add(hair);
  for (const sx of [-0.054, 0.054]) {
    g.add(mesh(new THREE.SphereGeometry(0.017, 6, 6), std(0x16110c, { rough: 0.4 }), sx, 0.738, 0.136));
    g.add(mesh(new THREE.SphereGeometry(0.025, 6, 6), std(0xe98f7e, { rough: 0.9 }), sx * 1.65, 0.690, 0.113));
  }
  const smile = mesh(new THREE.TorusGeometry(0.030, 0.008, 6, 10, Math.PI), std(0xb2503c, { rough: 0.7 }), 0, 0.690, 0.136);
  smile.rotation.z = Math.PI; g.add(smile);
  // 셰프 모자 (밴드 + 구름 퍼프)
  const hat = new THREE.Group(); hat.position.set(0, 0.815, 0.004);
  hat.add(mesh(new THREE.CylinderGeometry(0.148, 0.155, 0.075, 14), hatM, 0, 0.03, 0));
  for (const [px, py, pz, pr] of [[0, 0.115, 0, 0.082], [0.080, 0.098, 0, 0.066], [-0.080, 0.098, 0, 0.066], [0, 0.098, 0.070, 0.062], [0, 0.098, -0.062, 0.062]]) {
    const puff = mesh(new THREE.SphereGeometry(pr, 10, 8), hatM, px, py, pz); puff.scale.y = 0.82; hat.add(puff);
  }
  g.add(hat);
  // 2단계(숙련 알바) 전용 — 금색 모자 밴드 + 가슴 ⚡ 금장 + 금색 주머니 ?
  const lv2 = new THREE.Group(); lv2.visible = false;
  const goldM = std(0xffcf4a, { rough: 0.3, metal: 0.55, emissive: 0x6a4a00, emissiveIntensity: 0.9 });
  const band = mesh(new THREE.CylinderGeometry(0.158, 0.160, 0.032, 14), goldM, 0, 0.855, 0.004); lv2.add(band);
  const lv2Emblem = mesh(new THREE.OctahedronGeometry(0.036, 0), goldM, 0, 0.545, 0.163); lv2Emblem.scale.set(0.8, 1.15, 0.5); lv2.add(lv2Emblem);
  const pocket = mesh(new THREE.BoxGeometry(0.115, 0.02, 0.014), goldM, 0, 0.338, 0.171); lv2.add(pocket);
  g.add(lv2);
  // v29: 3단계 매니저 전용 — 넥타이 + 골드 매니저 배지
  const lv3 = new THREE.Group(); lv3.visible = false;
  const tieP = mesh(new THREE.BoxGeometry(0.045, 0.16, 0.016), std(0x1f2a44, { rough: 0.6 }), 0, 0.45, 0.168); lv3.add(tieP);
  const badgeP = mesh(new THREE.CylinderGeometry(0.030, 0.030, 0.012, 10), goldM, 0.085, 0.50, 0.166); badgeP.rotation.x = Math.PI / 2; lv3.add(badgeP);
  g.add(lv3);
  // 손에 든 종이컵 (서빙 중에만 보인다 — 왼손 = 화면 왼쪽, 쟁반·손님 쪽으로 건네는 손)
  const cup = new THREE.Group();
  cup.add(mesh(new THREE.CylinderGeometry(0.040, 0.032, 0.088, 10), std(0xf6ecd8, { rough: 0.8 }), 0, 0, 0));
  cup.add(mesh(new THREE.CylinderGeometry(0.041, 0.036, 0.030, 10, 1, true), std(0xd2533a, { rough: 0.7, side: THREE.DoubleSide }), 0, 0.006, 0));
  cup.add(mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.012, 10), std(0xc98732, { rough: 0.8 }), 0, 0.048, 0));
  cup.position.set(-0.015, -0.345, 0.055); cup.visible = false;
  arms[0].pivot.add(cup);

  g.userData = { kind: 'proc', staff: true, parts: { head, torso, apron, scarf, hat, hair, smile, arms, cup, lv2, lv2Emblem, lv3 } };
  return g;
}

// (v11: 3D 길고양이·비둘기 방해 동물 제거 — 사용자 요청으로 스폰/모델 삭제)

// =============================================================
// 월드 빌드
// =============================================================
export function buildWorld(scene, renderer, soft) {
  const W = { scene };
  LOWSPEC = !!soft;   // 소프트웨어 WebGL 이면 큰 스테인리스 면의 환경맵·범프맵 생략
  STEEL_STAT = { made: 0, env: 0, bump: 0 };
  // v19: 브러시드 스테인리스 환경맵(PMREM 1회) — 이 월드의 모든 스테인리스 재질이 공유
  makeSteelEnv(renderer);
  W.steel = { tex: steelTextures(), env: steelEnv() };
  const glow = glowTexture();
  const flake = flakeTexture();
  const blob = blobTexture();
  W_BLOB_TEX = blob;
  W.glowTex = glow; W.flakeTex = flake; W.blobTex = blob;
  const dTex = doughTextures();   // v17: 빵·기름 구움 질감 공유 캐시(도마 반죽 · 쟁반 미니 · 철판 호떡 공용)
  W.char = CHAR;
  loadCharacters();     // v13: CC0 휴머노이드 GLB 비동기 로드 (완료되면 render.js 가 손님·알바생을 교체)
  W.shadowCount = { static: 0, customers: 0, items: 0, presser: 0 };

  // ---------- 조명 (v19: 온·냉 대비 — 창밖은 차가운 푸른 밤빛, 트럭 안은 따뜻한 전구·스팟 불빛) ----------
  W.hemi = new THREE.HemisphereLight(0x3a5a9c, 0x4a2e16, 0.38);
  scene.add(W.hemi);
  W.amb = new THREE.AmbientLight(0x222633, 0.30); scene.add(W.amb);
  W.moon = new THREE.DirectionalLight(0x86a8ff, 1.05); W.moon.position.set(-4, 7, -6); scene.add(W.moon);
  // v19: 온·냉 대비 — 라이트 개수는 v18 과 같게 유지(소프트웨어 WebGL 프레임 비용 보호).
  //   · 안쪽 따뜻함: 천장 전구 포인트(따뜻한 주황 · 후드 LED·트랙 캔·네온은 자체 발광 메시/스프라이트로 표현) + 철판 화구 포인트
  //   · 바깥 차가움: 달(푸른 방향광) · 하늘 반구광(푸른 하늘) · 파란 가로등 2개
  W.warm1 = new THREE.PointLight(0xffb160, 6.4, 7.5, 1.5); W.warm1.position.set(0, 2.02, 0.26); scene.add(W.warm1);
  W.griddleLight = new THREE.PointLight(0xff8a3a, 2.9, 3.2, 1.75); W.griddleLight.position.set(0, 1.5, -0.45); scene.add(W.griddleLight);
  // 가로등 (v19: 골목은 차가운 한색으로 통일)
  W.lampLight1 = new THREE.PointLight(0xc6d8ff, 5.6, 12, 1.7); W.lampLight1.position.set(LAYOUT.lampL.x, 2.5, LAYOUT.lampL.z); scene.add(W.lampLight1);
  W.lampLight2 = new THREE.PointLight(0xbcd4ff, 5.6, 14, 1.7); W.lampLight2.position.set(LAYOUT.lampR.x, 2.5, LAYOUT.lampR.z); scene.add(W.lampLight2);
  W.rivalLight = new THREE.PointLight(0xa76bff, 2.8, 7, 1.8); W.rivalLight.position.set(LAYOUT.rival.x, 1.5, LAYOUT.rival.z + 1.0); scene.add(W.rivalLight);

  // ---------- 하늘 · 눈 ----------
  scene.background = new THREE.Color(0x050b19);
  scene.fog = new THREE.Fog(0x0a1730, 13, 44);
  {
    const starGeo = new THREE.BufferGeometry();
    const pos = [];
    for (let i = 0; i < 220; i++) {
      const a = (i * 137.5) % 360 * Math.PI / 180, r = 46;
      const y = 8 + (i % 17) * 1.9;
      pos.push(Math.cos(a) * r, y, -Math.abs(Math.sin(a)) * r * 0.7 - 8);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    W.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.55, map: glow, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene.add(W.stars);
    // 달 — 건물 사이로 보이도록 중앙 왼쪽 위
    const moonG = new THREE.Group(); moonG.position.set(-1.05, 4.15, -24);
    moonG.add(mesh(new THREE.CircleGeometry(0.62, 24), basic(0xfff3d0), 0, 0, 0));
    moonG.add(addGlowSprite(moonG, glow, 0xffe9b8, 4.6, 0, 0, 0.05, 0.55));
    W.moonDir = moonG; scene.add(moonG);
  }
  // 눈 덮인 거리 바닥
  {
    const gmat = std(0xbfcce6, { rough: 0.96 });
    const ground = mesh(new THREE.PlaneGeometry(80, 70), gmat, 0, LAYOUT.groundY, -20);
    ground.rotation.x = -Math.PI / 2; scene.add(ground);
    // 아스팔트 길 (눈이 부분적으로 덮인)
    const road = mesh(new THREE.PlaneGeometry(30, 3.2), std(0x4a5872, { rough: 0.95 }), 0, LAYOUT.groundY + 0.004, -4.9);
    road.rotation.x = -Math.PI / 2; scene.add(road);
    for (let i = 0; i < 16; i++) {
      const sx = -9 + (i * 1.23) % 18, sz = -3.6 - ((i * 37) % 24) / 10;
      const mound = mesh(new THREE.SphereGeometry(0.55 + (i % 3) * 0.25, 10, 6), std(0xdbe5f6, { rough: 1 }), sx, LAYOUT.groundY + 0.02, sz);
      mound.scale.y = 0.16; scene.add(mound);
    }
    // 눈길 가장자리 눈더미 (우리 트럭 앞)
    for (const mx of [-2.4, -1.4, 1.4, 2.4]) {
      const m = mesh(new THREE.SphereGeometry(0.42, 10, 6), std(0xdde7f8, { rough: 1 }), mx, LAYOUT.groundY + 0.05, -1.65);
      m.scale.y = 0.34; scene.add(m);
    }
  }

  // ---------- 건물 실루엣 (불 켜진 창문 텍스처) ----------
  function buildingTex(seed, cols, rows) {
    return canvasTex(128, 256, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#141d33'); g.addColorStop(1, '#0b1020');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      let s = seed;
      const r01 = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const lit = r01() < 0.42;
        const wx = 10 + c * ((w - 20) / cols) + 2, wy = 14 + r * ((h - 24) / rows) + 3;
        const ww = (w - 20) / cols - 6, wh = (h - 24) / rows - 10;
        if (lit) {
          x.fillStyle = r01() < 0.72 ? 'rgba(255,205,120,0.95)' : 'rgba(150,210,255,0.85)';
          x.fillRect(wx, wy, ww, wh);
          x.fillStyle = 'rgba(255,220,150,0.20)'; x.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
        } else {
          x.fillStyle = 'rgba(40,55,86,0.85)'; x.fillRect(wx, wy, ww, wh);
        }
      }
      // 눈 쌓인 처마
      x.fillStyle = 'rgba(225,236,255,0.85)'; x.fillRect(0, 0, w, 7);
    });
  }
  const blds = [
    [-8.6, 3.4, 2.8, 101], [-5.7, 3.0, 3.6, 211], [-2.9, 2.9, 2.6, 307],
    [3.2, 3.3, 3.1, 419], [6.2, 3.1, 3.9, 503], [9.0, 3.5, 2.9, 613],
  ];
  W.buildings = [];
  for (const [bx, bw, bh, seed] of blds) {
    const cols = Math.max(2, Math.round(bw * 1.2)), rows = Math.max(3, Math.round(bh * 2.0));
    const bm = new THREE.MeshBasicMaterial({ map: buildingTex(seed, cols, rows) });
    const b = mesh(new THREE.BoxGeometry(bw, bh, 2.2), bm, bx, LAYOUT.groundY + bh / 2 - 0.1, -13.6 - (seed % 3) * 0.9);
    W.buildings.push(b); scene.add(b);
  }
  // 먼 건물 실루엣 (안개 속)
  for (const [bx, bw, bh] of [[-14, 5, 4.6], [-9.5, 4, 4.0], [0.3, 3.4, 4.4], [6.8, 4.4, 4.8], [12, 5, 4.2]]) {
    scene.add(mesh(new THREE.BoxGeometry(bw, bh, 1.5), basic(0x111a30), bx, LAYOUT.groundY + bh / 2, -22));
  }

  // ---------- 가로등 ----------
  W.lamps = [];
  function makeLamp(cfg, color, glowColor) {
    const g = new THREE.Group(); g.position.set(cfg.x, cfg.y, cfg.z);
    g.add(mesh(new THREE.CylinderGeometry(0.045, 0.06, 2.55, 8), std(0x2a3242, { rough: 0.5, metal: 0.5 }), 0, 1.25, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6), std(0x2a3242, { rough: 0.5, metal: 0.5 }), cfg.x < 0 ? 0.19 : -0.19, 2.52, 0)).rotation.z = Math.PI / 2;
    const headX = cfg.x < 0 ? 0.38 : -0.38;
    g.add(mesh(new THREE.BoxGeometry(0.24, 0.08, 0.16), std(0x232a38, { rough: 0.5, metal: 0.5 }), headX, 2.50, 0));
    g.add(mesh(new THREE.BoxGeometry(0.18, 0.05, 0.12), basic(color), headX, 2.45, 0));
    addGlowSprite(g, glow, glowColor, 1.9, headX, 2.42, 0, 0.85);
    addGlowSprite(g, glow, glowColor, 0.72, headX, 2.42, 0, 1.0);
    scene.add(g); W.lamps.push(g); return g;
  }
  makeLamp(LAYOUT.lampL, 0xffe2ae, 0xffc878);
  makeLamp(LAYOUT.lampR, 0xdfeaff, 0xa9c8ff);

  // ---------- 눈송이 (3D Points) ----------
  {
    const N = 620;
    const pos = new Float32Array(N * 3), vel = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = -7 + Math.random() * 14;
      pos[i * 3 + 1] = 0.1 + Math.random() * 5.6;
      pos[i * 3 + 2] = -10 + Math.random() * 12.5;
      vel[i * 2] = 0.55 + Math.random() * 0.65; vel[i * 2 + 1] = Math.random() * 6.28;
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.058, map: flake, transparent: true, opacity: 0.92, depthWrite: false, sizeAttenuation: true });
    W.snow = new THREE.Points(geo, mat); W.snow.userData = { N, vel, pos }; scene.add(W.snow);
    // 돌풍 눈보라 (평소 숨김)
    const M = 240;
    const gpos = new Float32Array(M * 3), gv = new Float32Array(M);
    for (let i = 0; i < M; i++) { gpos[i * 3] = -5 + Math.random() * 10; gpos[i * 3 + 1] = 0.4 + Math.random() * 3.8; gpos[i * 3 + 2] = -6 + Math.random() * 8; gv[i] = 5.5 + Math.random() * 6.5; }
    const ggeo = new THREE.BufferGeometry(); ggeo.setAttribute('position', new THREE.BufferAttribute(gpos, 3));
    W.gustSnow = new THREE.Points(ggeo, new THREE.PointsMaterial({ color: 0xeaf4ff, size: 0.085, map: flake, transparent: true, opacity: 0.85, depthWrite: false }));
    W.gustSnow.userData = { N: M, vel: gv, pos: gpos }; W.gustSnow.visible = false; scene.add(W.gustSnow);
  }

  // ---------- 우리 호떡 트럭 (1인칭 시야 테두리) ----------
  const truck = new THREE.Group(); W.truck = truck; scene.add(truck);
  {
    // 카운터(스테인리스 상판 + 나무 몸체) — v19: 브러시드 스테인리스 PBR
    truck.add(mesh(new THREE.BoxGeometry(4.8, 0.55, 2.3), std(0x3a2a1c, { rough: 0.85 }), 0, 0.62, 0.0));
    const counterTop = mesh(new THREE.BoxGeometry(4.8, 0.045, 2.20), makeSteelMaterial(0x5f6874, { rough: 0.50, metal: 0.80, env: 0.30, big: true }), 0, 0.8975, 0.0); counterTop.name = 'counterTop'; truck.add(counterTop);
    W.counterTop = counterTop;
    truck.add(mesh(new THREE.BoxGeometry(4.8, 0.06, 0.06), makeSteelMaterial(0x858e9a, { rough: 0.38, metal: 0.88, env: 0.6, big: true }), 0, 0.90, 0.95));
    // 창틀 — 아래 턱 · 양쪽 기둥 · 위 빔 (나무+스테인리스)
    truck.add(mesh(new THREE.BoxGeometry(2.95, 0.07, 0.12), std(0x8d6a3c, { rough: 0.7 }), 0, 1.055, -1.02));
    truck.add(mesh(new THREE.BoxGeometry(2.95, 0.035, 0.13), makeSteelMaterial(0x88919d, { rough: 0.36, metal: 0.88, env: 0.6, big: true }), 0, 1.098, -1.02));
    for (const sx of [-1, 1]) {
      truck.add(mesh(new THREE.BoxGeometry(0.11, 0.90, 0.13), std(0x6a4a2a, { rough: 0.78 }), sx * 1.375, 1.50, -1.02));
      truck.add(mesh(new THREE.BoxGeometry(0.035, 0.86, 0.02), std(0x9a7440, { rough: 0.6 }), sx * 1.31, 1.50, -0.955));
      // 옆 벽 (트럭 안쪽)
      truck.add(mesh(new THREE.BoxGeometry(1.9, 1.1, 0.10), std(0x1a1410, { rough: 0.95 }), sx * 2.36, 1.56, -1.05));
      // 비닐 천막 옆자락
      const side = mesh(new THREE.PlaneGeometry(0.45, 0.85), std(0xcfe0ff, { rough: 0.3, transparent: true, opacity: 0.18, side: THREE.DoubleSide, emissive: 0x1a2538 }), sx * 1.55, 1.50, -1.06);
      side.rotation.y = -sx * 0.30; truck.add(side);
    }
    // 위쪽 창틀 빔 + 턱 (1인칭 시야 맨 위 테두리 — 시야 상단 3~4%만 차지)
    truck.add(mesh(new THREE.BoxGeometry(2.95, 0.10, 0.14), std(0x6a4a2a, { rough: 0.78 }), 0, 1.955, -1.02));
    truck.add(mesh(new THREE.BoxGeometry(2.95, 0.03, 0.03), makeSteelMaterial(0x828b97, { rough: 0.38, metal: 0.88, env: 0.6, big: true }), 0, 1.90, -0.955));
    // 창틀 위 트럭 앞판(빔 위 가림)
    truck.add(mesh(new THREE.BoxGeometry(2.95, 0.42, 0.10), std(0x1d1610, { rough: 0.95 }), 0, 2.21, -1.0));
    // 위쪽 가림판 (빔 위로 트럭 내부)
    // 카운터 앞판
    truck.add(mesh(new THREE.BoxGeometry(4.8, 0.5, 0.06), std(0x2c2016, { rough: 0.9 }), 0, 0.62, 1.02));

    // 위쪽 비닐 천막 어닝 (돌풍 때 펄럭임)
    const awnTex = canvasTex(256, 64, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(210,228,255,0.85)'); g.addColorStop(1, 'rgba(170,198,240,0.55)');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(255,255,255,0.35)';
      for (let k = 0; k < 8; k++) x.fillRect(k * 32, 0, 12, h);
      x.strokeStyle = 'rgba(120,150,200,0.5)'; x.lineWidth = 2; x.strokeRect(1, 1, w - 2, h - 2);
    });
    const awnGeo = new THREE.PlaneGeometry(2.95, 0.52, 28, 4);
    const awnMat = new THREE.MeshStandardMaterial({ map: awnTex, color: 0xdbe8ff, transparent: true, opacity: 0.5, side: THREE.DoubleSide, roughness: 0.35, emissive: 0x2b3c5c, emissiveIntensity: 0.6, depthWrite: false });
    const awn = new THREE.Mesh(awnGeo, awnMat);
    awn.position.set(0, 1.855, -1.28); awn.rotation.x = -1.24;
    truck.add(awn); W.awning = awn;
    W.awningBase = Float32Array.from(awnGeo.attributes.position.array);

    // 전구 줄 (줄전구 13개 + 글로우)
    W.bulbs = [];
    const bulbCols = [0xffd66e, 0xff9a6b, 0xa8e6ff];
    for (let i = 0; i < 13; i++) {
      const u = i / 12, bx = -1.24 + u * 2.48;
      const sag = Math.sin(u * Math.PI) * 0.055;
      const by = 1.895 - sag, bz = -0.94;
      const col = bulbCols[i % 3];
      const b = mesh(new THREE.SphereGeometry(0.032, 8, 6), basic(col), bx, by, bz);
      truck.add(b);
      const spr = addGlowSprite(truck, glow, col, 0.26, bx, by, bz + 0.01, 0.85);
      W.bulbs.push({ mesh: b, glow: spr, ph: i * 0.7, col });
    }
  }

  // =============================================================
  // v19: 트럭 실내 — 스테인리스 환풍기 후드 · 천장 레일 조명 · 벽걸이 메뉴판/네온 · 작업대 좌우 소품
  //   · 모든 배치는 INTERIOR(월드 좌표)에 있고, 창문 시야·손님 얼굴·철판·쟁반·도마/기름병/쓰레기통/알바생·터치 영역을
  //     가리지 않는 자리(시야 상단 테두리·가로 와이드의 좌우 벽·작업대 가장자리)에만 둔다.
  // =============================================================
  {
    const I = INTERIOR;
    const inter = { hood: null, hoodGlow: [], rail: null, cans: [], canGlows: [], menuL: null, neonR: null, shelfR: null, props: {}, propGroups: [], menus: {} };
    W.interior = inter;

    // ---- 1) 스테인리스 환풍기 후드 ----
    //  · 앞쪽 립(후드 앞판)이 기존 창문 상단 빔(1.905~2.005) 자리를 그대로 덮는다 — 아래로 더 내려오지 않아 손님 머리·얼굴을 가리지 않는다
    const hoodFaceTex = canvasTex(1024, 96, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#e2e7ec'); g.addColorStop(0.35, '#c3cad3'); g.addColorStop(0.72, '#a7b0bb'); g.addColorStop(1, '#8d96a2');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      // 브러시 헤어라인
      let s = 77; const r01 = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
      for (let i = 0; i < 260; i++) { const y = r01() * h; x.strokeStyle = r01() < 0.5 ? 'rgba(255,255,255,0.13)' : 'rgba(60,70,86,0.12)'; x.lineWidth = 0.7 + r01(); x.beginPath(); x.moveTo(r01() * w, y); x.lineTo(r01() * w, y); x.stroke(); }
      // 환풍구 슬롯(어두운 그릴 줄) — 후드임을 한눈에 알 수 있는 디테일
      for (let k = 0; k < 9; k++) {
        const sx0 = 150 + k * 82;
        x.fillStyle = 'rgba(18,22,28,0.86)'; x.beginPath(); x.roundRect(sx0, 22, 58, 40, 7); x.fill();
        x.fillStyle = 'rgba(150,160,172,0.55)'; for (let j = 0; j < 3; j++) x.fillRect(sx0 + 6, 30 + j * 11, 46, 3);
      }
      // 리벳(스테인리스 나사 머리) 좌우 양 끝
      for (const rx of [34, 92, w - 92, w - 34]) for (const ry of [26, 70]) {
        const rg = x.createRadialGradient(rx - 3, ry - 3, 1, rx, ry, 11); rg.addColorStop(0, '#ffffff'); rg.addColorStop(0.55, '#aeb6c1'); rg.addColorStop(1, '#4c5560');
        x.fillStyle = rg; x.beginPath(); x.arc(rx, ry, 10, 0, Math.PI * 2); x.fill();
        x.strokeStyle = 'rgba(40,46,54,0.75)'; x.lineWidth = 2; x.beginPath(); x.moveTo(rx - 6, ry); x.lineTo(rx + 6, ry); x.stroke();
      }
      // 아래쪽 따뜻한 LED 스트립 반사
      const lg = x.createLinearGradient(0, h - 16, 0, h); lg.addColorStop(0, 'rgba(255,205,130,0)'); lg.addColorStop(1, 'rgba(255,196,112,0.85)');
      x.fillStyle = lg; x.fillRect(60, h - 16, w - 120, 16);
    });
    const hoodSteel = makeSteelMaterial(0x9aa3af, { rough: 0.34, metal: 0.9, env: 0.7 });
    const hoodFaceMat = new THREE.MeshStandardMaterial({ map: hoodFaceTex, roughness: 0.32, metalness: 0.82, envMap: steelEnv(), envMapIntensity: 0.9 });
    const lipW = I.hood.x1 - I.hood.x0, lipH = I.hood.lipY1 - I.hood.lipY0;
    const lip = new THREE.Mesh(new THREE.BoxGeometry(lipW, lipH, 0.05), hoodFaceMat);
    lip.position.set(0, (I.hood.lipY0 + I.hood.lipY1) / 2, I.hood.lipZ); lip.name = 'hoodLip';
    truck.add(lip); inter.hood = lip;
    // 후드 본체(빔 위로만 뻗는다 · 윗각도 와이드 뷰에서 스테인리스 캐노피가 살짝 보인다)
    const bodyH = I.hood.bodyY1 - I.hood.bodyY0, bodyD = I.hood.bodyZ1 - I.hood.bodyZ0;
    const hoodBody = mesh(new THREE.BoxGeometry(lipW, bodyH, bodyD), hoodSteel, 0, (I.hood.bodyY0 + I.hood.bodyY1) / 2, (I.hood.bodyZ0 + I.hood.bodyZ1) / 2);
    hoodBody.name = 'hoodBody'; truck.add(hoodBody); inter.hoodBody = hoodBody;
    // 후드 안쪽 어깨(비스듬한 스테인리스 스커트) — 립과 본체 사이 연결
    const skirt = mesh(new THREE.BoxGeometry(lipW - 0.06, 0.028, 0.12), hoodSteel, 0, I.hood.lipY1 + 0.01, I.hood.lipZ - 0.06);
    skirt.rotation.x = -0.42; truck.add(skirt);
    // 후드 LED 스트립(따뜻한 빛 띠) + 은은한 글로우
    const led = mesh(new THREE.BoxGeometry(lipW - 0.30, 0.012, 0.012), basic(0xffd58c), 0, I.hood.lipY0 + 0.004, I.hood.lipZ + 0.020);
    truck.add(led); inter.hoodLed = led;
    for (const gx of [-0.98, -0.36, 0.36, 0.98]) inter.hoodGlow.push(addGlowSprite(truck, glow, 0xffb860, 0.22, gx, I.hood.lipY0 + 0.03, I.hood.lipZ + 0.04, 0.12));

    // ---- 2) 천장 레일 조명 — 후드 립 앞면에 붙은 얇은 스테인리스 레일 + 트랙 스팟 4개 ----
    //   · 후드 립 높이(1.905~2.025) 안에만 있어 창문·손님 머리·얼굴을 전혀 가리지 않는다
    const railLen = I.rail.x1 - I.rail.x0;
    const rail = mesh(new THREE.CylinderGeometry(0.010, 0.010, railLen, 8), hoodSteel, 0, I.rail.y, I.rail.z + 0.028); rail.rotation.z = Math.PI / 2; truck.add(rail); inter.rail = rail;
    const canBody = new THREE.CylinderGeometry(0.024, 0.027, 0.052, 12);
    const canLens = basic(0xffe2a8);
    for (let i = 0; i < I.rail.canX.length; i++) {
      const cx = I.rail.canX[i];
      const cg = new THREE.Group(); cg.position.set(cx, I.rail.canY, I.rail.canZ + 0.028); cg.rotation.x = Math.PI / 2 - 0.35;   // 앞쪽(+z)·약간 아래로 향한 스팟
      cg.add(mesh(canBody, hoodSteel, 0, 0, 0));
      cg.add(mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.010, 12), canLens, 0, -0.030, 0));
      truck.add(cg); inter.cans.push(cg);
      inter.canGlows.push(addGlowSprite(truck, glow, 0xffc06a, 0.24, cx, I.rail.canY - 0.012, I.rail.canZ + 0.062, 0.7));
    }

    // ---- 3) 벽걸이 메뉴판(왼쪽 벽) + v20 세로용 컴팩트 메뉴판 — CanvasTexture 한글 메뉴·가격 ----
    const MENU = [['꿀 호떡', '1,500', '#f6b13c'], ['씨앗 호떡', '2,000', '#d9a85c'], ['치즈 호떡', '2,500', '#ffd24a'], ['고구마 호떡', '3,000', '#e8895a']];
    // v29: 6종 메뉴(초코 바나나·아이스크림 해금)까지 한 판에 깔끔히 확장되도록 items 를 받아 다시 그리는 draw 함수
    const JFONT = 'Jua, "Noto Sans KR", sans-serif';
    const fitMenuFont = (x, text, weight, size, maxW, minSize) => { let sz = size; x.font = weight + ' ' + sz + 'px ' + JFONT; while (sz > (minSize || 12) && x.measureText(text).width > maxW) { sz -= 1; x.font = weight + ' ' + sz + 'px ' + JFONT; } return sz; };
    let menuTitle = '달콤 호떡 메뉴', shopName = '', shopImg = null;   // 메뉴판·네온이 함께 쓴다
    const drawMenuW = (x, w, h, items) => {
      const list = (items && items.length) ? items : MENU; const n = Math.max(1, list.length);
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#18332a'); g.addColorStop(1, '#0c1c16');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#c9a35c'; x.lineWidth = 16; x.strokeRect(8, 8, w - 16, h - 16);
      x.strokeStyle = 'rgba(255,255,255,0.08)'; x.lineWidth = 2; x.strokeRect(20, 20, w - 40, h - 40);
      x.textAlign = 'center'; x.textBaseline = 'alphabetic';
      x.fillStyle = '#ffe28a'; x.font = '900 ' + (n > 4 ? 50 : 58) + 'px ' + JFONT;
      if (shopName) fitMenuFont(x, menuTitle, 900, n > 4 ? 50 : 58, w - 90, 24);
      x.fillText(menuTitle, w / 2, n > 4 ? 78 : 88);
      x.strokeStyle = 'rgba(255,226,138,0.7)'; x.lineWidth = 4; x.beginPath(); x.moveTo(64, n > 4 ? 98 : 110); x.lineTo(w - 64, n > 4 ? 98 : 110); x.stroke();
      const top = n > 4 ? 106 : 122, bottom = h - 34, sp = (bottom - top) / n;
      const fs = Math.min(48, Math.round(sp * (n > 4 ? 0.76 : 0.70)));
      for (let i = 0; i < n; i++) {
        const [name, price, col] = list[i]; const y = top + sp * (i + 0.5) + fs * 0.32;
        x.beginPath(); x.arc(62, y - fs * 0.33, Math.max(9, fs * 0.29), 0, Math.PI * 2); x.fillStyle = col; x.fill();
        x.textAlign = 'left'; x.fillStyle = '#fff6df'; fitMenuFont(x, name, 800, fs, w - 92 - 150, 18); x.fillText(name, 92, y);
        x.textAlign = 'right'; x.fillStyle = '#ffe28a'; x.font = '900 ' + fs + 'px ' + JFONT; x.fillText(price + '원', w - 40, y);
      }
      x.textAlign = 'center'; x.fillStyle = 'rgba(255,240,210,0.8)'; x.font = '700 ' + (n > 4 ? 21 : 26) + 'px ' + JFONT;
      x.fillText('따끈따끈 · 주문 즉시 굽는 겨울 간식', w / 2, h - 14);
    };
    // v20: 세로 모드용 컴팩트 메뉴판 (256×448 · aspect 0.571) — 좁은 세로 띠에서도 읽히도록 이름/가격을 두 줄로 쌓는다 · v29: 6종 자동 축소
    const drawMenuP = (x, w, h, items) => {
      const list = (items && items.length) ? items : MENU; const n = Math.max(1, list.length);
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#18332a'); g.addColorStop(1, '#0c1c16');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#c9a35c'; x.lineWidth = 10; x.strokeRect(5, 5, w - 10, h - 10);
      x.strokeStyle = 'rgba(255,255,255,0.08)'; x.lineWidth = 2; x.strokeRect(13, 13, w - 26, h - 26);
      x.textAlign = 'center'; x.textBaseline = 'alphabetic';
      x.fillStyle = '#ffe28a'; fitMenuFont(x, menuTitle, 900, n > 4 ? 34 : 38, w - 40, 16);
      x.fillText(menuTitle, w / 2, 52);
      x.strokeStyle = 'rgba(255,226,138,0.7)'; x.lineWidth = 3; x.beginPath(); x.moveTo(22, 65); x.lineTo(w - 22, 65); x.stroke();
      const top = 68, bottom = h - 6, sp = (bottom - top) / n;
      const fs = Math.min(42, Math.round(sp * (n > 4 ? 0.46 : 0.47))), pf = Math.min(36, Math.round(sp * (n > 4 ? 0.40 : 0.40)));
      for (let i = 0; i < n; i++) {
        const [name, price, col] = list[i]; const y0 = top + sp * i;
        if (i > 0) { x.strokeStyle = 'rgba(255,226,138,0.22)'; x.lineWidth = 2; x.beginPath(); x.moveTo(22, y0 - 1); x.lineTo(w - 22, y0 - 1); x.stroke(); }
        x.beginPath(); x.arc(26, y0 + sp * 0.30, Math.max(7, sp * 0.13), 0, Math.PI * 2); x.fillStyle = col; x.fill();
        x.textAlign = 'left'; x.fillStyle = '#fff6df'; fitMenuFont(x, name, 800, fs, w - 44 - 10, 12);
        x.fillText(name, 44, y0 + sp * 0.46);
        x.fillStyle = '#ffe28a'; fitMenuFont(x, price + '원', 900, pf, w - 44 - 10, 11);
        x.fillText(price + '원', 44, y0 + sp * 0.46 + pf * 1.12);
      }
    };
    const menuTex = canvasTex(512, 448, (x, w, h) => drawMenuW(x, w, h, MENU));
    const menuTexP = canvasTex(256, 448, (x, w, h) => drawMenuP(x, w, h, MENU));
    const menuMat = new THREE.MeshStandardMaterial({ map: menuTex, emissiveMap: menuTex, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.7, metalness: 0.05 });
    inter.menus.L = { items: MENU, texture: menuTex, texturePortrait: menuTexP };
    // v29: 해금 메뉴에 맞춰 4종 → 6종까지 3D 메뉴판 텍스처를 다시 그린다
    inter.setMenus = (items) => {
      const list = (items && items.length) ? items : MENU;
      const redraw = (tex, fn, w, h) => { const c = tex.image; const cx = c.getContext('2d'); cx.clearRect(0, 0, w, h); fn(cx, w, h, list); tex.needsUpdate = true; };
      redraw(menuTex, drawMenuW, 512, 448); redraw(menuTexP, drawMenuP, 256, 448);
      inter.menus.L.items = list;
    };
    inter.menuTexW = menuTex; inter.menuTexP = menuTexP; inter.signMode = 'wall';
    const mw = I.menuL.x1 - I.menuL.x0, mh = I.menuL.y1 - I.menuL.y0, mcx = (I.menuL.x0 + I.menuL.x1) / 2, mcy = (I.menuL.y0 + I.menuL.y1) / 2;
    const menuG = new THREE.Group(); menuG.position.set(mcx, mcy, I.menuL.z);
    menuG.add(mesh(new THREE.BoxGeometry(mw + 0.05, mh + 0.05, 0.022), hoodSteel, 0, 0, 0));
    const menuPlane = mesh(new THREE.PlaneGeometry(mw - 0.03, mh - 0.03), menuMat, 0, 0, 0.0125); menuG.add(menuPlane);
    // 메뉴판 위 작은 스테인리스 사진등(아가리를 아래로) — 메뉴판 프레임 위 빌 위에서만 보인다
    const mlight = mesh(new THREE.CylinderGeometry(0.016, 0.020, mw * 0.72, 8), hoodSteel, 0, mh / 2 + 0.035, 0.045); mlight.rotation.z = Math.PI / 2; menuG.add(mlight);
    truck.add(menuG); inter.menuL = menuG; inter.menuMat = menuMat; inter.menuLight = mlight;

    // ---- 4) 오른쪽 벽 — 따뜻한 OPEN 네온 + 스테인리스 선반(종이컵·봉투) — 알바생(x 1.62) 서는 자리보다 바깥 ----
    const drawNeon = (x, w, h) => {
      x.shadowBlur = 0;
      x.fillStyle = '#1a0f0c'; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#ffcf7a'; x.lineWidth = 4; x.shadowColor = '#ff9b3c'; x.shadowBlur = 12; x.strokeRect(4, 4, w - 8, h - 8);
      const left = shopImg ? h - 6 : 8;
      if (shopImg) { x.shadowBlur = 0; x.drawImage(shopImg, 10, 10, h - 20, h - 20); }
      const cx = (left + w - 8) / 2, room = w - 8 - left - 8;
      const fit = (text, size) => { do { x.font = '900 ' + size + 'px Jua, "Noto Sans KR", sans-serif'; size -= 2; } while (x.measureText(text).width > room && size > 14); };
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffe6b0'; x.shadowColor = '#ff8a2a'; x.shadowBlur = 18;
      if (shopName) { fit(shopName, 44); x.fillText(shopName, cx, h * 0.38); fit('OPEN', 28); x.fillText('OPEN', cx, h * 0.73); }
      else if (shopImg) { fit('OPEN', 50); x.fillText('OPEN', cx, h / 2 + 3); }
      else { x.font = '900 50px Jua, "Noto Sans KR", sans-serif'; x.fillText('호떡 OPEN', w / 2, h / 2 + 3); }
    };
    const neonTex = canvasTex(256, 104, drawNeon);
    const nw = I.neonR.x1 - I.neonR.x0, nh = I.neonR.y1 - I.neonR.y0, ncx = (I.neonR.x0 + I.neonR.x1) / 2, ncy = (I.neonR.y0 + I.neonR.y1) / 2;
    const neon = mesh(new THREE.PlaneGeometry(nw, nh), new THREE.MeshBasicMaterial({ map: neonTex, transparent: true }), ncx, ncy, I.neonR.z + 0.014);
    truck.add(neon); inter.neonR = neon;
    inter.neonGlow = addGlowSprite(truck, glow, 0xff9a4a, 1.15, ncx, ncy, I.neonR.z + 0.03, 0.3);
    // 왼쪽 벽 메뉴판 아래 스테인리스 선반(컵·봉투)
    const shW = I.shelfL.x1 - I.shelfL.x0, shZ = (I.shelfL.z0 + I.shelfL.z1) / 2, shD = I.shelfL.z1 - I.shelfL.z0, shCx = (I.shelfL.x0 + I.shelfL.x1) / 2;
    const shelfG = new THREE.Group();
    shelfG.add(mesh(new THREE.BoxGeometry(shW, 0.026, shD), hoodSteel, shCx, I.shelfL.y, shZ));
    for (const bx of [I.shelfL.x0 + 0.08, I.shelfL.x1 - 0.08]) shelfG.add(mesh(new THREE.BoxGeometry(0.02, 0.10, shD * 0.6), hoodSteel, bx, I.shelfL.y - 0.055, shZ - 0.03));
    truck.add(shelfG); inter.shelfL = shelfG;

    // 공용 소품 재질 (종이컵·크라프트 봉투·유리 양념통)
    const cupTex = canvasTex(64, 64, (x, w, h) => {
      x.fillStyle = '#f7f2e6'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#c98d4a'; x.fillRect(0, 22, w, 12);
      x.fillStyle = 'rgba(120,80,30,0.35)'; for (let k = 0; k < 5; k++) x.fillRect(0, 44 + k * 4, w, 2);
      x.fillStyle = 'rgba(110,70,24,0.5)'; for (let k = 0; k < 3; k++) x.fillRect(0, 12 + k * 4, w, 1.6);
      x.fillStyle = 'rgba(255,255,255,0.6)'; x.fillRect(0, 0, w, 5);
    });
    const cupKraftTex = canvasTex(64, 64, (x, w, h) => {
      x.fillStyle = '#c9965a'; x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(90,55,22,0.35)'; for (let k = 0; k < 6; k++) x.fillRect(0, 34 + k * 5, w, 2);
      x.fillStyle = 'rgba(255,235,200,0.35)'; x.fillRect(0, 0, w, 5);
    });
    const cupMatW = new THREE.MeshStandardMaterial({ map: cupTex, roughness: 0.88 });
    const cupMatK = new THREE.MeshStandardMaterial({ map: cupKraftTex, roughness: 0.9 });
    // 가게 이름 · 내 그림 → 네온 간판, 메뉴판 제목, 쌓인 종이컵
    const cupBase = [cupTex.image, cupKraftTex.image].map((c) => { const b = document.createElement('canvas'); b.width = c.width; b.height = c.height; b.getContext('2d').drawImage(c, 0, 0); return b; });
    inter.setShop = (name, img) => {
      shopName = name || ''; shopImg = img || null; menuTitle = shopName || '달콤 호떡 메뉴';
      const nc = neonTex.image; drawNeon(nc.getContext('2d'), nc.width, nc.height); neonTex.needsUpdate = true;
      inter.setMenus(inter.menus.L.items);
      [cupTex, cupKraftTex].forEach((tex, i) => {
        const c = tex.image, x = c.getContext('2d');
        x.drawImage(cupBase[i], 0, 0);
        if (shopImg) for (let k = 0; k < 3; k++) x.drawImage(shopImg, 4 + k * 22, 16, 17, 30);
        tex.needsUpdate = true;
      });
      inter.shop = { name: shopName, art: !!shopImg };
    };
    const kraftMat = std(0xc39258, { rough: 0.92 });
    function makeCupStack(x, y, z, n, h, mat, rad) {
      // v19: 컵 쌓임 홈은 텍스처의 가로 줄로 표현(토러스 링 메쉬 n-1개 제거 → 드로우 콜 절약)
      const g = new THREE.Group(); g.position.set(x, y, z);
      const r0 = rad || 0.040;
      g.add(mesh(new THREE.CylinderGeometry(r0, r0 * 0.78, h, 12), mat, 0, h / 2, 0));
      return g;
    }
    // 선반 위 — 종이컵 2스택 + 크라프트 봉투
    const shStack1 = makeCupStack(I.shelfL.x0 + 0.15, I.shelfL.y + 0.013, shZ, 5, 0.12, cupMatW, 0.040); truck.add(shStack1); inter.propGroups.push({ key: 'shelfCupsA', g: shStack1 });
    const shStack2 = makeCupStack(I.shelfL.x0 + 0.27, I.shelfL.y + 0.013, shZ + 0.01, 4, 0.10, cupMatK, 0.040); truck.add(shStack2); inter.propGroups.push({ key: 'shelfCupsB', g: shStack2 });
    const shBag = new THREE.Group(); shBag.position.set(I.shelfL.x1 - 0.20, I.shelfL.y + 0.013, shZ);
    for (let k = 0; k < 4; k++) { const bg = mesh(new THREE.BoxGeometry(0.15, 0.13, 0.010), kraftMat, (k - 1.5) * 0.016, 0.065, (k % 2) * 0.01); bg.rotation.z = (k - 1.5) * 0.03; shBag.add(bg); }
    truck.add(shBag); inter.propGroups.push({ key: 'shelfBags', g: shBag });

    // ---- 5) (v31: 작업대 오른쪽 가장자리 소품 자리는 🧂 시나몬 병 도구 · 기름 게이지가 차지한다 — 꽂이·작은 커스 스택은 제거) ----

    // ---- 6) 작업대 왼쪽 가장자리 소품 (도마 왼쪽 · 세로에서는 화면 밖) — 종이컵 스택·봉투 꽂이 ----
    const csA = makeCupStack(-0.80, 0.92, 0.46, 9, 0.20, cupMatW, 0.042); truck.add(csA); inter.props.cupStackA = csA; inter.propGroups.push({ key: 'cupStackA', g: csA });
    const csB = makeCupStack(-0.92, 0.92, 0.40, 8, 0.17, cupMatK, 0.042); truck.add(csB); inter.props.cupStackB = csB; inter.propGroups.push({ key: 'cupStackB', g: csB });
    const bh = new THREE.Group(); bh.position.set(-0.88, 0.92, 0.285);
    bh.add(mesh(new THREE.BoxGeometry(0.145, 0.012, 0.09), hoodSteel, 0, 0.006, 0));
    bh.add(mesh(new THREE.BoxGeometry(0.145, 0.07, 0.007), hoodSteel, 0, 0.041, 0.045));
    bh.add(mesh(new THREE.BoxGeometry(0.007, 0.07, 0.09), hoodSteel, -0.069, 0.041, 0));
    bh.add(mesh(new THREE.BoxGeometry(0.007, 0.07, 0.09), hoodSteel, 0.069, 0.041, 0));
    bh.add(mesh(new THREE.BoxGeometry(0.145, 0.07, 0.007), hoodSteel, 0, 0.041, -0.045));
    for (let k = 0; k < 4; k++) { const bg = mesh(new THREE.BoxGeometry(0.115, 0.165, 0.010), kraftMat, (k - 1.5) * 0.012, 0.0825, (k % 2) * 0.018); bg.rotation.x = 0.10 + (k % 2) * 0.04; bg.rotation.z = (k - 1.5) * 0.025; bh.add(bg); }
    truck.add(bh); inter.props.bagHolder = bh; inter.propGroups.push({ key: 'bagHolder', g: bh });

    // 소품 접지 그림자(작업대에 닿아 있는 느낌)
    const psh = [[-0.80, 0.46, 0.15], [-0.92, 0.40, 0.14], [-0.88, 0.285, 0.17]];
    for (const [sx, sz, sd] of psh) {
      const sh = makeBlobShadow(blob, sd, sd * 0.82, 0.36); sh.position.set(sx + 0.006, 0.9215, sz + 0.008); scene.add(sh); W.shadowCount.props = (W.shadowCount.props || 0) + 1;
    }
  }

  // ---------- v19: 3D 스테인리스 뒤집개 (뒤집기 모션용 — render.js updateTools 가 움직인다) ----------
  {
    const g = new THREE.Group();
    const bladeMat = makeSteelMaterial(0xdde2e8, { rough: 0.22, metal: 0.94, env: 1.35 });
    const woodMat = std(0x7a4a22, { rough: 0.62 });
    const blade = mesh(new THREE.BoxGeometry(0.115, 0.008, 0.155), bladeMat, 0, 0, -0.02); g.add(blade);
    const tip = mesh(new THREE.CylinderGeometry(0.0575, 0.0575, 0.008, 14), bladeMat, 0, 0, -0.0975); tip.rotation.x = Math.PI / 2; g.add(tip);
    // 목(넥) — 블레이드 뒤쪽에서 위로 꺾여 손잡이로
    const neck = mesh(new THREE.BoxGeometry(0.030, 0.008, 0.14), bladeMat, 0, 0.028, 0.10); neck.rotation.x = -0.42; g.add(neck);
    const handle = mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.17, 10), woodMat, 0, 0.085, 0.245); handle.rotation.x = Math.PI / 2 - 0.42; g.add(handle);
    const cap = mesh(new THREE.SphereGeometry(0.018, 8, 6), woodMat, 0, 0.118, 0.325); g.add(cap);
    // 블레이드에 붙은 기름 광택(은은한 하이라이트)
    const sheen = mesh(new THREE.BoxGeometry(0.07, 0.0015, 0.10), basic(0xfff2cc, { transparent: true, opacity: 0.35, additive: true }), 0, 0.0045, -0.03); g.add(sheen);
    g.visible = false; g.name = 'spatula'; g.scale.setScalar(1.5);
    scene.add(g); W.spatula = g;
  }

  // ---------- 무쇠 통철판 ----------
  const griddle = new THREE.Group(); W.griddle = griddle; scene.add(griddle);
  {
    const S = LAYOUT.slab;
    const w = S.x1 - S.x0, d = S.z1 - S.z0, cx = (S.x0 + S.x1) / 2, cz = (S.z0 + S.z1) / 2;
    // v14: 와이드 뷰에서 좌우로 넓히기 위해 철판 구성 요소 참조를 저장한다(baseSlabW 기준 비율로 scale·위치 갱신)
    const gp = W.griddleParts = { baseSlabW: w, handles: [] };
    const iron = std(0x2b2723, { rough: 0.52, metal: 0.55 });
    gp.body = mesh(new THREE.BoxGeometry(w, 0.10, d), iron, cx, 0.95, cz); griddle.add(gp.body);
    // v19: 철판 테두리·손잡이 — 브러시드 스테인리스(브러시 결 + 환경맵 반사)
    const rim = makeSteelMaterial(0x737c87, { rough: 0.4, metal: 0.88, env: 0.55, big: true });
    gp.rimL = mesh(new THREE.BoxGeometry(0.05, 0.045, d + 0.04), rim, S.x0 - 0.01, 1.012, cz); griddle.add(gp.rimL);
    gp.rimR = mesh(new THREE.BoxGeometry(0.05, 0.045, d + 0.04), rim, S.x1 + 0.01, 1.012, cz); griddle.add(gp.rimR);
    gp.rimT = mesh(new THREE.BoxGeometry(w + 0.06, 0.045, 0.05), rim, cx, 1.012, S.z0 - 0.01); griddle.add(gp.rimT);
    gp.rimB = mesh(new THREE.BoxGeometry(w + 0.06, 0.045, 0.05), rim, cx, 1.012, S.z1 + 0.01); griddle.add(gp.rimB);
    // 손잡이 2개 (옆면)
    for (const sx of [-1, 1]) {
      const h = mesh(new THREE.TorusGeometry(0.07, 0.016, 6, 12, Math.PI), makeSteelMaterial(0x828b97, { rough: 0.36, metal: 0.9, env: 0.6 }), sx * (w / 2 + 0.09), 0.985, cz);
      h.rotation.y = Math.PI / 2; griddle.add(h); gp.handles.push(h);
    }
    // 가운데 강불 화구 열기 글로우
    const heatTex = canvasTex(128, 128, (x, w2, h2) => {
      const g = x.createRadialGradient(w2 / 2, h2 / 2, 0, w2 / 2, h2 / 2, w2 / 2);
      g.addColorStop(0, 'rgba(255,150,60,0.85)'); g.addColorStop(0.45, 'rgba(255,100,30,0.42)'); g.addColorStop(0.8, 'rgba(180,50,10,0.14)'); g.addColorStop(1, 'rgba(120,30,0,0)');
      x.fillStyle = g; x.fillRect(0, 0, w2, h2);
    });
    const heat = new THREE.Mesh(new THREE.CircleGeometry(LAYOUT.zone.r * 1.85, 36), new THREE.MeshBasicMaterial({ map: heatTex, transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false }));
    heat.rotation.x = -Math.PI / 2; heat.position.set(LAYOUT.zone.x, 1.004, LAYOUT.zone.z); griddle.add(heat); W.heatGlow = heat;
    // 가장자리 보온 구역 은은한 링
    const edgeTex = canvasTex(128, 128, (x, w2, h2) => {
      x.strokeStyle = 'rgba(255,170,90,0.22)'; x.lineWidth = 5; x.beginPath(); x.arc(w2 / 2, h2 / 2, w2 * 0.40, 0, Math.PI * 2); x.stroke();
    });
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.14, d - 0.14), new THREE.MeshBasicMaterial({ map: edgeTex, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    edge.rotation.x = -Math.PI / 2; edge.position.set(cx, 1.0035, cz); griddle.add(edge); gp.edge = edge;

    // 기름 반사광 (기름 양에 따라 opacity)
    const oilTex = canvasTex(128, 128, (x, w2, h2) => {
      let s = 99; const r01 = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
      for (let k = 0; k < 46; k++) {
        const px = r01() * w2, py = r01() * h2, r = 3 + r01() * 14;
        const g = x.createRadialGradient(px, py, 0, px, py, r);
        g.addColorStop(0, 'rgba(255,214,110,0.42)'); g.addColorStop(1, 'rgba(255,180,60,0)');
        x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
      }
      // v14: 넓어진 철판 끝단까지 기름기가 고르게 돌도록 은은한 황금빛 바탕 한 겹 (opacity 가 기름양을 따라간다)
      x.fillStyle = 'rgba(255,205,95,0.16)'; x.fillRect(0, 0, w2, h2);
    });
    const oil = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.16, d - 0.16), new THREE.MeshBasicMaterial({ map: oilTex, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
    oil.rotation.x = -Math.PI / 2; oil.position.set(cx, 1.0055, cz); griddle.add(oil); W.oilSheen = oil; gp.oil = oil;
    // 기름 물결 링
    const ripple = new THREE.Mesh(new THREE.RingGeometry(0.10, 0.135, 28), new THREE.MeshBasicMaterial({ color: 0xffd45e, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    ripple.rotation.x = -Math.PI / 2; ripple.position.set(LAYOUT.zone.x, 1.0065, LAYOUT.zone.z); griddle.add(ripple); W.oilRipple = ripple;
  }

  // ---------- 작업대 — 도마(생반죽) · 식용유 병 · 보온 쟁반 · 쓰레기통 · 소화기 ----------
  const bench = new THREE.Group(); W.bench = bench; scene.add(bench);
  {
    const B = LAYOUT.bench;
    // 도마
    const bd = mesh(new THREE.BoxGeometry(B.board.w, 0.028, B.board.d), std(0xb98a52, { rough: 0.82 }), B.board.x, B.board.y + 0.014, B.board.z);
    bench.add(bd);
    // v10: 접지 그림자 — 도마
    const brdSh = makeBlobShadow(blob, B.board.w + 0.07, B.board.d + 0.06, 0.42); brdSh.position.set(B.board.x + 0.012, B.board.y + 0.002, B.board.z + 0.012); bench.add(brdSh); W.shadowCount.static++;
    bench.add(mesh(new THREE.BoxGeometry(B.board.w * 0.86, 0.006, B.board.d * 0.86), std(0xa5793f, { rough: 0.85 }), B.board.x, B.board.y + 0.031, B.board.z));
    // 생반죽 (도마 위) — v17: 호떡과 같은 빵·기름 구움 질감 텍스처 공유
    const dough = new THREE.Group(); dough.position.set(B.board.x, B.board.y + 0.032, B.board.z);
    const ball = mesh(new THREE.SphereGeometry(0.085, 16, 12), std(0xf3e3c2, { rough: 0.92, map: dTex.map, bumpMap: dTex.bumpMap, bumpScale: 0.45 }), 0, 0.052, 0);
    ball.scale.y = 0.62; dough.add(ball);
    const ball2 = mesh(new THREE.SphereGeometry(0.056, 10, 8), std(0xfbf4e2, { rough: 0.9, map: dTex.map }), -0.02, 0.085, 0.015);
    dough.add(ball2);
    bench.add(dough); W.doughBall = dough;
    W.doughBallMat = ball.material; W.doughBallMat2 = ball2.material;
    W.doughBallMatBase = ball.material.color.getHex(); W.doughBallMat2Base = ball2.material.color.getHex();
    // ===== v25: 도마 위 직접 빚기 3단계 소품 — 속(소) · 밀대 · 숟가루 · 오므린 꼭지 =====
    const boardFillMat = new THREE.MeshStandardMaterial({ color: 0xd98a1c, roughness: 0.42, metalness: 0.02, emissive: 0x3a2200, emissiveIntensity: 0.55 });
    const boardFill = new THREE.Group();
    const bf1 = mesh(new THREE.SphereGeometry(0.056, 14, 10), boardFillMat, 0, 0, 0); bf1.scale.set(1, 0.52, 1); boardFill.add(bf1);
    const bf2 = mesh(new THREE.SphereGeometry(0.050, 12, 8), boardFillMat, 0.020, 0.008, -0.012); bf2.scale.set(1, 0.56, 1); boardFill.add(bf2);
    boardFill.position.set(B.board.x, B.board.y + 0.032, B.board.z);
    boardFill.visible = false; bench.add(boardFill);
    W.boardFill = boardFill; W.boardFillMat = boardFillMat; W.boardFillParts = [bf1, bf2];
    // v29: 도마 위 속 재료별 3D 입자/토핑 메쉬 (꿀 시럽 광택 · 씨앗 알갱이 · 치즈 덩어리 · 고구마 앙금 · 초코+바나나 · 아이스크림 스쿱)
    W.boardFillBits = {};
    for (const fid of ['honey', 'seed', 'cheese', 'sweet', 'choco', 'icecream']) {
      const fb = makeItemToppings(fid);
      fb.visible = false; fb.scale.setScalar(0.060);
      bench.add(fb); W.boardFillBits[fid] = fb;
    }
    // 밀대(반죽 펴기)
    const roller = new THREE.Group();
    const rMat = std(0xd2a56a, { rough: 0.72 });
    const rBody = mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.235, 12), rMat, 0, 0, 0); rBody.rotation.z = Math.PI / 2; roller.add(rBody);
    for (const sx of [-0.145, 0.145]) { const hnd = mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.05, 8), std(0x8a5a2c, { rough: 0.75 }), sx, 0, 0); hnd.rotation.z = Math.PI / 2; roller.add(hnd); }
    roller.position.set(B.board.x, B.board.y + 0.032 + 0.055, B.board.z);
    roller.visible = false; bench.add(roller); W.boardRoller = roller;
    // 속 숟가락(스테인리스)
    const spoon = new THREE.Group();
    const spSteel = makeSteelMaterial(0xd8dee6, { rough: 0.22, metal: 0.94, env: 1.2 });
    // v35: 진짜 숟가락 모양 — 납작한 머리 + 머리 가장자리에서 비스듬히 뻗는 자루(왼쪽 위)
    const spBowl = mesh(new THREE.SphereGeometry(0.034, 16, 10), spSteel, 0, 0, 0); spBowl.scale.set(1.3, 0.34, 1.0); spoon.add(spBowl);
    const hDir = new THREE.Vector3(-0.94, 0.34, 0).normalize();
    const spHandle = mesh(new THREE.CylinderGeometry(0.010, 0.0065, 0.165, 8), spSteel, 0, 0, 0);
    spHandle.position.copy(hDir).multiplyScalar(0.036 + 0.0825); spHandle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), hDir); spoon.add(spHandle);
    spoon.position.set(B.board.x, B.board.y + 0.032 + 0.11, B.board.z);
    spoon.visible = false; bench.add(spoon); W.boardSpoon = spoon;
    // v34: 스푼에 떠진 속재료 한 숟갈(스쿱 모션 동안만 보인다)
    const scoopBlobMat = new THREE.MeshStandardMaterial({ color: 0xd98a1c, roughness: 0.34, metalness: 0.02, emissive: 0x3a2200, emissiveIntensity: 0.55 });
    const scoopBlob = mesh(new THREE.SphereGeometry(0.024, 12, 9), scoopBlobMat, 0, 0.002, 0.004); scoopBlob.scale.set(1.0, 0.72, 1.05); scoopBlob.visible = false; spoon.add(scoopBlob);
    W.boardScoopBlob = scoopBlob; W.boardScoopBlobMat = scoopBlobMat;
    // 오므린 반죽 꼭지(접힌 주름)
    const boardKnot = mesh(new THREE.SphereGeometry(0.024, 10, 8), std(0xfbf4e2, { rough: 0.9, map: dTex.map }), B.board.x, B.board.y + 0.032 + 0.088, B.board.z);
    boardKnot.scale.set(1.25, 0.55, 1.25); boardKnot.visible = false; bench.add(boardKnot); W.boardKnot = boardKnot;

    // ===== v35: 속재료 통 — 재료마다 다른 통(꿀 병·씨앗 그릇·치즈 통·고구마 단지·초코 병·아이스크림 통) =====
    // 고른 재료의 통만 조리대에 보이고, 넣을 때는 render 가 통을 들어 올려 숟가락으로 퍼 담는다. 이름은 통 겉면 라벨에 인쇄.
    {
      const R = FILL_BOWL.r;
      const jarG = new THREE.Group(); jarG.position.set(FILL_BOWL.x, FILL_BOWL.y, FILL_BOWL.z);
      // 내용물 재질은 하나 — 색은 render 가 재료에 맞춰 바꾼다
      const fillMat = new THREE.MeshStandardMaterial({ color: 0xd98a1c, roughness: 0.28, metalness: 0.02, emissive: 0x4a2a00, emissiveIntensity: 0.45 });
      const labelTex = (txt) => canvasTex(256, 96, (x, w2, h2) => {
        x.fillStyle = '#fff6e2'; x.fillRect(0, 0, w2, h2);
        x.fillStyle = '#b9642a'; x.fillRect(0, 0, w2, 9); x.fillRect(0, h2 - 9, w2, 9);
        x.fillStyle = '#3a1f08'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.font = '900 ' + (txt.length > 2 ? 54 : 66) + 'px Jua, "Noto Sans KR", sans-serif';
        x.fillText(txt, w2 / 2, h2 / 2 + 3);
      });
      const addLabel = (g, txt, rTop, rBot, y, h) => {
        const m = new THREE.MeshBasicMaterial({ map: labelTex(txt), color: 0xe8e0d0 });
        const lb = mesh(new THREE.CylinderGeometry(rTop, rBot, h, 24, 1, true, -1.05, 2.1), m, 0, y, 0); g.add(lb);
      };
      const ring = (r, tube, mat, y) => { const t = mesh(new THREE.TorusGeometry(r, tube, 7, 26), mat, 0, y, 0); t.rotation.x = Math.PI / 2; return t; };
      let seedN = 7; const rnd = () => { seedN = (seedN * 1664525 + 1013904223) >>> 0; return seedN / 4294967296; };
      // 유리병(꿀·초코)
      const glassJar = (name) => {
        const g = new THREE.Group(); const r = R * 0.80, h = 0.112;
        const glass = new THREE.MeshStandardMaterial({ color: 0xdff2ff, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide });
        const inner = mesh(new THREE.CylinderGeometry(r * 0.90, r * 0.86, h * 0.76, 24), fillMat, 0, h * 0.40, 0); g.add(inner);
        const top = mesh(new THREE.SphereGeometry(r * 0.88, 18, 8), fillMat, 0, h * 0.775, 0); top.scale.y = 0.13; g.add(top);
        const shell = mesh(new THREE.CylinderGeometry(r, r * 0.95, h, 26, 1, true), glass, 0, h / 2, 0); shell.renderOrder = 2; g.add(shell);
        g.add(ring(r, 0.0075, std(0xf2f7fb, { rough: 0.15, metal: 0.4 }), h));
        g.add(ring(r * 0.95, 0.005, std(0xcfdde8, { rough: 0.2, metal: 0.4 }), 0.006));
        addLabel(g, name, r * 1.03, r * 1.0, h * 0.40, 0.060);
        return { g, top: h };
      };
      // 그릇·단지·통 (씨앗·치즈·고구마·아이스크림)
      const pot = (name, bodyColor, rimColor, h, bits) => {
        const g = new THREE.Group(); const rT = R, rB = R * 0.72;
        g.add(mesh(new THREE.CylinderGeometry(rT, rB, h, 26, 1, true), std(bodyColor, { rough: 0.62, side: THREE.DoubleSide }), 0, h / 2, 0));
        const bot = mesh(new THREE.CircleGeometry(rB, 24), std(bodyColor, { rough: 0.7 }), 0, 0.003, 0); bot.rotation.x = -Math.PI / 2; g.add(bot);
        g.add(ring(rT, 0.0085, std(rimColor, { rough: 0.4 }), h));
        const heap = mesh(new THREE.SphereGeometry(rT * 0.90, 20, 10), fillMat, 0, h * 0.78, 0); heap.scale.y = 0.34; g.add(heap);
        if (bits) bits(g, h * 0.78, rT * 0.78, rT * 0.90 * 0.34);
        addLabel(g, name, rB + (rT - rB) * 0.90 + 0.003, rB + (rT - rB) * 0.06 + 0.003, h * 0.48, h * 0.84);
        return { g, top: h + 0.012 };
      };
      // 통 위에 흩뿌린 알갱이
      const scatter = (n, geo, mats, sx, sy, sz, lift) => (g, y0, rr, hh) => {
        for (let i = 0; i < n; i++) {
          const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * rr;
          const m = mesh(geo, mats[i % mats.length], Math.cos(a) * d, y0 + hh * Math.sqrt(Math.max(0, 1 - (d / rr) * (d / rr) * 0.8)) + lift, Math.sin(a) * d);
          m.scale.set(sx, sy, sz); m.rotation.set(rnd() * 0.7 - 0.35, rnd() * Math.PI, rnd() * 0.7 - 0.35); g.add(m);
        }
      };
      const sph = new THREE.SphereGeometry(1, 7, 5), box = new THREE.BoxGeometry(1, 1, 1);
      const kinds = {
        honey: glassJar('꿀'),
        seed: pot('씨앗', 0xa9713a, 0xd09a5c, 0.084, scatter(34, sph, [std(0x4b3418, { rough: 0.6 }), std(0xe9d29a, { rough: 0.6 }), std(0x9a6a2e, { rough: 0.6 })], 0.0075, 0.0045, 0.012, 0.002)),
        cheese: pot('치즈', 0xf3f0e8, 0xf2b63c, 0.084, scatter(38, box, [std(0xffd84a, { rough: 0.45 }), std(0xffeb8a, { rough: 0.45 })], 0.026, 0.006, 0.0065, 0.004)),
        sweet: pot('고구마', 0x7a3f2a, 0xa35b3a, 0.086, scatter(10, box, [std(0xf08a3c, { rough: 0.6 }), std(0xffa94d, { rough: 0.6 })], 0.018, 0.012, 0.018, 0.002)),
        choco: glassJar('초코'),
        icecream: pot('아이스', 0x8fc7e8, 0xe9f6ff, 0.090, scatter(3, sph, [std(0xfff7ea, { rough: 0.5 })], 0.030, 0.024, 0.030, 0.006)),
      };
      const tops = {};
      for (const k in kinds) { kinds[k].g.visible = k === 'honey'; tops[k] = kinds[k].top; jarG.add(kinds[k].g); }
      bench.add(jarG); W.bowlProp = jarG; W.bowlFillMat = fillMat; W.fillJars = kinds; W.fillJarTops = tops;
      const bowlSh = makeBlobShadow(blob, 0.19, 0.18, 0.42); bowlSh.position.set(FILL_BOWL.x + 0.01, FILL_BOWL.y + 0.002, FILL_BOWL.z + 0.01); bench.add(bowlSh); W.bowlShadow = bowlSh;

      // 숟가락에서 떨어지는 것: 꿀·초코는 늘어지는 줄기, 씨앗·치즈는 알갱이, 고구마·아이스크림은 한 덩이
      const pourMat = new THREE.MeshStandardMaterial({ color: 0xf6b23c, roughness: 0.22, emissive: 0x6a4000, emissiveIntensity: 0.55 });
      const stream = mesh(new THREE.CylinderGeometry(0.009, 0.015, 1, 8), pourMat, 0, 0, 0); stream.visible = false; bench.add(stream);
      const drip = mesh(new THREE.SphereGeometry(0.018, 10, 8), pourMat, 0, 0, 0); drip.visible = false; bench.add(drip);
      const bitsM = [];
      for (let i = 0; i < 16; i++) { const m = mesh(box, pourMat, 0, 0, 0); m.visible = false; bench.add(m); bitsM.push(m); }
      W.fillPour = { mat: pourMat, stream, drip, bits: bitsM };
    }

    // 식용유 병
    const oilG = new THREE.Group(); oilG.position.set(B.oil.x, B.oil.y, B.oil.z);
    const oilMat = new THREE.MeshStandardMaterial({ color: 0xe8b32a, roughness: 0.3, metalness: 0.05, transparent: true, opacity: 0.9, emissive: 0x6b4a00, emissiveIntensity: 0.6 });
    oilG.add(mesh(new THREE.CylinderGeometry(0.042, 0.045, 0.15, 12), oilMat, 0, 0.075, 0));
    oilG.add(mesh(new THREE.CylinderGeometry(0.019, 0.04, 0.045, 12), oilMat, 0, 0.172, 0));
    oilG.add(mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.045, 8), std(0xd8a21e, { rough: 0.4, transparent: true, opacity: 0.9 }), 0, 0.215, 0));
    oilG.add(mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.024, 8), std(0xc7342a, { rough: 0.5 }), 0, 0.247, 0));
    oilG.add(mesh(new THREE.CylinderGeometry(0.0445, 0.046, 0.055, 12, 1, true), std(0xf6ecd2, { rough: 0.7, side: THREE.DoubleSide }), 0, 0.078, 0));
    // 손잡이
    const oh = mesh(new THREE.TorusGeometry(0.032, 0.009, 6, 10, Math.PI), std(0xc7342a, { rough: 0.5 }), 0, 0.16, -0.045); oh.rotation.y = Math.PI / 2; oilG.add(oh);
    bench.add(oilG); W.oilBottle = oilG; W.oilMat = oilMat;
    // v10: 접지 그림자 — 기름병
    const oilSh = makeBlobShadow(blob, 0.17, 0.14, 0.46); oilSh.position.set(B.oil.x + 0.008, B.oil.y + 0.002, B.oil.z + 0.008); bench.add(oilSh); W.shadowCount.static++;
    // v9: 기름 부족 시 기름병 주변 발광 하이라이트(은은한 황금빛 → 부족하면 펄스)
    W.oilGlow = addGlowSprite(oilG, glow, 0xffc83a, 0.44, 0, 0.12, 0, 0);
    W.oilGlowBase = 0.44;
    // 기름줄기 (붓는 동안만 보임) — v19: 얇은 금빛 줄기 + 은은한 글로우 + 떨어지는 기름방울 + 착지 스플래시
    const streamMat = new THREE.MeshBasicMaterial({ color: 0xffd45e, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });
    const stream = mesh(new THREE.CylinderGeometry(0.007, 0.017, 1.0, 8), streamMat, 0, 0, 0); stream.visible = false; stream.renderOrder = 3; bench.add(stream); W.oilStream = stream; W.oilStreamMat = streamMat;
    const streamGlow = mesh(new THREE.CylinderGeometry(0.026, 0.046, 1.0, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffb63c, transparent: true, opacity: 0.30, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 0, 0, 0);
    streamGlow.visible = false; streamGlow.renderOrder = 3; bench.add(streamGlow); W.oilStreamGlow = streamGlow;
    // 떨어지는 기름방울 (Points 24개 — spout → 철판 사이를 시간차로 흐른다)
    const DN = 24; const dpos = new Float32Array(DN * 3); for (let i = 0; i < DN; i++) dpos[i * 3 + 1] = -50;
    const dgeo = new THREE.BufferGeometry(); dgeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    W.oilDrops = new THREE.Points(dgeo, new THREE.PointsMaterial({ color: 0xffdc7a, size: 0.034, map: glow, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    W.oilDrops.userData = { N: DN, pos: dpos }; W.oilDrops.visible = false; W.oilDrops.frustumCulled = false; W.oilDrops.renderOrder = 3; bench.add(W.oilDrops);
    W.oilSplash = addGlowSprite(bench, glow, 0xffd678, 0.42, 0, 1.02, -0.40, 0);

    // (v11: 보온 쟁반은 손님 앞 카운터 턱으로 이동 — 아래 '손님 앞 보온 쟁반' 블록에서 만든다)

    // v34: 쓰레기통 — 누워 보이던 열린 원통 → 똑바로 선 스테인리스 페달 휴지통(몸통·뚜껑·꼭지 손잡이·발판·앞면 라벨·경칩)
    const trashG = new THREE.Group(); trashG.position.set(B.trash.x, B.trash.y, B.trash.z);
    const trashBodyM = makeSteelMaterial(0x8b96a4, { rough: 0.42, metal: 0.88, env: 0.62, big: true });
    const trashDarkM = std(0x262b34, { rough: 0.55, metal: 0.35 });
    // 몸통(위가 조금 넓은 원통 · 밑면 막힘)
    trashG.add(mesh(new THREE.CylinderGeometry(0.086, 0.074, 0.20, 22), trashBodyM, 0, 0.10, 0));
    // 바닥 고무 받침 링
    trashG.add(mesh(new THREE.CylinderGeometry(0.077, 0.081, 0.018, 22), std(0x1a1d23, { rough: 0.85 }), 0, 0.009, 0));
    // 상단 뚜껑 테두리 링 + 뚜껑 + 꼭지 손잡이
    trashG.add(mesh(new THREE.CylinderGeometry(0.094, 0.090, 0.024, 22), trashDarkM, 0, 0.212, 0));
    const trashLid = mesh(new THREE.CylinderGeometry(0.080, 0.094, 0.020, 22), trashDarkM, 0, 0.232, 0); trashG.add(trashLid);
    trashG.add(mesh(new THREE.CylinderGeometry(0.036, 0.040, 0.008, 16), trashDarkM, 0, 0.244, 0));
    trashG.add(mesh(new THREE.SphereGeometry(0.016, 10, 8), makeSteelMaterial(0xd2d9e2, { rough: 0.24, metal: 0.95, env: 1.05, big: true }), 0, 0.252, 0));
    // 뒤쪽 경칩
    trashG.add(mesh(new THREE.BoxGeometry(0.054, 0.022, 0.018), trashDarkM, 0, 0.214, -0.088));
    // 앞면 페달(밟는 발판) — 카메라 쪽(+z) 바닥
    trashG.add(mesh(new THREE.BoxGeometry(0.064, 0.012, 0.034), std(0x1a1d23, { rough: 0.62, metal: 0.4 }), 0, 0.012, 0.086));
    // 앞면 라벨 스티커(밝은 종이 + 어두운 띠 2줄)
    trashG.add(mesh(new THREE.BoxGeometry(0.074, 0.040, 0.006), std(0xf1e6cc, { rough: 0.88 }), 0, 0.140, 0.0835));
    trashG.add(mesh(new THREE.BoxGeometry(0.056, 0.007, 0.007), std(0x3a3f4a, { rough: 0.8 }), 0, 0.150, 0.0845));
    trashG.add(mesh(new THREE.BoxGeometry(0.044, 0.007, 0.007), std(0x3a3f4a, { rough: 0.8 }), 0, 0.132, 0.0845));
    bench.add(trashG); W.trashProp = trashG; W.trashLid = trashLid;
    // v10: 접지 그림자 — 쓰레기통
    const trashSh = makeBlobShadow(blob, 0.22, 0.21, 0.44); trashSh.position.set(B.trash.x + 0.010, B.trash.y + 0.002, B.trash.z + 0.010); bench.add(trashSh); W.shadowCount.static++;

    // 빨간 미니 소화기 (v37: 오른쪽 창문 기둥 안쪽 벽면에 브래킷으로 바짝 걸이)
    const extG = new THREE.Group(); extG.position.set(B.ext.x, B.ext.y, B.ext.z);
    const red = std(0xd8352a, { rough: 0.38, metal: 0.3, emissive: 0x4a0c08, emissiveIntensity: 0.7 });
    extG.add(mesh(new THREE.CylinderGeometry(0.058, 0.062, 0.30, 14), red, 0, 0, 0));
    extG.add(mesh(new THREE.SphereGeometry(0.058, 12, 8), red, 0, 0.15, 0)).scale.set(1, 0.55, 1);
    extG.add(mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.07, 8), std(0x2b2f36, { rough: 0.4, metal: 0.6 }), 0, 0.20, 0));
    extG.add(mesh(new THREE.BoxGeometry(0.10, 0.024, 0.03), std(0x2b2f36, { rough: 0.4, metal: 0.6 }), 0.02, 0.235, 0));
    // 호스 + 노즐
    const hosePts = [new THREE.Vector3(0.0, 0.22, 0.0), new THREE.Vector3(-0.10, 0.16, 0.04), new THREE.Vector3(-0.15, -0.02, 0.09), new THREE.Vector3(-0.13, -0.13, 0.14)];
    const hose = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hosePts), 12, 0.012, 6), std(0x1d1f24, { rough: 0.5 }));
    extG.add(hose);
    extG.add(mesh(new THREE.CylinderGeometry(0.016, 0.022, 0.07, 8), std(0x262a30, { rough: 0.4, metal: 0.5 }), -0.13, -0.155, 0.15)).rotation.x = 0.5;
    extG.add(mesh(new THREE.CylinderGeometry(0.0605, 0.062, 0.05, 14, 1, true), std(0xf6ecd2, { rough: 0.7, side: THREE.DoubleSide }), 0, 0.01, 0));
    // 벽걸이 브래킷 — 기둥 벽면에 밀착하는 뒤판 + 몸체를 감싸는 고정 밴드 + 연결 암
    const bkMat = std(0x2b2f36, { rough: 0.5, metal: 0.5 });
    extG.add(mesh(new THREE.BoxGeometry(0.10, 0.17, 0.016), bkMat, 0, -0.01, -0.092));                        // 뒤판(뒷면 z −0.10 = 기둥 앞면 · 폭 0.10 은 기둥 0.11 안에 들어옴)
    extG.add(mesh(new THREE.BoxGeometry(0.10, 0.03, 0.06), bkMat, 0, -0.03, -0.07));                          // 연결 암
    extG.add(mesh(new THREE.CylinderGeometry(0.0645, 0.0645, 0.028, 14, 1, true), std(0x23262b, { rough: 0.45, metal: 0.55, side: THREE.DoubleSide }), 0, -0.03, 0));  // 몸체 고정 밴드
    bench.add(extG); W.extinguisher = extG;
    W.extNozzleLocal = new THREE.Vector3(-0.13, -0.19, 0.17);
    // 분말 파티클 (분사 중에만)
    const PN = 70;
    const ppos = new Float32Array(PN * 3);
    const pgeo = new THREE.BufferGeometry(); pgeo.setAttribute('position', new THREE.BufferAttribute(ppos, 3));
    W.powder = new THREE.Points(pgeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.075, map: flake, transparent: true, opacity: 0.9, depthWrite: false }));
    W.powder.visible = false; W.powder.userData = { N: PN, pos: ppos, seeds: Array.from({ length: PN }, () => [Math.random(), Math.random(), Math.random()]) };
    scene.add(W.powder);
  }

  // ---------- v11: 손님 앞 보온 쟁반 (창문 앞 서빙 선반) ----------
  //  · 철판 뒤쪽·창문 바로 앞 창틀 턱에 놓인 스테인리스 서빙 트레이 — 손님들이 바로 앞에서 본다
  //  · 미니 호떡 10칸(2줄 × 5): 재료별 도우 색 + 토핑(꿀·씨앗·치즈·고구마)으로 무슨 맛인지 구분, 바삭하면 작은 불꽃
  {
    const T = LAYOUT.tray;
    const trayG = new THREE.Group(); trayG.position.set(T.x, T.y, T.z);
    // 트레이 판 + 살짝 내려앉은 안쪽 바닥
    // v19: 브러시드 스테인리스 쟁반(판·테두리·브래킷)
    trayG.add(mesh(new THREE.BoxGeometry(T.w, 0.020, T.d), makeSteelMaterial(0x7f8894, { rough: 0.34, metal: 0.9, env: 0.6 }), 0, 0.010, 0));
    trayG.add(mesh(new THREE.BoxGeometry(T.w - 0.04, 0.006, T.d - 0.04), makeSteelMaterial(0x76808c, { rough: 0.42, metal: 0.82, env: 0.8 }), 0, 0.021, 0));
    // 테두리 턱(앞·뒤·좌·우) — 스테인리스 (호떡이 잘 보이게 낮은 턱)
    for (const [sx, sz, lw, ld] of [[0, -T.d / 2, T.w, 0.018], [0, T.d / 2, T.w, 0.018], [-T.w / 2, 0, 0.018, T.d], [T.w / 2, 0, 0.018, T.d]]) {
      trayG.add(mesh(new THREE.BoxGeometry(lw, 0.026, ld), makeSteelMaterial(0x98a1ad, { rough: 0.28, metal: 0.92, env: 0.7 }), sx, 0.024, sz));
    }
    // 창틀 선반에 얹힌 받침 브래킷 2개
    for (const sx of [-0.30, 0.30]) trayG.add(mesh(new THREE.BoxGeometry(0.05, 0.045, T.d * 0.8), makeSteelMaterial(0x6c747f, { rough: 0.5, metal: 0.75, env: 0.7 }), sx, -0.020, -0.02));
    // 은은한 보온 불빛 (따뜻한 주황)
    W.trayGlow = addGlowSprite(trayG, glow, 0xffb050, 0.55, 0, 0.06, 0, 0.20);
    // v11: 미니 호떡 10칸 → v29: 최대 12칸 (2줄 × 6) — 실제 S.tray 개수·재료만큼 보인다
    W.trayMini = [];
    for (let i = 0; i < 12; i++) {
      const col = i % 6, row = Math.floor(i / 6);
      const g = new THREE.Group();
      const mat = std(0xf3c465, { rough: 0.60, map: dTex.map, bumpMap: dTex.bumpMap, bumpScale: 0.5 });
      g.add(mesh(new THREE.CylinderGeometry(0.040, 0.043, 0.022, 14), mat, 0, 0, 0));
      // 토핑 6종 — 재료마다 하나만 보인다
      const honeyT = mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.008, 12), std(0xd98a1c, { rough: 0.22, emissive: 0x5a2c00, emissiveIntensity: 0.8 }), 0, 0.014, 0);
      const seedT = new THREE.Group();
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + 0.35; seedT.add(mesh(new THREE.SphereGeometry(0.007, 6, 4), std(0x3d2410, { rough: 0.85 }), Math.cos(a) * 0.021, 0.014, Math.sin(a) * 0.021)); }
      seedT.add(mesh(new THREE.SphereGeometry(0.008, 6, 4), std(0x3d2410, { rough: 0.85 }), 0, 0.015, 0));
      const cheeseT = new THREE.Group();
      cheeseT.add(mesh(new THREE.CylinderGeometry(0.023, 0.025, 0.008, 12), std(0xffd23a, { rough: 0.32, emissive: 0x6a4c00, emissiveIntensity: 0.85 }), 0, 0.014, 0));
      cheeseT.add(mesh(new THREE.BoxGeometry(0.015, 0.013, 0.015), std(0xffe680, { rough: 0.4, emissive: 0x6a5000, emissiveIntensity: 0.75 }), 0.010, 0.022, -0.004));
      const sweetT = new THREE.Group();
      sweetT.add(mesh(new THREE.CylinderGeometry(0.021, 0.023, 0.008, 12), std(0x9a4fd0, { rough: 0.3, emissive: 0x3a1560, emissiveIntensity: 0.8 }), 0, 0.014, 0));
      const swirl = mesh(new THREE.TorusGeometry(0.013, 0.004, 6, 12), std(0xf0a24a, { rough: 0.4, emissive: 0x5a2c00, emissiveIntensity: 0.5 }), 0, 0.019, 0); swirl.rotation.x = Math.PI / 2; sweetT.add(swirl);
      // v29: 초코 바나나 — 진한 초코 + 노란 바나나 조각
      const chocoT = new THREE.Group();
      chocoT.add(mesh(new THREE.CylinderGeometry(0.023, 0.025, 0.009, 12), std(0x4a2812, { rough: 0.2, emissive: 0x2a1204, emissiveIntensity: 0.7 }), 0, 0.015, 0));
      chocoT.add(mesh(new THREE.BoxGeometry(0.016, 0.010, 0.016), std(0xffe04a, { rough: 0.5, emissive: 0x6a5000, emissiveIntensity: 0.6 }), 0.012, 0.024, 0.004));
      chocoT.add(mesh(new THREE.SphereGeometry(0.008, 6, 4), std(0xffe04a, { rough: 0.5, emissive: 0x6a5000, emissiveIntensity: 0.6 }), -0.012, 0.023, -0.005));
      // v29: 아이스크림 — 하얀 수프 + 체리
      const icecreamT = new THREE.Group();
      icecreamT.add(mesh(new THREE.SphereGeometry(0.026, 10, 8), std(0xfff7e8, { rough: 0.46, emissive: 0x555044, emissiveIntensity: 0.4 }), 0, 0.022, 0)).scale.set(1, 0.8, 1);
      icecreamT.add(mesh(new THREE.SphereGeometry(0.007, 6, 4), std(0xd93636, { rough: 0.25, emissive: 0x4a0808, emissiveIntensity: 0.5 }), 0, 0.041, 0));
      // v30: ✨ 시나몬 토핑 — 갈색 시나몬 가루가 얹힌 모습 (cup.cinna 일 때만 보인다)
      const cinnaT = new THREE.Group();
      const cDust = mesh(new THREE.SphereGeometry(0.030, 10, 6), std(0x8b5a2b, { rough: 0.86, emissive: 0x2a1608, emissiveIntensity: 0.45 }), 0, 0.016, 0);
      cDust.scale.set(1.05, 0.34, 0.85); cinnaT.add(cDust);
      const cSeeds = [[-0.014, 0.026, 0.012, 0x6f4520], [0.010, 0.026, -0.010, 0xa86b34], [0.002, 0.028, 0.016, 0xd9a25a], [-0.010, 0.027, -0.014, 0xa86b34], [0.016, 0.025, 0.004, 0x6f4520]];
      for (const [sx, sy, sz, col] of cSeeds) cinnaT.add(mesh(new THREE.SphereGeometry(0.0042, 6, 4), std(col, { rough: 0.92 }), sx, sy, sz));
      cinnaT.visible = false;
      // v32: 🍯 꿀+ 토핑 — 진한 호박빛 꿀 시럽 (cup.honeyPlus 일 때만 보인다)
      const honeyPlusT = new THREE.Group();
      honeyPlusT.add(mesh(new THREE.CylinderGeometry(0.029, 0.031, 0.010, 12), std(0xffc21f, { rough: 0.1, emissive: 0x9a5a00, emissiveIntensity: 1.15 }), 0, 0.016, 0));
      honeyPlusT.add(mesh(new THREE.SphereGeometry(0.009, 6, 4), std(0xffe88a, { rough: 0.14, emissive: 0x8a6400, emissiveIntensity: 1.0 }), 0.016, 0.026, -0.008));
      honeyPlusT.add(mesh(new THREE.SphereGeometry(0.007, 6, 4), std(0xffe88a, { rough: 0.14, emissive: 0x8a6400, emissiveIntensity: 1.0 }), -0.014, 0.026, 0.010));
      honeyPlusT.visible = false;
      // 바삭(🔥) 호떡 — 작은 주황 불꼴 콘
      const flame = mesh(new THREE.ConeGeometry(0.013, 0.034, 6), basic(0xff9a2e), 0.030, 0.026, -0.020);
      // v18: 명품 황금 호떡(올 퍼펙트) — 미니 주위로 은은하게 도는 황금빛 광채(perfect 일 때만 표시)
      const halo = addGlowSprite(g, glow, 0xffe066, 0.285, 0, 0.022, 0, 0.0); halo.visible = false;
      g.add(honeyT, seedT, cheeseT, sweetT, chocoT, icecreamT, cinnaT, honeyPlusT, flame, halo);
      g.position.set(-0.35 + col * 0.14, 0.037 + row * 0.020, row === 0 ? -0.070 : 0.062);
      g.visible = false;
      g.userData = { mat, tops: { honey: honeyT, seed: seedT, cheese: cheeseT, sweet: sweetT, choco: chocoT, icecream: icecreamT }, honeyT, seedT, cheeseT, sweetT, chocoT, icecreamT, cinna: cinnaT, honeyPlus: honeyPlusT, flame, halo, col, row };
      trayG.add(g); W.trayMini.push(g);
    }
    scene.add(trayG); W.trayProp = trayG;
    // v11: 접지 그림자 — 손님 앞 쟁반 아래(창틀 선반 위)
    const traySh = makeBlobShadow(blob, T.w + 0.10, T.d + 0.06, 0.30); traySh.position.set(T.x, T.y + 0.001, T.z + 0.01); scene.add(traySh); W.trayShadow = traySh; W.shadowCount.static++;
  }

  // ---------- v25: 집게·종이컵 포장 마무리 3D 소품 (서빙할 때만 보인다) ----------
  //  · 종이컵(빨간 띠 + 크라프트 기름종이 봉투) · 반으로 접은 호떡 · 스테인리스 집게 두 쪽
  {
    const pg = new THREE.Group(); pg.visible = false; scene.add(pg);
    const cupG = new THREE.Group();
    const cupMat = std(0xf6ecd8, { rough: 0.82, side: THREE.DoubleSide });
    cupG.add(mesh(new THREE.CylinderGeometry(0.052, 0.040, 0.105, 16, 1, true), cupMat, 0, 0.052, 0));
    cupG.add(mesh(new THREE.CylinderGeometry(0.0525, 0.0475, 0.034, 16, 1, true), std(0xc8372a, { rough: 0.7, side: THREE.DoubleSide }), 0, 0.078, 0));
    cupG.add(mesh(new THREE.CylinderGeometry(0.047, 0.042, 0.050, 16, 1, true), std(0xd6b274, { rough: 0.88, side: THREE.DoubleSide }), 0, 0.033, 0));
    cupG.add(mesh(new THREE.CylinderGeometry(0.0405, 0.0405, 0.006, 14), std(0x3a2410, { rough: 0.9 }), 0, 0.004, 0));
    const rim = mesh(new THREE.TorusGeometry(0.052, 0.0035, 6, 18), std(0xf1e6cf, { rough: 0.8 }), 0, 0.104, 0); rim.rotation.x = Math.PI / 2; cupG.add(rim);
    pg.add(cupG);
    // 반으로 접은 호떡 (집게가 쥐고 컵에 쏙)
    const hotMat = new THREE.MeshStandardMaterial({ color: 0xd99a3e, roughness: 0.55, metalness: 0.02, map: dTex.map, bumpMap: dTex.bumpMap, bumpScale: 0.6, emissive: 0x3a2004, emissiveIntensity: 0.5 });
    const fold = new THREE.Group();
    const half = mesh(new THREE.SphereGeometry(1, 18, 12), hotMat, 0, 0, 0); half.scale.set(0.074, 0.030, 0.050); fold.add(half);
    const halfTop = mesh(new THREE.SphereGeometry(1, 18, 12), hotMat, 0, 0.004, 0); halfTop.scale.set(0.076, 0.022, 0.052); halfTop.visible = false; fold.add(halfTop);
    pg.add(fold);
    // 스테인리스 집게 — 두 쪽 블레이드가 V자로 벌/닫힌다
    const tongs = new THREE.Group();
    const tSt = makeSteelMaterial(0xd2d8df, { rough: 0.22, metal: 0.94, env: 1.3 });
    const bladeA = new THREE.Group(); bladeA.add(mesh(new THREE.BoxGeometry(0.012, 0.008, 0.215), tSt, 0, 0, 0.108)); bladeA.add(mesh(new THREE.BoxGeometry(0.036, 0.008, 0.040), tSt, 0, 0, 0.232));
    const bladeB = new THREE.Group(); bladeB.add(mesh(new THREE.BoxGeometry(0.012, 0.008, 0.215), tSt, 0, 0, 0.108)); bladeB.add(mesh(new THREE.BoxGeometry(0.036, 0.008, 0.040), tSt, 0, 0, 0.232));
    bladeB.rotation.y = 0.30; bladeA.rotation.y = -0.30;
    tongs.add(bladeA, bladeB);
    // 집게 손잡이 끝 고리
    tongs.add(mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.012, 8), tSt, 0, 0, -0.004));
    pg.add(tongs);
    W.pack = { group: pg, cup: cupG, cupMat, hotteok: fold, hotteokTop: halfTop, hotteokMat: hotMat, tongs, bladeA, bladeB };
  }

  // ---------- v31: 🧂 시나몬 상시 병 도구 — 조리대 위에 늘 놓인 3D 시나몬 병 (식용유 병과 비슷한 크기감 · 항상 보인다) ----------
  //  · 식용유 병처럼 늘 놓여 있고, 톡 탭(원터치)하거나 쟁반/철판 호떡 위로 끌어다 놓으면
  //    병이 그 호떡 위로 날아가 기울며 갈색 시나몬 가루를 뿌리고 제자리로 돌아온다 (render.updateCinna)
  {
    const CB = CINNA_BOTTLE;
    const g = new THREE.Group(); g.position.set(CB.x, CB.y, CB.z);
    const body = new THREE.Group(); g.add(body);
    const glass = std(0x8a5a2c, { rough: 0.22, metal: 0.1, transparent: true, opacity: 0.94, emissive: 0x2a1a08, emissiveIntensity: 0.5 });
    // 유리병 몸통 + 속 시나몬 가루
    body.add(mesh(new THREE.CylinderGeometry(0.041, 0.043, 0.132, 18), glass, 0, 0.066, 0));
    body.add(mesh(new THREE.CylinderGeometry(0.036, 0.037, 0.088, 16), std(0x7a4820, { rough: 0.75, emissive: 0x2a1608, emissiveIntensity: 0.4 }), 0, 0.050, 0));
    // '시나몬' 라벨 (한글 텍스처)
    const lblTex = canvasTex(256, 128, (x, w, h) => {
      x.fillStyle = '#f3e2bd'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#7a4a1c'; x.fillRect(0, 0, w, 14); x.fillRect(0, h - 14, w, 14);
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#5a3410';
      x.font = '900 62px Jua, "Noto Sans KR", sans-serif'; x.fillText('시나몬', w / 2, h / 2 + 2);
    });
    const lbl = mesh(new THREE.CylinderGeometry(0.0432, 0.0442, 0.060, 18, 1, true), new THREE.MeshStandardMaterial({ map: lblTex, roughness: 0.8 }), 0, 0.072, 0);
    lbl.rotation.y = Math.PI;
    body.add(lbl);
    // 어깨 + 황동 뚜껑(뿌리는 구멍 7개)
    body.add(mesh(new THREE.CylinderGeometry(0.041, 0.026, 0.034, 18), glass, 0, 0.149, 0));
    const capMat = std(0xd9a441, { rough: 0.28, metal: 0.72, emissive: 0x5a3a08, emissiveIntensity: 0.55 });
    body.add(mesh(new THREE.CylinderGeometry(0.030, 0.033, 0.030, 18), capMat, 0, 0.181, 0));
    body.add(mesh(new THREE.CylinderGeometry(0.026, 0.029, 0.014, 18), capMat, 0, 0.203, 0));
    body.add(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.004, 16), std(0x4a3418, { rough: 0.6 }), 0, 0.212, 0));
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; body.add(mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.006, 6), std(0x1a1008, { rough: 0.9 }), Math.cos(a) * 0.0135, 0.213, Math.sin(a) * 0.0135)); }
    body.add(mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.006, 6), std(0x1a1008, { rough: 0.9 }), 0, 0.213, 0));
    // 은은한 강조 후광 · 접지 그림자
    const halo = addGlowSprite(g, glow, 0xffc46a, 0.34, 0, 0.12, 0.02, 0.22);
    scene.add(g);
    const cSh = makeBlobShadow(blob, 0.15, 0.125, 0.44); cSh.position.set(CB.x + 0.008, CB.y + 0.002, CB.z + 0.008); scene.add(cSh); W.shadowCount.static++; W.cinnaShadow = cSh;
    // 뿌리는 동안 병 입구에서 호떡 위로 떨어지는 시나몬 가루 3D 포인트 (월드 좌표)
    const PN = 48;
    const ppos = new Float32Array(PN * 3); for (let i = 0; i < PN; i++) ppos[i * 3 + 1] = -9;
    const pgeo = new THREE.BufferGeometry(); pgeo.setAttribute('position', new THREE.BufferAttribute(ppos, 3));
    const powder = new THREE.Points(pgeo, new THREE.PointsMaterial({ color: 0xb47737, size: 0.018, transparent: true, opacity: 0.95, depthWrite: false }));
    powder.visible = false; powder.frustumCulled = false; scene.add(powder);
    W.cinnaTool = { group: g, body, halo, powder, powderN: PN, powderPos: ppos, powderData: [], home: { x: CB.x, y: CB.y, z: CB.z }, shadow: cSh };
  }

  // ---------- v29: 트럭 3D 업그레이드 3종 (🔥 손님 난로 · ✨ 황금 네온 간판 · 🍢 어묵·음료 매대) ----------
  //  · 시뮬레이터에서 해당 업그레이드를 보유하면 render.updateEnv 가 visible 을 켠다(세로에서도 화면에 걸리도록 위치 보정).
  {
    const upg = {};
    const iron = std(0x2b2f36, { rough: 0.55, metal: 0.45 });
    const ironL = std(0x9aa2ac, { rough: 0.4, metal: 0.8 });
    // 🔥 손님 난로 — 창밖 왼쪽 앞, 숯불 화로 + 굴뚝 (손님이 손 녹이며 기다리는 난로)
    const stove = new THREE.Group(); stove.position.set(-1.02, 0.05, -1.74); stove.visible = false;
    stove.add(mesh(new THREE.CylinderGeometry(0.20, 0.24, 0.74, 16), iron, 0, 0.37, 0));
    stove.add(mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.05, 16), std(0x3a3028, { rough: 0.7 }), 0, 0.76, 0));
    const ember = mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.05, 14), new THREE.MeshStandardMaterial({ color: 0xff7a1e, roughness: 0.5, emissive: 0xff5a10, emissiveIntensity: 1.4 }), 0, 0.79, 0);
    stove.add(ember);
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; const bar = mesh(new THREE.BoxGeometry(0.34, 0.016, 0.016), ironL, 0, 0.815, 0); bar.rotation.y = a; stove.add(bar); }
    stove.add(mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.78, 12), iron, 0.06, 1.16, -0.04));
    stove.add(mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.05, 12), iron, 0.06, 1.56, -0.04));
    const stoveGlow = addGlowSprite(stove, glow, 0xff8a3a, 1.15, 0, 0.80, 0, 0.85);
    const stoveSteam = addGlowSprite(stove, glow, 0xffd9a0, 0.55, 0.06, 1.66, -0.04, 0.32);
    scene.add(stove); upg.stove = stove; upg.stoveGlow = stoveGlow; upg.stoveSteam = stoveSteam;
    upg.stoveBox = new THREE.Box3().setFromObject(stove);

    // 🍢 어묵·음료 매대 — 창밖 오른쪽 옆, 김 나는 어묵 국물 냄비 + 음료 병이 놓인 매대
    const stand = new THREE.Group(); stand.position.set(1.16, 0.05, -1.66); stand.visible = false;
    const woodM = std(0x8a5a2c, { rough: 0.8 });
    const steelM = makeSteelMaterial(0xc6ccd4, { rough: 0.32, metal: 0.86, env: 0.8 });
    stand.add(mesh(new THREE.BoxGeometry(0.62, 0.70, 0.36), std(0x3a2a1a, { rough: 0.85 }), 0, 0.35, 0));
    stand.add(mesh(new THREE.BoxGeometry(0.68, 0.05, 0.42), woodM, 0, 0.725, 0));
    // 어묵 냄비 + 국물 + 어묵 꼬치들
    stand.add(mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.15, 16), steelM, -0.14, 0.82, 0.02));
    stand.add(mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.02, 16), std(0xd9a33a, { rough: 0.25, emissive: 0x5a3a00, emissiveIntensity: 0.5 }), -0.14, 0.895, 0.02));
    for (let i = 0; i < 4; i++) {
      const a = i * 1.6, rx = -0.14 + Math.cos(a) * 0.055, rz = 0.02 + Math.sin(a) * 0.055;
      const skewer = mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.36, 6), std(0xd8c08a, { rough: 0.8 }), rx, 1.02, rz); skewer.rotation.z = Math.cos(a) * 0.18; skewer.rotation.x = Math.sin(a) * 0.18; stand.add(skewer);
      const fish = mesh(new THREE.BoxGeometry(0.07, 0.045, 0.02), std(0xe0b060, { rough: 0.7, emissive: 0x4a2e08, emissiveIntensity: 0.35 }), rx * 1.35 - (-0.14) * 0.35 - 0.14, 1.06, rz); fish.rotation.z = skewer.rotation.z + 0.5; stand.add(fish);
    }
    const standSteam = addGlowSprite(stand, glow, 0xfff0d0, 0.72, -0.14, 1.20, 0.02, 0.42);
    // 음료 병 2개 + 컵
    stand.add(mesh(new THREE.CylinderGeometry(0.035, 0.040, 0.19, 10), std(0x2a7a4a, { rough: 0.25, emissive: 0x0c2a14, emissiveIntensity: 0.4 }), 0.14, 0.845, -0.03));
    stand.add(mesh(new THREE.CylinderGeometry(0.035, 0.040, 0.19, 10), std(0xc84a2a, { rough: 0.25, emissive: 0x3a1208, emissiveIntensity: 0.4 }), 0.22, 0.845, 0.05));
    stand.add(mesh(new THREE.CylinderGeometry(0.04, 0.032, 0.10, 12), std(0xf6ecd8, { rough: 0.85 }), 0.05, 0.80, 0.08));
    // 작은 메뉴 팻말 "어묵 · 음료"
    const sTex = canvasTex(256, 128, (x, w, h) => {
      x.fillStyle = '#2a1a0e'; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#ffcf7a'; x.lineWidth = 6; x.strokeRect(4, 4, w - 8, h - 8);
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffe6b0'; x.font = '900 46px Jua, "Noto Sans KR", sans-serif';
      x.fillText('🍢 어묵 · 음료', w / 2, h / 2 + 2);
    });
    const sSign = mesh(new THREE.PlaneGeometry(0.46, 0.23), new THREE.MeshBasicMaterial({ map: sTex, transparent: true }), 0.02, 1.20, 0.14);
    stand.add(sSign); stand.add(addGlowSprite(stand, glow, 0xffb050, 0.8, 0.02, 1.2, 0.16, 0.22));
    scene.add(stand); upg.stand = stand; upg.standSteam = standSteam;
    upg.standBox = new THREE.Box3().setFromObject(stand);

    // ✨ 황금 네온 간판 — 창문 상단 안쪽, 황금빛 "황금 호떡" 네온 사인 (손님 머리 위 · 세로/가로/데스크톱 모두 화면 안)
    const neonG = new THREE.Group(); neonG.position.set(0, 1.77, -0.952); neonG.visible = false;
    const goldTex = canvasTex(512, 128, (x, w, h) => {
      x.fillStyle = 'rgba(30,18,6,0.92)'; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#ffe066'; x.lineWidth = 10; x.shadowColor = '#ffb020'; x.shadowBlur = 22; x.strokeRect(8, 8, w - 16, h - 16);
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff3b0'; x.shadowColor = '#ff9b1c'; x.shadowBlur = 26;
      x.font = '900 58px Jua, "Noto Sans KR", sans-serif'; x.fillText('✨ 황금 호떡 ✨', w / 2, h / 2 + 4);
    });
    const goldMat = new THREE.MeshBasicMaterial({ map: goldTex, transparent: true, opacity: 0.98 });
    const goldPlane = mesh(new THREE.PlaneGeometry(0.56, 0.14), goldMat, 0, 0, 0);
    neonG.add(goldPlane);
    const goldFrame = mesh(new THREE.BoxGeometry(0.60, 0.16, 0.02), std(0xffcf4a, { rough: 0.25, metal: 0.7, emissive: 0x7a5200, emissiveIntensity: 0.9 }), 0, 0, -0.012);
    neonG.add(goldFrame);
    const goldGlow = addGlowSprite(neonG, glow, 0xffc83a, 1.25, 0, 0, 0.02, 0.55);
    scene.add(neonG); upg.neon = neonG; upg.neonGlow = goldGlow; upg.neonMat = goldMat;
    upg.neonBox = new THREE.Box3().setFromObject(neonG);

    W.truckUpg = upg;
  }

  // ---------- v13: 3D 알바생 (고용 시에만 표시 · 손님 앞 쟁반 옆 카운터) — 리얼 휴머노이드 GLB ----------
  {
    const St = LAYOUT.staff;
    const st = new THREE.Group();
    st.position.set(St.x, St.y, St.z);
    st.rotation.y = St.rotY;
    st.scale.setScalar(St.scale);
    st.visible = false;
    const content = makeStaff();
    st.add(content);
    const sh = makeBlobShadow(blob, 0.46, 0.34, 0.46); sh.position.set(0, 0.012, 0.01); sh.userData.blob = true; st.add(sh);
    st.userData = { kind: content.userData.kind, content, parts: content.userData.parts };
    st.userData.parts.shadow = sh;
    W.staff = st; scene.add(st);
  }

  // ---------- 계란 프라이용 화재 그룹 ----------
  {
    const fireG = new THREE.Group(); fireG.position.set(LAYOUT.zone.x, 1.0, LAYOUT.zone.z);
    W.flames = [];
    const cols = [0xff7a1a, 0xffb02e, 0xffe066, 0xff5a10, 0xffc44a];
    for (let i = 0; i < 9; i++) {
      const geo = new THREE.ConeGeometry(0.055 + (i % 3) * 0.012, 0.22 + (i % 4) * 0.06, 7);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: cols[i % cols.length], transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false }));
      const a = i * 2.4; const rr = 0.04 + (i % 3) * 0.085;
      m.position.set(Math.cos(a) * rr, 0.10 + (i % 3) * 0.03, Math.sin(a) * rr);
      fireG.add(m); W.flames.push({ m, ph: i * 1.3, baseY: m.position.y, h: 0.22 + (i % 4) * 0.06 });
    }
    W.fireGlow = addGlowSprite(fireG, glow, 0xff7a20, 1.15, 0, 0.16, 0, 0.65);
    W.fireLight = new THREE.PointLight(0xff7a20, 4.0, 3.5, 1.7); W.fireLight.position.set(0, 0.28, 0); fireG.add(W.fireLight);
    fireG.visible = false; W.fireGroup = fireG; scene.add(fireG);
  }

  // ---------- 맞은편 경쟁 호떡 트럭 (AI·멀티 대결) ----------
  {
    const R = LAYOUT.rival;
    const g = new THREE.Group(); g.position.set(R.x, R.y, R.z);
    const purple = std(0x35245a, { rough: 0.7, emissive: 0x190b30, emissiveIntensity: 0.7 });
    const purple2 = std(0x5b3aa0, { rough: 0.6, emissive: 0x2a1560, emissiveIntensity: 0.8 });
    // 몸체 · 지붕 · 바퀴
    g.add(mesh(new THREE.BoxGeometry(2.25, 1.15, 0.95), purple, 0, 0.86, 0));
    g.add(mesh(new THREE.BoxGeometry(2.35, 0.10, 1.05), purple2, 0, 1.47, 0));
    for (const sx of [-0.72, 0.72]) {
      const wh = mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.12, 12), std(0x15131a, { rough: 0.8 }), sx, 0.20, 0.36); wh.rotation.z = Math.PI / 2; g.add(wh);
    }
    // 영업 창문 (따뜻한 빛) + 카운터
    g.add(mesh(new THREE.PlaneGeometry(1.15, 0.50), basic(0xffc070), 0, 0.97, 0.481));
    g.add(mesh(new THREE.BoxGeometry(1.35, 0.07, 0.16), std(0x2a1e3a, { rough: 0.6 }), 0, 0.70, 0.52));
    g.add(mesh(new THREE.BoxGeometry(1.35, 0.05, 0.14), purple2, 0, 1.26, 0.52));
    // 보라빛 간판 (네온)
    const signTex = canvasTex(256, 64, (x, w, h) => {
      x.fillStyle = '#1d1038'; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#c79bff'; x.lineWidth = 4; x.strokeRect(3, 3, w - 6, h - 6);
      x.font = '900 34px "Noto Sans KR", "Jua", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.shadowColor = '#c07bff'; x.shadowBlur = 16; x.fillStyle = '#f3e6ff';
      x.fillText('맞은편 호떡', w / 2, h / 2 + 2);
    });
    const sign = mesh(new THREE.PlaneGeometry(1.55, 0.36), new THREE.MeshBasicMaterial({ map: signTex, transparent: true }), 0, 1.72, 0.50);
    g.add(sign); W.rivalSign = sign; W.rivalSignMat = sign.material;
    W.rivalSignGlow = addGlowSprite(g, glow, 0xb07bff, 2.6, 0, 1.7, 0.55, 0.55);
    // v10: 상대 트럭 피버/공격 연출용 추가 글로우 (평소엔 낮게)
    W.rivalFeverGlow = addGlowSprite(g, glow, 0xff9be0, 4.2, 0, 1.15, 0.8, 0.0);
    W.rivalFeverGlow2 = addGlowSprite(g, glow, 0xc79bff, 3.0, 0, 1.9, 0.62, 0.0);
    // 보라 전구 줄
    W.rivalBulbs = [];
    for (let i = 0; i < 9; i++) {
      const bx = -1.0 + i * 0.25, col = i % 2 ? 0xd0a0ff : 0x8fd0ff;
      g.add(mesh(new THREE.SphereGeometry(0.032, 6, 5), basic(col), bx, 1.40, 0.53));
      W.rivalBulbs.push(addGlowSprite(g, glow, col, 0.22, bx, 1.40, 0.54, 0.85));
    }
    // 비닐 어닝
    const awn = mesh(new THREE.PlaneGeometry(2.4, 0.55), std(0x8f6be0, { rough: 0.4, transparent: true, opacity: 0.62, side: THREE.DoubleSide, emissive: 0x3a1f80, emissiveIntensity: 0.8 }), 0, 1.34, 0.72);
    awn.rotation.x = -0.72; g.add(awn);
    // 굴뚝 + 연기 스프라이트
    g.add(mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.5, 8), std(0x2a2438, { rough: 0.6 }), 0.86, 1.75, -0.2));
    W.rivalSmoke = [];
    for (let i = 0; i < 5; i++) {
      const sp = addGlowSprite(g, glow, 0xb9b4cc, 0.5 + i * 0.14, 0.86 + (i % 2) * 0.07, 2.05 + i * 0.22, -0.2, 0.26 - i * 0.03);
      W.rivalSmoke.push(sp);
    }
    // 상대 사장님 실루엣 (창문 안)
    const owner = new THREE.Group(); owner.position.set(-0.15, 0.58, 0.25);
    owner.add(mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.40, 8), std(0x1b1428, { rough: 0.9 }), 0, 0.20, 0));
    owner.add(mesh(new THREE.SphereGeometry(0.11, 10, 8), std(0x231a33, { rough: 0.9 }), 0, 0.48, 0));
    owner.add(mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.07, 10), std(0x6a4ab8, { rough: 0.7 }), 0, 0.60, 0));
    g.add(owner); W.rivalOwner = owner;
    // 줄 선 손님 실루엣 (5명)
    W.rivalQueue = [];
    const qcols = [0x4a3a72, 0x3a4a72, 0x5a3a6a, 0x35406a, 0x4a3560];
    for (let i = 0; i < 5; i++) {
      const q = new THREE.Group();
      q.add(mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.72, 8), std(qcols[i], { rough: 0.9 }), 0, 0.52, 0));
      q.add(mesh(new THREE.SphereGeometry(0.105, 8, 6), std(0x2a2438, { rough: 0.9 }), 0, 1.0, 0));
      q.add(mesh(new THREE.SphereGeometry(0.11, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.5), std(0x40325e, { rough: 0.9 }), 0, 1.03, 0));
      q.position.set(-0.75 + i * 0.36, 0, 0.82 + (i % 2) * 0.14);
      q.rotation.y = Math.PI + (i % 2 ? 0.15 : -0.1);
      g.add(q); W.rivalQueue.push(q);
    }
    W.rivalBaseGlow = addGlowSprite(g, glow, 0x9a6be0, 3.4, 0, 0.9, 0.7, 0.28);
    g.scale.setScalar(0.84);
    g.visible = false; W.rival = g; scene.add(g);
  }

  // ---------- v10: 3D 김(steam) 파티클 — v19: 모락모락 김 72 + 빠른 김결 40 + 기름 튐 스파크 56 ----------
  {
    // 부드러운 흰 김 텍스처 (blob 텍스처는 까맣다 — 별도 흰색 텍스처)
    const steamTex = canvasTex(64, 64, (x, w, h) => {
      const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.45, 'rgba(255,248,232,0.55)'); g.addColorStop(1, 'rgba(255,248,232,0)');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
    });
    W.steamTex = steamTex;
    const mkPts = (N, o) => {
      const pos = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) { pos[i * 3] = 0; pos[i * 3 + 1] = -50; pos[i * 3 + 2] = 0; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial(Object.assign({ map: steamTex, transparent: true, depthWrite: false, sizeAttenuation: true }, o));
      const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 2; scene.add(pts);
      return { pts, pos, mat, data: { N, pos, life: new Float32Array(N), max: new Float32Array(N), vx: new Float32Array(N), vy: new Float32Array(N), vz: new Float32Array(N), active: 0, emitted: 0, nextAt: 0 } };
    };
    const S1 = mkPts(72, { color: 0xfff6e0, size: 0.125, opacity: 0.42 });
    W.steam3d = S1.pts; W.steam3dData = S1.data; W.steam3dMat = S1.mat;
    // v19: 빠른 김결(작고 가벼운 김) 레이어 — 두 겹으로 피어오르는 느낌
    const S2 = mkPts(40, { color: 0xfff3da, size: 0.06, opacity: 0.34 });
    W.steamWisp = S2.pts; W.steamWispData = S2.data; W.steamWispMat = S2.mat;
    // v19: 기름 튐 스파크 — 금빛 미세 방울(가산 혼합 · 짧은 수명 · 포물선 낙하)
    const K = 56;
    const kpos = new Float32Array(K * 3); for (let i = 0; i < K; i++) kpos[i * 3 + 1] = -50;
    const kgeo = new THREE.BufferGeometry(); kgeo.setAttribute('position', new THREE.BufferAttribute(kpos, 3));
    const kmat = new THREE.PointsMaterial({ color: 0xffc04a, size: 0.032, map: glow, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    const kpts = new THREE.Points(kgeo, kmat); kpts.frustumCulled = false; kpts.renderOrder = 3; scene.add(kpts);
    W.oilSpark3d = kpts;
    W.oilSpark3dData = { N: K, pos: kpos, life: new Float32Array(K), max: new Float32Array(K), vx: new Float32Array(K), vy: new Float32Array(K), vz: new Float32Array(K), active: 0, emitted: 0, nextAt: 0 };
  }

  // ---------- 3D 손님 슬롯 (3명) ----------
  W.custGroups = []; W.custState = [null, null, null];
  for (let i = 0; i < 3; i++) {
    const holder = new THREE.Group(); holder.position.set(LAYOUT.custX[i], LAYOUT.groundY, LAYOUT.custZ);
    holder.visible = false; scene.add(holder);
    W.custGroups.push(holder);
  }

  // ---------- v36: 창밖 골목 행인 풀 (최대 WALKER_MAX명 · 필요할 때만 visible) ----------
  W.walkers = [];
  for (let i = 0; i < WALKER_MAX; i++) {
    const wg = makeWalker(i);
    wg.visible = false; wg.userData.walkerIdx = i;
    scene.add(wg); W.walkers.push(wg);
  }

  // ---------- 공격 발사체 2개 (우리→상대 / 상대→우리) ----------
  W.projOut = mesh(new THREE.SphereGeometry(0.10, 10, 8), basic(0xffd166), 0, 0, 0);
  W.projOut.visible = false; scene.add(W.projOut);
  W.projOutGlow = addGlowSprite(scene, glow, 0xffb040, 0.9, 0, 0, 0, 0.9); W.projOutGlow.visible = false;
  W.projIn = mesh(new THREE.SphereGeometry(0.10, 10, 8), basic(0xc79bff), 0, 0, 0);
  W.projIn.visible = false; scene.add(W.projIn);
  W.projInGlow = addGlowSprite(scene, glow, 0xa76bff, 0.9, 0, 0, 0, 0.9); W.projInGlow.visible = false;

  // ---------- v24: 평판·업그레이드 연동 트럭 꾸미기 ----------
  //  · 레벨 1+: 창틀/후드 립 위에 따뜻한 황금 알전구 줄(줄전구) 추가 점등 (최대 11개, 단계별로 늘어남)
  //  · 레벨 2+: '🏆 맛집 인증' 배너 (render.applyDecorLayout 이 스테이지 빈 자리에 카메라 빌보드로 배치)
  {
    const D = { level: 0, lights: [], lightGroup: new THREE.Group(), banner: null, bannerMat: null, bannerTex: null };
    truck.add(D.lightGroup);
    for (let i = 0; i < 11; i++) {
      const u = i / 10, bx = -1.25 + u * 2.50;
      const sag = Math.sin(u * Math.PI) * 0.016;
      const by = 1.962 - sag, bz = -0.893;
      const b = mesh(new THREE.SphereGeometry(0.023, 8, 6), basic(0xffd45e), bx, by, bz);
      const spr = addGlowSprite(D.lightGroup, glow, 0xffc86a, 0.20, bx, by, bz + 0.008, 0.9);
      b.visible = false; spr.visible = false;
      D.lightGroup.add(b);
      D.lights.push({ mesh: b, glow: spr, ph: i * 0.6 });
    }
    const banTex = canvasTex(512, 150, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2c1d06'); g.addColorStop(0.5, '#4a3210'); g.addColorStop(1, '#1f1405');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#ffd45e'; x.lineWidth = 8; x.strokeRect(6, 6, w - 12, h - 12);
      x.strokeStyle = 'rgba(255,240,180,0.35)'; x.lineWidth = 2; x.strokeRect(16, 16, w - 32, h - 32);
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = '900 64px Jua, "Noto Sans KR", sans-serif'; x.fillStyle = '#ffe27a';
      x.shadowColor = '#ff8a1e'; x.shadowBlur = 14;
      x.fillText('🏆 맛집 인증', w / 2, h / 2 + 2);
      x.shadowBlur = 0; x.font = '700 22px Jua, "Noto Sans KR", sans-serif'; x.fillStyle = 'rgba(255,240,200,0.85)';
      x.fillText('영통 호떡 골목 단골 보장', w / 2, h - 22);
    });
    const banMat = new THREE.MeshBasicMaterial({ map: banTex, transparent: true, opacity: 1, depthWrite: false });
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(1, 1 / 3.4), banMat);
    banner.name = 'decorBanner'; banner.visible = false; banner.renderOrder = 4;
    scene.add(banner);
    D.banner = banner; D.bannerMat = banMat; D.bannerTex = banTex;
    W.decor = D;
  }

  return W;
}
