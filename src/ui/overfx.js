// 달콤 바삭 호떡 타이쿤 — 전체 화면 오버레이 연출 (2차)
// 손님이 주문한 호떡을 손이 직접 종이컵/기름종이 봉투에 쏙 담아 건네고, 동전·지폐가 짤랑거리며 매출 숫자로 꽂히는 정산 애니메이션.
import { ING, SERVE_FX_MS, fmtWon, clamp } from '../config.js';
import { S } from '../state.js';
import * as SFX from '../audio/sfx.js';

const SKIN = '#f0c29a', SKIN_L = '#f9d9b8', SKIN_D = '#cf9468';
const SLEEVE = '#efe6d2', SLEEVE_D = '#c8b896';

function rr(ctx, x, y, w, h, r) {
  if (r > Math.min(Math.abs(w), Math.abs(h)) / 2) r = Math.min(Math.abs(w), Math.abs(h)) / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
function easeOut(t) { return 1 - Math.pow(1 - t, 2); }
function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

export const OverFX = {
  cv: null, ctx: null, W: 0, H: 0, dpr: 1,
  anims: [],
  log: [],

  init(canvas) {
    this.cv = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.resize();
  },
  resize() {
    if (!this.cv) return;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    this.W = window.innerWidth; this.H = window.innerHeight; this.dpr = dpr;
    this.cv.width = Math.round(this.W * dpr); this.cv.height = Math.round(this.H * dpr);
    this.cv.style.width = this.W + 'px'; this.cv.style.height = this.H + 'px';
  },
  clear() { this.anims.length = 0; },
  active() { return this.anims.length; },

  // o: {ci, ing, amount, perfect, thick, from:{x,y}, to:{x,y}, topping?, specialMatch?}
  spawnServe(o) {
    const now = performance.now();
    const a = Object.assign({ type: 'serve', t0: now, dur: SERVE_FX_MS, sndPack: false, sndCoin: false, topping: null, specialMatch: false }, o);
    a.topping = o.topping || null; a.specialMatch = !!o.specialMatch;
    this.anims.push(a);
    this.log.push({ ci: o.ci, ing: o.ing, amount: o.amount, perfect: !!o.perfect, topping: a.topping, specialMatch: a.specialMatch, t0: Math.round(now) });
    if (this.log.length > 60) this.log.shift();
    if (S.serveFxLog) {
      S.serveFxLog.push({ ci: o.ci, ing: o.ing, amount: o.amount, perfect: !!o.perfect, topping: a.topping, specialMatch: a.specialMatch, t: Math.round(now) });
      if (S.serveFxLog.length > 60) S.serveFxLog.shift();
    }
  },

  update(now) {
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      const k = (now - a.t0) / a.dur;
      if (k >= 0.10 && !a.sndPack) { a.sndPack = true; SFX.sfxPack(); }
      if (k >= 0.46 && !a.sndCoin) { a.sndCoin = true; SFX.sfxCoin(); }
      if (k >= 1.0) this.anims.splice(i, 1);
    }
  },

  draw(now) {
    const ctx = this.ctx;
    if (!ctx) return;
    const dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    for (const a of this.anims) {
      const k = (now - a.t0) / a.dur;
      if (k >= 0 && k < 1) this.drawServe(ctx, a, k, now);
    }
  },

  // ---- 포장 + 건네기 + 동전/지폐 정산 ----
  drawServe(ctx, a, k, now) {
    const fx = a.from.x, fy = a.from.y;
    const tx = a.to.x, ty = a.to.y;
    const ing = ING[a.ing] || ING.honey;

    // 1) 종이컵(기름종이 봉투) 들고 올라오기: k 0 ~ 0.18
    const rise = easeOut(clamp(k / 0.18, 0, 1));
    const cupH = 46, cupW = 44;
    let cupY = fy + 86 * (1 - rise) - 10; // 컵 윗 입구 y
    // 2) 건네기: k 0.30 ~ 0.46 살짝 위로 톡
    const handoff = clamp((k - 0.30) / 0.16, 0, 1);
    if (handoff > 0) cupY -= Math.sin(handoff * Math.PI) * 12;
    // 3) 동전 정산 뒤 컵 내리기: k 0.62 ~ 0.86
    const down = easeInOut(clamp((k - 0.62) / 0.26, 0, 1));
    cupY += down * 96;
    const cupAlpha = k > 0.9 ? clamp(1 - (k - 0.9) / 0.1, 0, 1) : 1;
    const cx = fx;

    // v25: 집게로 반 접은 호떡을 집어 · 반으로 접어 · 종이컵에 쏙 끼우는 짧은 포장 모션(3D 포장 모션과 같은 박자)
    if (k < 0.24) {
      const pk = clamp(k / 0.20, 0, 1);
      const e = easeOut(pk);
      const hx = cx + 26 * (1 - e), hy = cupY - 24 + 30 * e, hr = 14 * (1 - 0.24 * e);
      ctx.save();
      ctx.globalAlpha = clamp(1 - clamp((pk - 0.82) / 0.18, 0, 1), 0, 1);
      // 반으로 접히며 납작해지는 호떡(반달 모양)
      const foldY = 1 - 0.42 * pk;
      const hg = ctx.createRadialGradient(hx - hr * 0.3, hy - hr * 0.3, hr * 0.1, hx, hy, hr * 1.05);
      hg.addColorStop(0, '#fff3d2'); hg.addColorStop(0.55, ing.dough); hg.addColorStop(1, '#a9762a');
      ctx.fillStyle = hg; ctx.beginPath(); ctx.ellipse(hx, hy, hr, hr * foldY, 0.25, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(90,55,18,0.65)'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = ing.fill; ctx.beginPath(); ctx.arc(hx - hr * 0.15, hy, hr * 0.20 * foldY, 0, Math.PI * 2); ctx.fill();
      // 스테인리스 집게 두 쪽 — 오른쪽에서 뻗어 호떡을 집는다
      ctx.strokeStyle = '#d7dde4'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(hx + hr * 0.85, hy - 2); ctx.lineTo(hx + hr + 24, hy - 9 - 4 * pk); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(hx + hr * 0.85, hy + 2); ctx.lineTo(hx + hr + 24, hy + 5 + 4 * pk); ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = cupAlpha;

    // ---- 3차: 짧은 손목 커프스 + 손(긴 막대 팔 없음) : 컵을 쥐고 살짝 올라옴 ----
    const handY = cupY + cupH + 8;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = SLEEVE; ctx.lineWidth = 26;
    ctx.beginPath(); ctx.moveTo(cx + 8, handY + 30); ctx.lineTo(cx + 5, handY + 18); ctx.stroke();
    ctx.strokeStyle = SLEEVE_D; ctx.globalAlpha = 0.4 * cupAlpha; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(cx + 13, handY + 30); ctx.lineTo(cx + 10, handY + 22); ctx.stroke();
    ctx.restore();
    // 커프스
    ctx.save();
    ctx.strokeStyle = '#b49a68'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(cx - 12, handY + 30); ctx.lineTo(cx + 24, handY + 30); ctx.stroke();
    ctx.restore();
    // 손바닥(컵 뒤)
    ctx.fillStyle = SKIN;
    ctx.beginPath(); ctx.ellipse(cx + 2, handY + 12, 22, 18, 0, 0, Math.PI * 2); ctx.fill();

    // ---- 종이컵 (기름종이 봉투 감싼 컵) ----
    const topY = cupY, botY = cupY + cupH;
    const tw = cupW / 2, bw = cupW * 0.36;
    // 컵 몸체
    ctx.save();
    const cg = ctx.createLinearGradient(cx - tw, topY, cx + tw, botY);
    cg.addColorStop(0, '#fffdf6'); cg.addColorStop(0.5, '#f1e8d4'); cg.addColorStop(1, '#d8ccb2');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(cx - tw, topY); ctx.lineTo(cx + tw, topY); ctx.lineTo(cx + bw, botY); ctx.lineTo(cx - bw, botY); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,60,25,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
    // 종이컵 빨간 띠 + '호떡' 글자
    ctx.fillStyle = '#c8372a';
    ctx.beginPath(); ctx.moveTo(cx - tw * 0.93, topY + 11); ctx.lineTo(cx + tw * 0.93, topY + 11); ctx.lineTo(cx + tw * 0.86, topY + 22); ctx.lineTo(cx - tw * 0.86, topY + 22); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff7e0'; ctx.font = '700 10px Jua, "Noto Sans KR", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('호떡', cx, topY + 16.5);
    // 기름종이 봉투(아래쪽 감싼 크라프트지) + 구김선
    ctx.fillStyle = 'rgba(214, 178, 116, 0.92)';
    ctx.beginPath();
    ctx.moveTo(cx - bw - 2.5, topY + 25); ctx.lineTo(cx + bw + 2.5, topY + 25); ctx.lineTo(cx + bw - 1, botY + 2); ctx.lineTo(cx - bw + 1, botY + 2); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(120, 82, 34, 0.55)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx - bw + 4, topY + 31); ctx.lineTo(cx + bw - 5, topY + 33); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - bw + 3, topY + 39); ctx.lineTo(cx + bw - 3, topY + 37); ctx.stroke();
    ctx.strokeStyle = 'rgba(90,60,25,0.6)'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(cx - bw + 1, botY + 2); ctx.lineTo(cx - bw - 2.5, topY + 25); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + bw - 1, botY + 2); ctx.lineTo(cx + bw + 2.5, topY + 25); ctx.stroke();
    // 컵 입구(타원)
    ctx.fillStyle = 'rgba(190, 165, 120, 0.9)';
    ctx.beginPath(); ctx.ellipse(cx, topY, tw, 5.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4a3014';
    ctx.beginPath(); ctx.ellipse(cx, topY + 0.5, tw - 4, 3.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // ---- 호떡이 컵 안으로 쏙: k 0.16 ~ 0.30 ----
    if (k >= 0.14 && k < 0.38) {
      const p = easeInOut(clamp((k - 0.14) / 0.14, 0, 1));
      const hy = (topY - 30) + (topY - 2 - (topY - 30)) * p;
      const hr = 15 * (1 - p * 0.42);
      ctx.save();
      ctx.globalAlpha = (1 - clamp((k - 0.32) / 0.06, 0, 1)) * cupAlpha;
      const hg = ctx.createRadialGradient(cx - hr * 0.3, hy - hr * 0.3, hr * 0.1, cx, hy, hr * 1.05);
      hg.addColorStop(0, '#fff3d2'); hg.addColorStop(0.55, ing.dough); hg.addColorStop(1, '#a9762a');
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(cx, hy, hr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(90,55,18,0.6)'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = ing.fill; ctx.beginPath(); ctx.arc(cx, hy, hr * 0.22, 0, Math.PI * 2); ctx.fill();
      // 5차(리얼리티): 한 입 베어 문 자국 (손님이 호호~ 불며 먹는 리액션)
      if (p > 0.55) {
        ctx.fillStyle = 'rgba(74,40,12,0.88)';
        ctx.beginPath(); ctx.ellipse(cx + hr * 0.46, hy - hr * 0.12, hr * 0.34, hr * 0.24, 0.45, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    // 5차(리얼리티): 겨울 포장마차 — 컵 위로 모락모락 하얀 김
    // v25: ✨ 속 듬뿍 호떡은 컵 위에 작은 금빛 배지로 표시
    if (a.cupExtra && k >= 0.18 && k < 0.9) {
      ctx.save(); ctx.globalAlpha = cupAlpha;
      ctx.font = '800 10px Jua, "Noto Sans KR", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const bt = '✨ 속 듬뿍'; const bw3 = ctx.measureText(bt).width + 10;
      ctx.fillStyle = 'rgba(78,52,6,0.94)'; rr(ctx, cx - bw3 / 2, topY - 30, bw3, 16, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(255,224,102,0.95)'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = '#fff2c4'; ctx.fillText(bt, cx, topY - 21.5);
      ctx.restore();
    }
    if (k >= 0.16 && k < 0.72) {
      const sk = clamp((k - 0.16) / 0.56, 0, 1);
      ctx.save();
      for (let q = 0; q < 3; q++) {
        const ph = (sk * 1.6 + q * 0.33) % 1;
        const wx = cx + Math.sin(ph * 5 + q * 2.1) * 7 + (q - 1) * 8;
        const wy = topY - 8 - ph * 26;
        const wg = ctx.createRadialGradient(wx, wy, 0, wx, wy, 7 + ph * 7);
        wg.addColorStop(0, 'rgba(255,250,236,' + (0.55 * (1 - ph) * cupAlpha * (1 - clamp((sk - 0.8) / 0.2, 0, 1))) + ')');
        wg.addColorStop(1, 'rgba(255,250,236,0)');
        ctx.fillStyle = wg; ctx.beginPath(); ctx.arc(wx, wy, 7 + ph * 7, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    // ---- 손가락(컵 앞을 감쌈) ----
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const fyy = cupY + 20 + i * 7.5;
      const fw = (i === 3 ? 15 : 19);
      ctx.fillStyle = i % 2 ? SKIN : SKIN_L;
      rr(ctx, cx - cupW * 0.44 - 2, fyy, fw, 6.4, 3.2); ctx.fill();
      ctx.strokeStyle = 'rgba(120,70,35,0.45)'; ctx.lineWidth = 1; ctx.stroke();
    }
    // 엄지
    ctx.save(); ctx.translate(cx + cupW * 0.32, cupY + 30); ctx.rotate(0.5);
    ctx.fillStyle = SKIN_L; rr(ctx, 0, -3.2, 17, 6.4, 3.2); ctx.fill(); ctx.strokeStyle = 'rgba(120,70,35,0.45)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
    ctx.restore();
    ctx.restore();

    // 5차(리얼리티): 손님 리액션 말풍선 — '호호~ 뜨끈!' / '꿀맛!' / 취향 맞춤 '바삭해서 최고!' (컵을 건넬 때 잠깐 톡)
    if (a.react && k >= 0.30 && k < 0.86) {
      const bp = clamp((k - 0.30) / 0.14, 0, 1);
      const fade = 1 - clamp((k - 0.78) / 0.08, 0, 1);
      const sc = 0.7 + 0.3 * easeOut(bp) + 0.05 * Math.sin(bp * Math.PI);
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.font = '800 13px Jua, "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tw = ctx.measureText(a.react).width + 16;
      const bh = 22;
      const bx = cx, by = fy - 30 - bp * 4;
      ctx.translate(bx, by); ctx.scale(sc, sc); ctx.translate(-bx, -by);
      ctx.fillStyle = a.prefMatch ? 'rgba(255,226,166,0.97)' : 'rgba(255,246,220,0.97)';
      rr(ctx, bx - tw / 2, by - bh / 2, tw, bh, 10); ctx.fill();
      ctx.strokeStyle = a.prefMatch ? 'rgba(255,150,50,0.95)' : 'rgba(120,80,30,0.7)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(bx - 5, by + bh / 2 - 1); ctx.lineTo(bx + 2, by + bh / 2 + 7); ctx.lineTo(bx + 7, by + bh / 2 - 1); ctx.closePath(); ctx.fill();
      ctx.fillStyle = a.prefMatch ? '#6a2a04' : '#5a3408';
      ctx.fillText(a.react, bx, by + 1);
      ctx.restore();
    }

    // v27: 특제 토핑 뿌리기 — armed 토핑을 서빙하면 손님 카드·컵 위로 시나몬 가루(/꿀 방울)가 톡톡·줄줄 내려앉는다 (리액션 말풍선 위에 그려 확실히 보이게)
    if (a.topping && k >= 0.06 && k < 0.54) {
      const tk = clamp((k - 0.06) / 0.40, 0, 1);
      const fade = clamp(1 - (tk - 0.80) / 0.20, 0, 1) * cupAlpha;
      const topSrc = Math.max(6, Math.min(fy - 36, topY - 40)), hitY = topY + 18;
      ctx.save();
      if (a.topping === 'cinnamon') {
        const pal = ['#8b5a2b', '#a86b34', '#c98a45', '#6f4520', '#d9a25a', '#b97a3a'];
        // 위에서 톡톡 뿌리는 시나몬 가루 — 손님 카드 폭 전체에 내려앉는다
        for (let q = 0; q < 28; q++) {
          const ph = (tk * 1.7 + q * 0.113) % 1;
          const lane = ((q % 7) - 3) * 12 + (q % 2 ? 4 : -4);
          const x = cx + lane + Math.sin(ph * 5 + q) * 4;
          const y = topSrc + (hitY - topSrc) * ph;
          const r = 1.6 + (q % 3) * 0.8;
          ctx.globalAlpha = fade * (1 - Math.max(0, ph - 0.84) / 0.16);
          ctx.fillStyle = pal[q % pal.length];
          ctx.save(); ctx.translate(x, y); ctx.rotate(q + ph * 5);
          ctx.fillRect(-r, -r * 0.72, r * 2, r * 1.44);
          ctx.restore();
        }
        ctx.globalAlpha = fade * 0.95; ctx.fillStyle = '#ffe79a';
        for (let q = 0; q < 5; q++) {
          const ph = (tk * 2 + q * 0.2) % 1, ang = q * 1.257 + tk * 2;
          ctx.beginPath(); ctx.arc(cx + Math.cos(ang) * (16 + ph * 22), topY - 34 - ph * 12, 2.2 * (1 - ph), 0, Math.PI * 2); ctx.fill();
        }
      } else if (a.topping === 'extraHoney') {
        const pal = ['#ffb400', '#ffcc33', '#ff9a00', '#ffdf6b'];
        // 호박빛 꿀 방울이 줄줄 — 넓게 떨어져 컵으로 들어간다
        for (let q = 0; q < 16; q++) {
          const ph = (tk * 1.5 + q * 0.157) % 1;
          const lane = ((q % 5) - 2) * 14 + (q % 2 ? 5 : -5);
          const x = cx + lane + Math.sin(q * 1.7 + ph * 4) * 3;
          const y = topSrc + 6 + (hitY - topSrc - 6) * ph;
          const r = 2.5 + (q % 3) * 1.1;
          ctx.globalAlpha = fade * 0.97; ctx.shadowColor = '#ffb400'; ctx.shadowBlur = 8;
          ctx.fillStyle = pal[q % pal.length];
          ctx.beginPath(); ctx.ellipse(x, y, r * 0.78, r * 1.5, 0, 0, Math.PI * 2); ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = 'rgba(255,252,228,0.9)'; ctx.beginPath(); ctx.arc(x - r * 0.26, y - r * 0.42, r * 0.28, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
    }

    // ---- 동전 · 지폐가 짤랑거리며 매출로 날아가 꽂힘: k 0.44 ~ 1.0 ----
    const coins = [
      { d: 0.00, dx: -13, sp: 0.34, kind: 'coin', r: 10, arc: 34 },
      { d: 0.045, dx: 12, sp: 0.34, kind: 'coin', r: 8.4, arc: 58 },
      { d: 0.085, dx: -3, sp: 0.36, kind: 'bill', r: 11, arc: 80 },
      { d: 0.13, dx: 16, sp: 0.33, kind: 'coin', r: 9.4, arc: 44 },
      { d: 0.18, dx: -17, sp: 0.32, kind: 'coin', r: 8, arc: 66 },
      { d: 0.225, dx: 6, sp: 0.30, kind: 'bill', r: 10, arc: 90 },
      { d: 0.27, dx: -9, sp: 0.30, kind: 'coin', r: 9, arc: 52 },
      { d: 0.31, dx: 14, sp: 0.28, kind: 'coin', r: 7.6, arc: 70 },
    ];
    for (const c of coins) {
      const p = (k - 0.44 - c.d) / c.sp;
      if (p < 0 || p > 1) continue;
      const sx = cx + c.dx, sy = topY - 6;
      const e = easeOut(p);
      const mx = (sx + tx) / 2 + c.dx * 1.6, my = Math.min(sy, ty) - c.arc;
      const u = 1 - e;
      const x = u * u * sx + 2 * u * e * mx + e * e * tx;
      const y = u * u * sy + 2 * u * e * my + e * e * ty;
      const alpha = p > 0.9 ? clamp((1 - p) / 0.1, 0, 1) : 1;
      ctx.save();
      ctx.globalAlpha = alpha * cupAlpha;
      ctx.translate(x, y);
      if (c.kind === 'coin') {
        ctx.rotate(p * 9 + c.dx);
        const g = ctx.createRadialGradient(-c.r * 0.3, -c.r * 0.3, 0.5, 0, 0, c.r);
        g.addColorStop(0, '#fff6c8'); g.addColorStop(0.5, '#ffd24a'); g.addColorStop(1, '#c98a14');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, c.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#8a5a0a'; ctx.lineWidth = 1.3; ctx.stroke();
        ctx.fillStyle = '#8a5a0a'; ctx.font = '900 ' + Math.round(c.r * 1.1) + 'px "Noto Sans KR", sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('₩', 0, 0.5);
      } else {
        ctx.rotate(Math.sin(p * Math.PI) * 0.5 + c.dx * 0.03);
        const bw2 = 30, bh2 = 15;
        const bg = ctx.createLinearGradient(-bw2 / 2, -bh2 / 2, bw2 / 2, bh2 / 2);
        bg.addColorStop(0, '#d9f2cf'); bg.addColorStop(0.5, '#9fd38a'); bg.addColorStop(1, '#6fae5c');
        ctx.fillStyle = bg; rr(ctx, -bw2 / 2, -bh2 / 2, bw2, bh2, 2.5); ctx.fill();
        ctx.strokeStyle = '#3f6e34'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#e9f7e0'; ctx.beginPath(); ctx.arc(0, 0, 4.2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#3f7a34'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, 4.2, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
      // 꽂히는 순간 반짝
      if (p > 0.86 && p < 0.99) {
        ctx.save();
        ctx.globalAlpha = 1 - (p - 0.86) / 0.13;
        ctx.fillStyle = '#fff7c8';
        for (let q = 0; q < 5; q++) {
          const a2 = q * Math.PI * 2 / 5 + p * 4;
          ctx.beginPath(); ctx.arc(tx + Math.cos(a2) * (8 + (p - 0.86) * 40), ty + Math.sin(a2) * (8 + (p - 0.86) * 40), 2.2, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
    }

    // ---- '+금액원' 매출 옆에서 떠오르는 텍스트: k 0.78 ~ 1.0 ----
    if (k >= 0.78) {
      const p = clamp((k - 0.78) / 0.22, 0, 1);
      ctx.save();
      ctx.globalAlpha = Math.min(1, (1 - p) * 1.8);
      ctx.font = '900 ' + Math.round(17 + p * 4) + 'px Jua, "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,12,4,0.85)';
      const txt = '+' + fmtWon(a.amount) + '원';
      const tyy = ty - 16 - p * 24;
      ctx.strokeText(txt, tx, tyy); ctx.fillStyle = a.perfect ? '#ffe066' : '#ffd9a0'; ctx.fillText(txt, tx, tyy);
      ctx.restore();
    }
  },
};
