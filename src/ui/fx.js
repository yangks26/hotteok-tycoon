// 달콤 바삭 호떡 타이쿤 — 캔버스 파티클/플로팅 텍스트 (김 모락모락·연기·불꽃·얼음 조각·동전 텍스트)
export const FX = {
  parts: [],
  texts: [],
  flies: [],
  cv: null, ctx: null, dpr: 1,
  // v7: 3D 위에 얹는 2D 파티클 오버레이 — 화면 좌표(클라이언트 px) 기준 고정 캔버스(#fxcvs)
  init(cv) {
    this.cv = cv; this.ctx = cv ? cv.getContext('2d') : null;
    this.resize();
  },
  resize() {
    if (!this.cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = dpr;
    this.cv.width = Math.round(window.innerWidth * dpr); this.cv.height = Math.round(window.innerHeight * dpr);
  },
  render() {
    const ctx = this.ctx; if (!ctx) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    this.draw(ctx);
  },
  clear() { this.parts.length = 0; this.texts.length = 0; this.flies.length = 0; },
  spawnSteam(x, y, n) {
    for (let i = 0; i < (n || 3); i++) {
      this.parts.push({ type: 'steam', x: x + (Math.random() - 0.5) * 20, y: y - 4, vx: (Math.random() - 0.5) * 14, vy: -22 - Math.random() * 26,
        life: 0, max: 700 + Math.random() * 500, size: 7 + Math.random() * 9, rot: Math.random() * 6 });
    }
  },
  spawnSmoke(x, y, n, dark) {
    for (let i = 0; i < (n || 6); i++) {
      this.parts.push({ type: dark ? 'smokeDark' : 'smoke', x: x + (Math.random() - 0.5) * 26, y: y + (Math.random() - 0.5) * 16,
        vx: (Math.random() - 0.5) * 34, vy: -18 - Math.random() * 30, life: 0, max: 600 + Math.random() * 500,
        size: 12 + Math.random() * 14, rot: Math.random() * 6 });
    }
  },
  spawnSparks(x, y, n, color) {
    for (let i = 0; i < (n || 10); i++) {
      const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 190;
      this.parts.push({ type: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 0, max: 350 + Math.random() * 350,
        size: 2 + Math.random() * 3, color: color || '#ffcf5c', rot: 0 });
    }
  },
  // 2차: 탄 호떡에서 올라오는 재(회색 부스러기)와 잔불(주황 불씨)
  spawnAsh(x, y, n) {
    for (let i = 0; i < (n || 2); i++) {
      this.parts.push({ type: 'ash', x: x + (Math.random() - 0.5) * 26, y: y + (Math.random() - 0.5) * 16,
        vx: (Math.random() - 0.5) * 26, vy: -26 - Math.random() * 26, life: 0, max: 700 + Math.random() * 500,
        size: 2.2 + Math.random() * 2.6, color: Math.random() < 0.5 ? '#8d8880' : '#b8b2a6', rot: Math.random() * 6 });
    }
  },
  spawnEmber(x, y, n) {
    for (let i = 0; i < (n || 1); i++) {
      this.parts.push({ type: 'ember', x: x + (Math.random() - 0.5) * 22, y: y + (Math.random() - 0.5) * 12,
        vx: (Math.random() - 0.5) * 40, vy: -34 - Math.random() * 40, life: 0, max: 420 + Math.random() * 300,
        size: 2 + Math.random() * 2, color: Math.random() < 0.5 ? '#ff7b2a' : '#ffb545', rot: 0 });
    }
  },
  spawnIce(x, y, n) {
    for (let i = 0; i < (n || 5); i++) {
      const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 120;
      this.parts.push({ type: 'ice', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30, life: 0, max: 380 + Math.random() * 260,
        size: 3 + Math.random() * 4, color: '#bfe9ff', rot: Math.random() * 6 });
    }
  },
  // 5차(리얼리티): 과압 '속 터짐' — 반죽 옆구리로 속재료(꿀·씨앗·치즈)가 튀어 나와 눌어붙는 방울
  spawnBurst(x, y, n, color) {
    for (let i = 0; i < (n || 10); i++) {
      const a = Math.random() * Math.PI * 2, sp = 26 + Math.random() * 110;
      this.parts.push({ type: 'burst', x: x + (Math.random() - 0.5) * 10, y: y + (Math.random() - 0.5) * 8,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 26, life: 0, max: 420 + Math.random() * 420,
        size: 2.6 + Math.random() * 3.6, color: color || '#ffc93c', rot: Math.random() * 6 });
    }
  },
  spawnText(x, y, text, color, size) {
    this.texts.push({ x, y, vy: -38, life: 0, max: 900, text, color: color || '#ffe08a', size: size || 15 });
  },
  // 6차: 빨간 미니 소화기 하얀 분말
  spawnPowder(x, y, n) {
    for (let i = 0; i < (n || 6); i++) {
      const a = Math.random() * Math.PI * 2, sp = 18 + Math.random() * 70;
      this.parts.push({ type: 'powder', x: x + (Math.random() - 0.5) * 16, y: y + (Math.random() - 0.5) * 12,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 26, life: 0, max: 420 + Math.random() * 420,
        size: 5 + Math.random() * 8, rot: Math.random() * 6 });
    }
  },
  // v10: 누를 때·기름 부을 때 철판에 튀는 미세 기름방울 스파크
  spawnOilDrop(x, y, n) {
    for (let i = 0; i < (n || 4); i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, sp = 46 + Math.random() * 140;
      this.parts.push({ type: 'drop', x: x + (Math.random() - 0.5) * 16, y: y + (Math.random() - 0.5) * 8,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20, life: 0, max: 280 + Math.random() * 260,
        size: 1.6 + Math.random() * 2.2, color: Math.random() < 0.5 ? '#ffd85e' : '#ffeaa0', rot: 0 });
    }
  },
  spawnFly(emoji, x0, y0, x1, y1) {
    this.flies.push({ emoji, x0, y0, x1, y1, life: 0, max: 520 });
  },
  // v27: ✨ 시나몬 톡톡 — 서빙 순간 갈색빛 시나몬 가루가 톡톡 내려앉는 가루 파티클
  spawnCinnamon(x, y, n) {
    const pal = ['#8b5a2b', '#a86b34', '#c98a45', '#6f4520', '#d9a25a'];
    for (let i = 0; i < (n || 16); i++) {
      this.parts.push({ type: 'cinna', x: x + (Math.random() - 0.5) * 46, y: y + (Math.random() - 0.5) * 18 - 8,
        vx: (Math.random() - 0.5) * 70, vy: 34 + Math.random() * 66, life: 0, max: 460 + Math.random() * 360,
        size: 1.6 + Math.random() * 2.2, color: pal[(Math.random() * pal.length) | 0], rot: Math.random() * 6 });
    }
  },
  // v27: 🍯 꿀 한 스푼 더 — 서빙 순간 호박빛 꿀 방울이 줄줄 떨어지는 파티클
  spawnHoney(x, y, n) {
    const pal = ['#ffb400', '#ffcc33', '#ff9a00', '#ffdf6b'];
    for (let i = 0; i < (n || 12); i++) {
      this.parts.push({ type: 'honey', x: x + (Math.random() - 0.5) * 34, y: y + (Math.random() - 0.5) * 12 - 10,
        vx: (Math.random() - 0.5) * 34, vy: 40 + Math.random() * 80, life: 0, max: 460 + Math.random() * 320,
        size: 2.2 + Math.random() * 2.4, color: pal[(Math.random() * pal.length) | 0], rot: 0 });
    }
  },
  // v30: 🧂 시나몬 톡톡 — 3D 시나몬 병 입구(위)에서 종이컵 호떡 위(아래)로 갈색 가루가 쏟아져 내려앉는다
  spawnCinnaShower(x0, y0, x1, y1, n) {
    const pal = ['#8b5a2b', '#a86b34', '#c98a45', '#6f4520', '#d9a25a'];
    const N = n || 20;
    for (let i = 0; i < N; i++) {
      const dur = 420 + Math.random() * 260;
      const sx = x0 + (Math.random() - 0.5) * 28, sy = y0 + (Math.random() - 0.5) * 10;
      const ex = x1 + (Math.random() - 0.5) * 44, ey = y1 + (Math.random() - 0.5) * 14;
      this.parts.push({ type: 'cinna', x: sx, y: sy, vx: (ex - sx) / (dur / 1000), vy: (ey - sy) / (dur / 1000) - 30,
        life: 0, max: dur, size: 1.8 + Math.random() * 2.4, color: pal[(Math.random() * pal.length) | 0], rot: Math.random() * 6 });
    }
  },
  // 토핑 종류별 서빙 이펙트 묶음
  spawnTopping(kind, x, y) {
    if (kind === 'cinnamon') { this.spawnCinnamon(x, y, 18); this.spawnSparks(x, y, 6, '#ffd27a'); }
    else if (kind === 'extraHoney') { this.spawnHoney(x, y, 14); this.spawnSparks(x, y, 5, '#ffd45e'); }
  },
  // v25: 누르개로 압착할 때 호떡 가장자리에서 부글부글 올라와 톡 터지는 기름 거품(지글 연출)
  spawnBubble(x, y, n) {
    for (let i = 0; i < (n || 1); i++) {
      const a = Math.random() * Math.PI * 2, sp = 8 + Math.random() * 22;
      this.parts.push({ type: 'bubble', x: x + (Math.random() - 0.5) * 5, y: y + (Math.random() - 0.5) * 4,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.5 - 14, life: 0, max: 240 + Math.random() * 220,
        size: 1.8 + Math.random() * 2.6, color: Math.random() < 0.5 ? '#ffe27a' : '#ffd04a', rot: 0 });
    }
  },
  update(dt) {
    const k = dt / 1000;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life += dt;
      if (p.life >= p.max) { this.parts.splice(i, 1); continue; }
      p.x += p.vx * k; p.y += p.vy * k;
      if (p.type === 'spark' || p.type === 'ice' || p.type === 'burst' || p.type === 'drop') p.vy += 420 * k;
      else if (p.type === 'cinna' || p.type === 'honey') p.vy += 150 * k;
      else if (p.type === 'ember') { p.vy -= 14 * k; }
      else p.vy -= 8 * k;
      p.vx *= (1 - 0.6 * k);
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life += dt; t.y += t.vy * k; t.vy *= (1 - 1.2 * k);
      if (t.life >= t.max) this.texts.splice(i, 1);
    }
    for (let i = this.flies.length - 1; i >= 0; i--) {
      const f = this.flies[i];
      f.life += dt;
      if (f.life >= f.max) this.flies.splice(i, 1);
    }
  },
  draw(ctx) {
    for (const p of this.parts) {
      const a = p.life / p.max;
      const alpha = p.type === 'spark' || p.type === 'ice' || p.type === 'ember' || p.type === 'burst' || p.type === 'drop' || p.type === 'cinna' || p.type === 'honey' ? 1 - a : Math.sin(Math.PI * Math.min(1, a)) * 0.85;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      if (p.type === 'steam') {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * (1 + a));
        g.addColorStop(0, 'rgba(255,244,220,0.75)'); g.addColorStop(1, 'rgba(255,244,220,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 + a), 0, Math.PI * 2); ctx.fill();
      } else if (p.type === 'smoke' || p.type === 'smokeDark') {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * (1 + a * 1.4));
        if (p.type === 'smokeDark') { g.addColorStop(0, 'rgba(40,28,20,0.7)'); g.addColorStop(1, 'rgba(40,28,20,0)'); }
        else { g.addColorStop(0, 'rgba(200,205,215,0.5)'); g.addColorStop(1, 'rgba(200,205,215,0)'); }
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 + a * 1.4), 0, Math.PI * 2); ctx.fill();
      } else if (p.type === 'spark') {
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 - a * 0.6), 0, Math.PI * 2); ctx.fill();
      } else if (p.type === 'drop') {
        ctx.save(); ctx.shadowColor = '#ffcf4a'; ctx.shadowBlur = 5; ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, p.size * (1 - a * 0.35), p.size * 1.35 * (1 - a * 0.35), Math.atan2(p.vy, p.vx) + Math.PI / 2, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      } else if (p.type === 'bubble') {
        // 기름 거품: 속이 밝은 금빛 링 — 살짝 부풀다가 톡 사라진다
        const r = p.size * (0.7 + 0.6 * Math.sin(Math.PI * Math.min(1, a)));
        ctx.save(); ctx.globalAlpha = Math.max(0, alpha) * (1 - a);
        ctx.strokeStyle = p.color; ctx.lineWidth = 1.2; ctx.shadowColor = '#ffcf4a'; ctx.shadowBlur = 4;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(255,244,190,0.65)'; ctx.beginPath(); ctx.arc(p.x - r * 0.3, p.y - r * 0.3, r * 0.34, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      } else if (p.type === 'ice') {
        ctx.fillStyle = p.color; ctx.translate(p.x, p.y); ctx.rotate(p.rot + p.life * 0.01);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      } else if (p.type === 'ash') {
        ctx.fillStyle = p.color; ctx.translate(p.x, p.y); ctx.rotate(p.rot + p.life * 0.004);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.8);
      } else if (p.type === 'ember') {
        ctx.save(); ctx.shadowColor = p.color; ctx.shadowBlur = 6; ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 - a * 0.5), 0, Math.PI * 2); ctx.fill(); ctx.restore();
      } else if (p.type === 'burst') {
        ctx.save(); ctx.fillStyle = p.color; ctx.strokeStyle = 'rgba(90,50,10,0.55)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, p.size * (1 - a * 0.2), p.size * 0.72 * (1 - a * 0.2), p.rot + p.life * 0.004, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,252,230,0.7)'; ctx.beginPath(); ctx.arc(p.x - p.size * 0.3, p.y - p.size * 0.25, p.size * 0.24, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      } else if (p.type === 'powder') {
        const rp = p.size * (1 + a * 1.1);
        const pg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rp);
        pg.addColorStop(0, 'rgba(255,255,252,0.92)'); pg.addColorStop(0.55, 'rgba(232,238,246,0.6)'); pg.addColorStop(1, 'rgba(220,228,240,0)');
        ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(p.x, p.y, rp, 0, Math.PI * 2); ctx.fill();
      } else if (p.type === 'cinna') {
        // 시나몬 가루: 작은 갈색 부스러기 — 살짝 돌며 톡톡 내려앉는다
        ctx.fillStyle = p.color; ctx.translate(p.x, p.y); ctx.rotate(p.rot + p.life * 0.006);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.8);
      } else if (p.type === 'honey') {
        // 꿀 방울: 호박빛 타원 물방울 + 하얀 하이라이트
        ctx.save(); ctx.shadowColor = '#ffb400'; ctx.shadowBlur = 6; ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, p.size * 0.86, p.size * 1.5, Math.atan2(p.vy, p.vx) - Math.PI / 2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,250,220,0.85)'; ctx.beginPath(); ctx.arc(p.x - p.size * 0.25, p.y - p.size * 0.35, p.size * 0.24, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
    for (const t of this.texts) {
      const a = t.life / t.max;
      ctx.save(); ctx.globalAlpha = Math.min(1, (1 - a) * 1.6);
      ctx.font = '700 ' + t.size + 'px Jua, "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,12,4,0.85)';
      ctx.strokeText(t.text, t.x, t.y); ctx.fillStyle = t.color; ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
    for (const f of this.flies) {
      const k = f.life / f.max;
      const e = 1 - Math.pow(1 - k, 2);
      const x = f.x0 + (f.x1 - f.x0) * e;
      const y = f.y0 + (f.y1 - f.y0) * e - Math.sin(Math.PI * k) * 60;
      ctx.save(); ctx.globalAlpha = k < 0.85 ? 1 : (1 - k) / 0.15;
      ctx.font = '700 30px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(f.emoji, x, y);
      ctx.restore();
    }
  },
};
