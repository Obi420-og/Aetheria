// Aetheria — procedural moody backdrop shared by every screen.
// Everything is seeded and drawn with canvas paths: sky, rift orb, aurora,
// floating islands, crystal spires, motes. No image assets, no framework.

import { Rng, hashString } from '../core/rng.js';
import { glowCircle, glowEllipse, rgba } from '../ui/draw.js';
import { VW, VH } from '../ui/theme.js';

const REPEAT_W = 1800;

export const MENU_ENV = {
  theme: 'menu',
  skyTop: '#04050d',
  skyBottom: '#170b2e',
  horizon: '#7c4dff',
  accent: '#67f2ff',
  accent2: '#b37bff',
  fog: '#1a1236',
  ground: '#070912',
  star: '#dfe9ff',
};

export class Backdrop {
  constructor(env = MENU_ENV, seed = 1) {
    this.env = env;
    const rng = new Rng(hashString(`aetheria:backdrop:${env.theme}:${seed}`));
    this.stars = Array.from({ length: 120 }, () => ({
      x: rng.float(0, VW),
      y: rng.float(0, VH * 0.72),
      r: rng.float(0.5, 1.9),
      phase: rng.float(0, Math.PI * 2),
      speed: rng.float(0.5, 2.2),
      alpha: rng.float(0.25, 0.9),
    }));
    this.islands = [0, 1, 2].map((layer) => {
      const parallax = [0.05, 0.12, 0.24][layer];
      const count = [5, 5, 4][layer];
      const sizeScale = [0.45, 0.72, 1][layer];
      return {
        parallax,
        islands: Array.from({ length: count }, () => {
          const w = rng.float(90, 240) * sizeScale;
          const points = 8;
          const jag = Array.from({ length: points }, (_, i) => ({
            x: (i / (points - 1) - 0.5) * w,
            y: rng.float(0.1, 0.7) * w * 0.5 * (i % 2 ? 1 : 0.5),
          }));
          const spires = Array.from({ length: rng.int(0, 3) }, () => ({
            x: rng.float(-0.35, 0.35) * w,
            h: rng.float(0.25, 0.7) * w * 0.35,
            w: rng.float(0.05, 0.12) * w,
          }));
          return {
            x: rng.float(0, REPEAT_W),
            y: rng.float(120, 360) + layer * 40,
            w,
            h: w * rng.float(0.28, 0.5),
            jag,
            spires,
            tint: rng.float(0.05, 0.2),
          };
        }),
      };
    });
    this.spires = Array.from({ length: 14 }, () => ({
      x: rng.float(0, VW + 200),
      base: rng.float(560, 640),
      h: rng.float(40, 170),
      w: rng.float(10, 32),
      tint: rng.float(0.4, 1),
      lean: rng.float(-0.35, 0.35),
      phase: rng.float(0, 6),
    }));
    this.motes = Array.from({ length: 46 }, () => ({
      x: rng.float(0, VW + 60),
      y: rng.float(180, VH - 20),
      vx: rng.float(4, 22),
      phase: rng.float(0, Math.PI * 2),
      vy: rng.float(6, 20),
      r: rng.float(1.5, 4.5),
      color: rng.chance(0.5) ? env.accent : env.accent2,
    }));
    this.streaks = Array.from({ length: 4 }, (_, i) => ({
      y: 160 + i * 52,
      phase: rng.float(0, 6),
      speed: rng.float(0.08, 0.18),
      amp: rng.float(18, 48),
      color: i % 2 ? env.accent : env.accent2,
    }));
  }

  draw(ctx, { time = 0, scrollPx = 0, ground = true, dim = 0 } = {}) {
    const env = this.env;
    // Sky
    const sky = ctx.createLinearGradient(0, 0, 0, VH);
    sky.addColorStop(0, env.skyTop);
    sky.addColorStop(0.58, env.skyBottom);
    sky.addColorStop(1, env.ground);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, VW, VH);

