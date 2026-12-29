// 달리아TV 캐릭터 — 전부 입체 도형으로 만든 치비 3D 피규어 (그림 판때기를 붙이지 않는다)
// 곰 귀 비니 · 연보라 머리 · 빨간 눈 · 곰 로고 헤드폰 · 파란 점퍼 + 회색 후드 · 곰 인형
// makeDalia() 로 만들고 animDalia() 로 움직인다. 발밑이 원점, 키 약 1.55m, +z 가 정면.
import * as THREE from '../../vendor/three.module.min.js';
import { mergeGeometries } from '../../vendor/BufferGeometryUtils.js';

const R = 0.34;                       // 머리 반지름
const HS = [1.06, 0.98, 1.0];         // 머리 비율
const HEAD_Y = 1.10;
const C = {
  skin: 0xffdcc4, hair: 0xb676e6, hairLo: 0x8247bd, hairHi: 0xd79cfa,
  cap: 0x77717f, capRim: 0x625c6b, earIn: 0xbdb8c6, yellow: 0xffd23c, ink: 0x1c1620,
  navy: 0x1b1a36, navyHi: 0x33315c, ring: 0x4f7dff, logo: 0x9fc4ff,
  jacket: 0x2c3aa8, jacketLo: 0x222c80, hoodie: 0x8d879b, purple: 0x8f4fd0,
  white: 0xf6f3ff, pants: 0x25253f, bear: 0x8b8596, bearHi: 0xcfcad8,
};

// ---------- 재질: 밤 골목에서도 색이 살도록 자체 발광 + 보랏빛 테두리 빛 ----------
function figureMat(rough, glow, rim) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * ${(glow === undefined ? 0.2 : glow).toFixed(2)};
      totalEmissiveRadiance += vec3(0.32, 0.20, 0.55) * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0) * ${(rim === undefined ? 0.5 : rim).toFixed(2)};`);
  };
  m.customProgramCacheKey = () => 'dalia:' + glow + ':' + rim;
  return m;
}

// ---------- 조각 모으기 → 그룹마다 메쉬 하나 ----------
function bag() { return []; }
function put(list, geo, color, x, y, z, o) {
  o = o || {};
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x || 0, y || 0, z || 0),
    o.q || new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0)),
    new THREE.Vector3(o.sx || 1, o.sy || 1, o.sz || 1));
  g.applyMatrix4(m);
  if (color !== null) {
    const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  }
  list.push(g);
}
function bake(list, rough, glow, rim) {
  const geo = mergeGeometries(list, false);
  list.forEach((g) => g.dispose());
  return new THREE.Mesh(geo, figureMat(rough === undefined ? 0.62 : rough, glow, rim));
}
const ball = (r, w, h) => new THREE.SphereGeometry(r, w || 20, h || 14);
const cyl = (a, b, h, s) => new THREE.CylinderGeometry(a, b, h, s || 20);
const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 6, 14);
const tor = (r, t, arc) => new THREE.TorusGeometry(r, t, 10, 36, arc || Math.PI * 2);
const tube = (pts, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 24, r, 8, false);

// 머리 표면 좌표: az 0 = 정면, el 0 = 눈높이 위쪽이 +
function onHead(az, el, k) {
  return new THREE.Vector3(Math.sin(az) * Math.cos(el) * HS[0], Math.sin(el) * HS[1], Math.cos(az) * Math.cos(el) * HS[2]).multiplyScalar(R * k);
}

// 머리카락 한 가닥 — 뿌리는 두툼하고 끝은 뾰족한 납작한 곡면
function lock(list, pts, width, thick) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => onHead(p[0], p[1], p[2])));
  const N = 16, S = 10, pos = [], col = [], idx = [];
  const lo = new THREE.Color(C.hairLo), mid = new THREE.Color(C.hair), hi = new THREE.Color(C.hairHi), c = new THREE.Color();
  for (let i = 0; i <= N; i++) {
    const u = i / N, p = curve.getPoint(u), t = curve.getTangent(u), n = p.clone().normalize();
    const side = new THREE.Vector3().crossVectors(t, n).normalize(), up = new THREE.Vector3().crossVectors(side, t).normalize();
    const w = width * Math.max(0.02, 1 - Math.pow(u, 1.8)), h = thick * Math.max(0.05, 1 - u * u);
    if (u < 0.55) c.copy(lo).lerp(mid, u / 0.55); else c.copy(mid).lerp(hi, (u - 0.55) / 0.45);
    for (let j = 0; j < S; j++) {
      const a = j / S * Math.PI * 2;
      const v = p.clone().addScaledVector(side, Math.cos(a) * w).addScaledVector(up, Math.sin(a) * h);
      pos.push(v.x, v.y, v.z); col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) {
    const a = i * S + j, b = i * S + (j + 1) % S, d = a + S, e = b + S;
    idx.push(a, b, d, b, e, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  list.push(g.toNonIndexed()); g.dispose();
}

// ---------- 얼굴(눈·눈썹·입) — 머리 곡면에 그려 넣는다 ----------
const FACE_AZ = 0.95, FACE_TOP = 0.50, FACE_BOT = -1.02;
const _face = new Map();
function faceTexture(mood) {
  if (_face.has(mood)) return _face.get(mood);
  const W = 1024, cv = document.createElement('canvas'); cv.width = cv.height = W;
  const g = cv.getContext('2d');
  const kx = W / (FACE_AZ * 2), ky = W / (FACE_TOP - FACE_BOT);
  const X = (az) => (az + FACE_AZ) * kx, Y = (el) => (FACE_TOP - el) * ky;
  const oval = (az, el, rx, ry, fill) => { g.beginPath(); g.ellipse(X(az), Y(el), rx * kx, ry * ky, 0, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); };
  const line = (pts, w, color) => {
    g.beginPath(); g.moveTo(X(pts[0][0]), Y(pts[0][1]));
    if (pts.length === 3) g.quadraticCurveTo(X(pts[1][0]), Y(pts[1][1]), X(pts[2][0]), Y(pts[2][1]));
    else pts.slice(1).forEach((p) => g.lineTo(X(p[0]), Y(p[1])));
    g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = color; g.stroke();
  };
  for (const s of [-1, 1]) {
    oval(s * 0.56, -0.40, 0.12, 0.065, 'rgba(255,110,130,0.42)');
    const az = s * 0.34, el = -0.17;
    if (mood === 'happy') {
      line([[az - s * -0.13, el + 0.10], [az - s * 0.08, el], [az - s * -0.13, el - 0.09]], 22, '#3a1c3c');
    } else if (mood === 'blink') {
      line([[az - 0.14, el - 0.01], [az, el - 0.08], [az + 0.14, el - 0.01]], 20, '#3a1c3c');
    } else {
      oval(az, el, 0.155, 0.175, '#fff');
      const iris = g.createLinearGradient(0, Y(el + 0.17), 0, Y(el - 0.17));
      iris.addColorStop(0, '#6e0715'); iris.addColorStop(0.5, '#e8182e'); iris.addColorStop(1, '#ff8a5c');
      oval(az - s * 0.012, el - 0.01, 0.125, 0.162, iris);
      oval(az - s * 0.012, el - 0.015, 0.055, 0.075, '#3d0510');
      oval(az + 0.045, el + 0.065, 0.045, 0.048, '#fff');
      oval(az - 0.055, el - 0.075, 0.022, 0.024, '#fff');
      line([[az - 0.18, el + 0.09], [az, el + 0.235], [az + 0.18, el + 0.09]], 28, '#2c1030');   // 윗눈꺼풀
      line([[az + s * 0.16, el + 0.12], [az + s * 0.23, el + 0.17]], 18, '#2c1030');
    }
    // 눈썹 — 자신만만하게 바깥이 올라간 모양
    line([[s * 0.17, el + 0.245], [s * 0.34, el + 0.33], [s * 0.50, el + 0.33]], 24, '#8a4fc0');
  }
  line([[-0.02, -0.34], [0.02, -0.355]], 12, '#e0957c');
  const mouth = new Path2D();
  if (mood === 'happy') {
    mouth.moveTo(X(-0.21), Y(-0.45)); mouth.quadraticCurveTo(X(0), Y(-0.42), X(0.21), Y(-0.45));
    mouth.quadraticCurveTo(X(0.16), Y(-0.73), X(0), Y(-0.73)); mouth.quadraticCurveTo(X(-0.16), Y(-0.73), X(-0.21), Y(-0.45));
    g.fillStyle = '#8e2233'; g.fill(mouth);
    oval(0, -0.665, 0.095, 0.045, '#ff7d8c');
  } else {
    mouth.moveTo(X(-0.23), Y(-0.46)); mouth.quadraticCurveTo(X(0), Y(-0.50), X(0.23), Y(-0.45));
    mouth.quadraticCurveTo(X(0.15), Y(-0.67), X(0), Y(-0.66)); mouth.quadraticCurveTo(X(-0.16), Y(-0.66), X(-0.23), Y(-0.46));
    g.fillStyle = '#fff'; g.fill(mouth);
    line([[-0.185, -0.555], [0, -0.575], [0.185, -0.548]], 7, '#d9b9c2');
    for (const az of [-0.09, 0, 0.09]) line([[az, -0.50], [az, -0.645]], 6, '#d9b9c2');
  }
  g.lineWidth = 13; g.strokeStyle = '#4a1b2e'; g.stroke(mouth);
  // 송곳니
  g.beginPath(); g.moveTo(X(0.055), Y(-0.435)); g.lineTo(X(0.135), Y(-0.44)); g.lineTo(X(0.095), Y(-0.535)); g.closePath();
  g.fillStyle = '#fff'; g.fill(); g.lineWidth = 5; g.stroke();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  _face.set(mood, t);
  return t;
}

let _logoTex = null, _nameTex = null;
function logoTexture() {
  if (_logoTex) return _logoTex;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  const dot = (x, y, r, c) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = c; g.fill(); };
  dot(128, 128, 128, '#2b3f9e');
  dot(78, 82, 34, '#bcd6ff'); dot(178, 82, 34, '#bcd6ff'); dot(128, 140, 72, '#bcd6ff');
  dot(102, 126, 10, '#1b1a36'); dot(154, 126, 10, '#1b1a36'); dot(128, 164, 26, '#f4f8ff'); dot(128, 154, 11, '#1b1a36');
  _logoTex = new THREE.CanvasTexture(cv); _logoTex.colorSpace = THREE.SRGBColorSpace;
  return _logoTex;
}
function nameTexture() {
  if (_nameTex) return _nameTex;
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 160;
  const g = cv.getContext('2d');
  g.font = 'italic bold 112px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  g.fillText('Dalia', 256, 84);
  _nameTex = new THREE.CanvasTexture(cv); _nameTex.colorSpace = THREE.SRGBColorSpace;
  return _nameTex;
}

// ---------- 머리 ----------
function makeHead() {
  const head = new THREE.Group();
  const skin = bag(), hair = bag(), hat = bag(), gear = bag();

  put(skin, ball(R, 40, 30), C.skin, 0, 0, 0, { sx: HS[0], sy: HS[1], sz: HS[2] });
  for (const s of [-1, 1]) put(skin, ball(0.062), C.skin, s * R * 1.03, -0.07, -0.02, { sz: 0.7 });

  // 뒤통수 덮개: 앞 얼굴 쪽만 비워 둔다
  const scalp = new THREE.SphereGeometry(R * 1.035, 36, 22, Math.PI * 0.5 + 1.25, Math.PI * 2 - 2.5, 0, Math.PI * 0.68);
  put(hair, scalp, C.hair, 0, 0, 0, { sx: HS[0], sy: HS[1], sz: HS[2] });
  put(hair, new THREE.SphereGeometry(R * 1.03, 36, 12, 0, Math.PI * 2, 0, Math.PI * 0.27), C.hairLo, 0, 0, 0, { sx: HS[0], sy: HS[1], sz: HS[2] });
  // 앞머리 — 오른쪽에서 왼쪽으로 흐르는 가닥
  lock(hair, [[0.28, 0.82, 1.06], [-0.05, 0.52, 1.14], [-0.34, 0.17, 1.10]], 0.085, 0.030);
  lock(hair, [[0.42, 0.80, 1.06], [0.22, 0.48, 1.14], [-0.02, 0.19, 1.11]], 0.078, 0.028);
  lock(hair, [[0.12, 0.84, 1.05], [-0.35, 0.58, 1.12], [-0.66, 0.16, 1.09]], 0.082, 0.028);
  lock(hair, [[0.50, 0.80, 1.06], [0.55, 0.45, 1.13], [0.42, 0.15, 1.10]], 0.070, 0.026);
  lock(hair, [[-0.45, 0.78, 1.06], [-0.78, 0.42, 1.12], [-0.86, 0.02, 1.10]], 0.072, 0.028);
  lock(hair, [[0.70, 0.74, 1.06], [0.82, 0.40, 1.12], [0.80, 0.06, 1.11]], 0.070, 0.028);
  // 옆머리·뒷머리 끝
  for (const s of [-1, 1]) {
    lock(hair, [[s * 1.00, 0.45, 1.06], [s * 1.06, -0.05, 1.14], [s * 0.90, -0.52, 1.13]], 0.066, 0.030);
    lock(hair, [[s * 1.75, 0.35, 1.04], [s * 1.95, -0.20, 1.13], [s * 1.70, -0.62, 1.24]], 0.095, 0.042);
    lock(hair, [[s * 2.35, 0.30, 1.04], [s * 2.45, -0.30, 1.12], [s * 2.25, -0.68, 1.22]], 0.105, 0.045);
  }
  lock(hair, [[Math.PI, 0.35, 1.04], [Math.PI, -0.3, 1.12], [Math.PI * 0.98, -0.72, 1.18]], 0.115, 0.048);

  // ---- 곰 비니 ----
  const beanie = new THREE.Group(); beanie.rotation.x = -0.27;
  const CR = R * 1.13, TH = 1.16, rimY = CR * Math.cos(TH), rimR = CR * Math.sin(TH);
  put(hat, new THREE.SphereGeometry(CR, 40, 18, 0, Math.PI * 2, 0, TH), C.cap, 0, 0, 0, { sx: HS[0], sy: 1.12 });
  put(hat, tor(rimR * 0.998, 0.022), C.capRim, 0, rimY * 1.12, 0, { rx: Math.PI / 2, sx: HS[0] });
  for (const s of [-1, 1]) {
    const ex = s * 0.300, ey = 0.358, ez = -0.02;
    put(hat, ball(0.148), C.cap, ex, ey, ez, { sz: 0.62, rz: -s * 0.3 });
    put(hat, ball(0.097), C.earIn, ex + s * 0.008, ey + 0.008, ez + 0.064, { sz: 0.34 });
  }
  // 비니 앞 장식: 노란 X · 곰 얼굴 · 작은 노란 표시 (곡면에 붙인다)
  const patch = (az, el, lift, build) => {
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el) * HS[0], Math.sin(el) * 1.12, Math.cos(az) * Math.cos(el));
    const p = dir.clone().multiplyScalar(CR + lift);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
    build((geo, color, x, y, z, o) => {
      o = o || {};
      const k = 1.45, v = new THREE.Vector3(x * k, y * k, z).applyQuaternion(q).add(p);
      const lq = q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0)));
      put(hat, geo, color, v.x, v.y, v.z, { q: lq, sx: (o.sx || 1) * k, sy: (o.sy || 1) * k, sz: o.sz });
    });
  };
  patch(-0.62, 0.70, 0.004, (add) => { for (const r of [0.78, -0.78]) add(cap(0.011, 0.070), C.yellow, 0, 0, 0, { rz: r }); });
  patch(0.06, 0.66, 0.004, (add) => {
    for (const s of [-1, 1]) add(ball(0.015), C.ink, s * 0.048, 0.012, 0, { sz: 0.45 });
    add(ball(0.020), C.ink, 0, -0.016, 0.002, { sy: 0.72, sz: 0.45 });
    for (const s of [-1, 1]) add(cap(0.0055, 0.022), C.ink, s * 0.012, -0.040, 0, { rz: s * 0.9 });
  });
  patch(0.70, 0.70, 0.004, (add) => { add(cap(0.010, 0.036), C.yellow, 0, 0, 0, { rz: -1.1 }); add(cap(0.010, 0.024), C.yellow, 0.026, -0.026, 0, { rz: 0.4 }); });

  // ---- 헤드폰 + 마이크 ----
  const cupX = R * 1.17;
  for (const s of [-1, 1]) {
    const cup = new THREE.Vector3(s * cupX, -0.075, 0.02), yaw = -s * 0.42;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s * Math.PI / 2 + yaw, 0));
    const at = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(q).add(cup);
    const lay = (geo, color, z, o) => { const v = at(0, 0, z); const lq = q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((o && o.rx) || 0, 0, 0))); put(gear, geo, color, v.x, v.y, v.z, { q: lq }); };
    lay(tor(0.098, 0.040), C.navyHi, -0.042);
    lay(cyl(0.132, 0.140, 0.085, 28), C.navy, 0.006, { rx: Math.PI / 2 });
    lay(tor(0.104, 0.013), C.ring, 0.052);
    const logo = new THREE.Mesh(new THREE.CircleGeometry(0.093, 28), new THREE.MeshBasicMaterial({ map: logoTexture() }));
    logo.position.copy(at(0, 0, 0.053)); logo.quaternion.copy(q); head.add(logo);
  }
  put(gear, tube([[-cupX + 0.02, 0.03, -0.03], [-0.40, 0.25, -0.13], [-0.17, 0.41, -0.15], [0.17, 0.41, -0.15], [0.40, 0.25, -0.13], [cupX - 0.02, 0.03, -0.03]], 0.028), C.navy);
  put(gear, tube([[cupX, -0.14, 0.07], [0.35, -0.24, 0.20], [0.24, -0.27, 0.30]], 0.011), C.navy);
  put(gear, ball(0.033), C.navyHi, 0.23, -0.27, 0.31, { sx: 1.3 });

  head.add(bake(skin, 0.7, 0.24, 0.35), bake(hair, 0.55, 0.14, 0.22));
  const hatMesh = bake(hat, 0.85); hatMesh.material.side = THREE.DoubleSide; beanie.add(hatMesh); head.add(beanie);
  head.add(bake(gear, 0.4));

  const face = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.006, 48, 36, Math.PI / 2 - FACE_AZ, FACE_AZ * 2, Math.PI / 2 - FACE_TOP, FACE_TOP - FACE_BOT),
    new THREE.MeshStandardMaterial({ map: faceTexture('open'), transparent: true, roughness: 0.7, emissive: 0xffffff, emissiveMap: faceTexture('open'), emissiveIntensity: 0.2, depthWrite: false }));
  face.scale.set(HS[0], HS[1], HS[2]);
  head.add(face);
  return { head, face };
}

// ---------- 곰 인형 ----------
function makeBear() {
  const b = bag();
  put(b, ball(0.135), C.bear, 0, 0.075, 0, { sx: 1.08 });
  for (const s of [-1, 1]) {
    put(b, ball(0.055), C.bear, s * 0.10, 0.185, -0.01, { sz: 0.65 });
    put(b, ball(0.032), C.bearHi, s * 0.102, 0.187, 0.025, { sz: 0.4 });
    put(b, ball(0.019), C.ink, s * 0.052, 0.095, 0.126, { sz: 0.6 });
    put(b, ball(0.006), C.white, s * 0.047, 0.103, 0.139);
    put(b, cap(0.036, 0.075), C.bear, s * 0.105, -0.085, 0.05, { rz: s * 0.7, rx: -0.6 });
  }
  put(b, ball(0.062), C.bearHi, 0, 0.038, 0.108, { sy: 0.78, sz: 0.7 });
  put(b, ball(0.022), C.ink, 0, 0.060, 0.151, { sy: 0.75 });
  put(b, cap(0.005, 0.018), C.ink, 0, 0.030, 0.150);
  put(b, ball(0.11), C.bear, 0, -0.11, -0.01, { sy: 1.1, sz: 0.85 });
  return bake(b, 0.95);
}

// ---------- 몸 ----------
function makeArm(s) {                          // s = -1 화면 왼쪽, +1 화면 오른쪽. 원점 = 어깨, 팔은 아래(-y)로
  const arm = new THREE.Group(), b = bag();
  put(b, ball(0.085), C.jacket, 0, 0, 0);
  put(b, cap(0.068, 0.15), C.jacket, 0, -0.11, 0);
  put(b, tor(0.062, 0.020), C.purple, 0, -0.225, 0, { rx: Math.PI / 2 });
  put(b, ball(0.058), C.skin, 0, -0.285, 0, { sz: 0.7 });
  for (let i = 0; i < 4; i++) put(b, cap(0.014, 0.038), C.skin, -0.040 + i * 0.027, -0.350 + Math.abs(i - 1.5) * 0.007, 0, { rz: (i - 1.5) * 0.17 });
  put(b, cap(0.017, 0.030), C.skin, -s * 0.062, -0.290, 0.005, { rz: -s * 1.0 });
  arm.add(bake(b, 0.7));
  return arm;
}
function makeBody() {
  const body = new THREE.Group(), b = bag();
  const profile = [[0.001, 0.40], [0.185, 0.41], [0.210, 0.47], [0.196, 0.60], [0.205, 0.70], [0.150, 0.79], [0.075, 0.83], [0.001, 0.83]].map((p) => new THREE.Vector2(p[0], p[1]));
  put(b, new THREE.LatheGeometry(profile, 36), C.jacket, 0, 0, 0, { sz: 0.82 });
  const front = [[0.212, 0.47], [0.199, 0.60], [0.208, 0.70], [0.155, 0.795], [0.085, 0.832]].map((p) => new THREE.Vector2(p[0], p[1]));
  put(b, new THREE.LatheGeometry(front, 16, -0.62, 1.24), C.hoodie, 0, 0, 0.004, { sz: 0.83 });
  put(b, tor(0.195, 0.028), C.jacketLo, 0, 0.445, 0, { rx: Math.PI / 2, sz: 0.82 });
  put(b, tor(0.125, 0.058), C.purple, 0, 0.815, -0.005, { rx: Math.PI / 2.15, sx: 1.2 });
  put(b, ball(0.13), C.purple, 0, 0.77, -0.14, { sx: 1.25, sz: 0.7 });
  for (const s of [-1, 1]) {
    put(b, tube([[s * 0.055, 0.775, 0.165], [s * 0.066, 0.70, 0.195], [s * 0.060, 0.615, 0.180]], 0.009), C.purple);
    put(b, cap(0.014, 0.025), C.white, s * 0.060, 0.60, 0.182);
    put(b, cap(0.085, 0.20), C.pants, s * 0.095, 0.27, 0);
    put(b, ball(0.092), C.white, s * 0.10, 0.075, 0.035, { sy: 0.78, sz: 1.35 });
    put(b, ball(0.094), C.purple, s * 0.10, 0.048, 0.037, { sy: 0.42, sz: 1.36 });
  }
  // 후드티 흰 곰 그림 (입체 자수)
  put(b, ball(0.034), C.white, 0.075, 0.625, 0.160, { sz: 0.35 });
  for (const s of [-1, 1]) {
    put(b, ball(0.015), C.white, 0.075 + s * 0.028, 0.655, 0.158, { sz: 0.35 });
    put(b, ball(0.0055), C.ink, 0.075 + s * 0.012, 0.628, 0.173);
  }
  put(b, ball(0.0065), C.ink, 0.075, 0.614, 0.174);
  body.add(bake(b, 0.75));
  // 가슴 이름
  const name = new THREE.Mesh(
    new THREE.CylinderGeometry(0.214, 0.204, 0.105, 24, 1, true, -1.30, 0.92),
    new THREE.MeshBasicMaterial({ map: nameTexture(), transparent: true, depthWrite: false }));
  name.position.y = 0.665; name.scale.z = 0.83;
  body.add(name);
  return body;
}

export function makeDalia() {
  const g = new THREE.Group();
  const body = makeBody(); g.add(body);
  const { head, face } = makeHead();
  head.position.set(0, HEAD_Y, 0.01); g.add(head);
  const armL = makeArm(-1); armL.position.set(-0.215, 0.73, 0.02); armL.rotation.set(-0.75, 0, -0.45); g.add(armL);
  const armR = makeArm(1); armR.position.set(0.215, 0.73, 0.02); armR.rotation.set(-0.15, 0, 2.35); g.add(armR);
  const bear = makeBear(); bear.position.set(-0.43, 0.72, 0.21); bear.rotation.set(0, 0.28, 0.12); g.add(bear);
  g.userData = { kind: 'dalia', head, face, armL, armR, bear, mood: 'open' };
  return g;
}

export function setDaliaMood(g, mood) {
  const ud = g.userData;
  if (ud.mood === mood) return;
  ud.mood = mood;
  const t = faceTexture(mood);
  ud.face.material.map = t; ud.face.material.emissiveMap = t; ud.face.material.needsUpdate = true;
}

// now(ms) · happy: 서빙 받은 직후 · impatient: 오래 기다림
export function animDalia(g, now, o) {
  const ud = g.userData, happy = !!(o && o.happy), hurry = !!(o && o.impatient);
  const t = now / 1000;
  setDaliaMood(g, happy ? 'happy' : (t % 3.7 < 0.14 ? 'blink' : 'open'));
  ud.head.rotation.z = Math.sin(t * 1.3) * 0.05 + (happy ? Math.sin(t * 9) * 0.07 : 0);
  ud.head.rotation.y = Math.sin(t * 0.7) * 0.09;
  ud.head.position.y = HEAD_Y + Math.sin(t * 2.2) * 0.008;
  ud.armR.rotation.z = 2.35 + Math.sin(t * (happy || hurry ? 11 : 4.2)) * (happy ? 0.34 : 0.2);
  ud.bear.rotation.z = 0.12 + Math.sin(t * 1.9) * 0.08;
}