    // Stars
    ctx.save();
    for (const s of this.stars) {
      const a = s.alpha * (0.55 + 0.45 * Math.sin(time * s.speed + s.phase));
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = env.star;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Rift orb (parallax distant).
    const orbX = VW * 0.78 - scrollPx * 0.018;
    const orbY = 178 + Math.sin(time * 0.1) * 5;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glowCircle(ctx, orbX, orbY, 260, env.accent, 0.22);
    glowCircle(ctx, orbX, orbY, 150, env.accent2, 0.2);
    ctx.restore();
    ctx.save();
    ctx.translate(orbX, orbY);
    const og = ctx.createRadialGradient(-22, -26, 4, 0, 0, 66);
    og.addColorStop(0, '#ffffff');
    og.addColorStop(0.25, env.accent);
    og.addColorStop(0.75, env.accent2);
    og.addColorStop(1, '#120825');
    ctx.fillStyle = og;
    ctx.beginPath();
    ctx.arc(0, 0, 64, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rgba(env.accent, 0.35);
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate(-0.35 + i * 0.12);
      ctx.beginPath();
      ctx.ellipse(0, 0, 104 + i * 16, 24 + i * 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(env.accent2, 0.07);
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-62 - i * 18, -4 + i * 16);
      ctx.lineTo(62 + i * 18, -10 + i * 16);
      ctx.stroke();
    }
    ctx.restore();

    // Aurora ribbons.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of this.streaks) {
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const x = -80 + (i / 12) * (VW + 160);
        const y = s.y + Math.sin(i * 0.75 + time * s.speed * 4 + s.phase) * s.amp + Math.sin(i * 0.31 + time * 0.2) * 14;
        pts.push([x, y]);
      }
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1];
        const [x1, y1] = pts[i];
        ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2, x1, y1);
      }
      ctx.strokeStyle = rgba(s.color, 0.05);
      ctx.lineWidth = 46;
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 60;
      ctx.stroke();
    }
    ctx.restore();

    // Fog band near horizon.
    const fog = ctx.createLinearGradient(0, VH * 0.45, 0, VH);
    fog.addColorStop(0, rgba(env.fog, 0));
    fog.addColorStop(0.55, rgba(env.fog, 0.3));
    fog.addColorStop(1, rgba(env.fog, 0.75));
    ctx.fillStyle = fog;
    ctx.fillRect(0, VH * 0.45, VW, VH * 0.55);

    // Floating islands, far to near.
    for (const layer of this.islands) {
      for (const isl of layer.islands) {
        let x = (isl.x - scrollPx * layer.parallax - time * 3 * layer.parallax) % REPEAT_W;
        if (x < -260) x += REPEAT_W;
        if (x > VW + 260) continue;
        const y = isl.y + Math.sin(time * 0.3 + isl.x) * 4;
        this._drawIsland(ctx, x, y, isl, layer.parallax);
      }
    }

    // Ground silhouette (menus only; gameplay supplies its own terrain).
    if (ground) {
      const g = ctx.createLinearGradient(0, 540, 0, VH);
      g.addColorStop(0, rgba(env.ground, 0.92));
      g.addColorStop(1, '#02030a');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 600);
      for (let x = 0; x <= VW; x += 40) {
        const y = 592 + Math.sin(x * 0.006 + time * 0.08) * 12 + Math.sin(x * 0.017) * 5;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(VW, VH);
      ctx.lineTo(0, VH);
      ctx.closePath();
      ctx.fill();
      // Spires.
      for (const sp of this.spires) {
        const x = sp.x - (scrollPx * 0.35) % (VW + 200);
        const xx = x < -100 ? x + VW + 200 : x;
        const top = sp.base - sp.h;
        ctx.save();
        ctx.translate(xx, sp.base);
        ctx.rotate(sp.lean);
        const grd = ctx.createLinearGradient(0, 0, 0, -sp.h);
        grd.addColorStop(0, '#06070f');
        grd.addColorStop(1, rgba(env.accent, 0.22 * sp.tint));
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.moveTo(-sp.w * 0.55, 0);
        ctx.lineTo(-sp.w * 0.12, -sp.h);
        ctx.lineTo(sp.w * 0.2, -sp.h * 0.86);
        ctx.lineTo(sp.w * 0.55, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = rgba(env.accent, 0.35 * sp.tint);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle = rgba(env.accent, 0.22);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let x = 0; x <= VW; x += 20) {
        const y = 592 + Math.sin(x * 0.006 + time * 0.08) * 12 + Math.sin(x * 0.017) * 5;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Drifting motes.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const m of this.motes) {
      const x = ((m.x + time * m.vx) % (VW + 60)) - 30;
      const y = m.y + Math.sin(time * 0.5 + m.phase) * m.vy;
      glowCircle(ctx, x, y, m.r * 4, m.color, 0.3);
      ctx.fillStyle = m.color;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.arc(x, y, m.r * 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // Vignette.
    const v = ctx.createRadialGradient(VW / 2, VH / 2, VH * 0.28, VW / 2, VH / 2, VW * 0.72);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, VW, VH);
    if (dim > 0) {
      ctx.fillStyle = `rgba(2,3,10,${dim})`;
      ctx.fillRect(0, 0, VW, VH);
    }
  }

  _drawIsland(ctx, x, y, isl, parallax) {
    const env = this.env;
    ctx.save();
    ctx.translate(x, y);
    // top plate
    ctx.fillStyle = 'rgba(5,7,15,0.82)';
    ctx.beginPath();
    ctx.ellipse(0, 0, isl.w / 2, isl.h * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    // underside jag
    ctx.beginPath();
    ctx.moveTo(-isl.w / 2, 0);
    for (const p of isl.jag) {
      ctx.lineTo(p.x, isl.h + p.y);
    }
    ctx.lineTo(isl.w / 2, 0);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 0, 0, isl.h);
    g.addColorStop(0, 'rgba(9,12,24,0.95)');
    g.addColorStop(1, 'rgba(2,3,8,0.98)');
    ctx.fillStyle = g;
    ctx.fill();
    // rim light
    ctx.strokeStyle = rgba(env.accent, 0.2 + isl.tint * 0.4);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, isl.w / 2, isl.h * 0.22, 0, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    // crystals / trees on top
    for (const sp of isl.spires) {
      const h = sp.h;
      const w = sp.w;
      ctx.beginPath();
      ctx.moveTo(sp.x - w / 2, -isl.h * 0.1);
      ctx.lineTo(sp.x - w * 0.15, -h);
      ctx.lineTo(sp.x + w * 0.2, -h * 0.8);
      ctx.lineTo(sp.x + w / 2, -isl.h * 0.1);
      ctx.closePath();
      ctx.fillStyle = rgba(env.accent, 0.1);
      ctx.fill();
      ctx.strokeStyle = rgba(env.accent, 0.35);
      ctx.lineWidth = 1;
      ctx.stroke();
      if (parallax > 0.2) glowCircle(ctx, sp.x, -h * 0.9, h * 0.5, env.accent, 0.35);
    }
    ctx.restore();
  }
}

export function baseMenuEnv() {
  return MENU_ENV;
}
