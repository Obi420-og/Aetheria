// Aetheria — world renderer: terrain, rift gaps, crystal fields, creatures,
// the finish gate, the vehicle and particles, all drawn from the deterministic
// level/world state. Camera transform lives here so physics stays untouched.

import { Backdrop } from './backdrop.js';
import { drawVehicleLocal } from './vehicle-art.js';
import { Rng, hashString } from '../core/rng.js';
import { glowCircle, glowEllipse, rgba, drawText } from '../ui/draw.js';
import { theme, VW, VH } from '../ui/theme.js';
import { TAU, clamp, clamp01, lerp, angleLerp } from '../core/math.js';
import { VOID_THRESHOLD } from '../physics/terrain.js';

export const CAMERA_ANCHOR_X = 330;
export const CAMERA_ANCHOR_Y = 560;

export class WorldRenderer {
  constructor(level) {
    this.level = level;
    this.env = level.environment;
    this.terrain = level.terrain;
    this.backdrop = new Backdrop(level.environment, level.seed);
    this.gapList = level.gaps;
    this.decor = this._buildDecor();
    this.creaturePalette = {
      wisp: level.environment.accent,
      crawler: level.environment.accent2,
      brute: '#ff7b9c',
    };
  }

  _buildDecor() {
    const rng = new Rng(hashString(`aetheria:decor:${this.level.id}:${this.level.seed}`));
    const decor = [];
    const gapNear = (x, m = 2.5) => this.gapList.some((g) => x > g.x0 - m && x < g.x1 + m);
    for (let x = 10; x < this.level.length - 12; x += rng.float(4, 9)) {
      if (gapNear(x, 3)) continue;
      const h = this.terrain.heightAt(x);
      if (h <= VOID_THRESHOLD) continue;
      const items = [];
      const n = rng.int(1, 3);
      for (let i = 0; i < n; i++) {
        items.push({
          dx: rng.float(-0.5, 0.5),
          h: rng.float(0.22, 0.7),
          w: rng.float(0.08, 0.24),
          lean: rng.float(-0.4, 0.4),
          bright: rng.float(0.25, 0.8),
        });
      }
      decor.push({ x, items });
    }
    return decor;
  }

  draw(ctx, { world, camera, alpha = 0, time = 0, shake = { x: 0, y: 0 }, particles = null }) {
    const { pxPerM } = camera;
    this.backdrop.draw(ctx, {
      time,
      scrollPx: camera.x * pxPerM * 0.42,
      ground: false,
    });
    ctx.save();
    ctx.translate(camera.anchorX + shake.x, camera.anchorY + shake.y);
    ctx.scale(pxPerM, -pxPerM);
    ctx.translate(-camera.x, -camera.y);

    const visibleLeft = camera.x - camera.anchorX / pxPerM - 4;
    const visibleRight = camera.x + (VW - camera.anchorX) / pxPerM + 4;
    this._drawGround(ctx, camera, visibleLeft, visibleRight, time);
    this._drawDecor(ctx, visibleLeft, visibleRight);
    this._drawFinish(ctx, time, visibleLeft, visibleRight);
    this._drawCrystals(ctx, world, visibleLeft, visibleRight, time);
    this._drawCreatures(ctx, world, visibleLeft, visibleRight, time);
    if (world.vehicle) this._drawVehicle(ctx, world, camera, alpha, time);
    if (particles) particles.draw(ctx);
    ctx.restore();
  }

  _solidIntervals() {
    const intervals = [];
    let start = 0;
    const maxX = this.level.length;
    for (const g of this.gapList) {
      if (g.x0 > start) intervals.push([start, g.x0]);
      start = Math.max(start, g.x1);
    }
    if (start < maxX) intervals.push([start, maxX]);
    return intervals;
  }

  _drawGround(ctx, camera, left, right, time) {
    const env = this.env;
    const px = camera.pxPerM;
    const bottom = camera.y - (VH - camera.anchorY) / px - 8;
    const topGrad = camera.y + 8;
    const grad = ctx.createLinearGradient(0, topGrad, 0, bottom);
    grad.addColorStop(0, env.ground);
    grad.addColorStop(0.55, '#05070f');
    grad.addColorStop(1, '#010208');
    const edgeColor = env.accent;

    for (const [a, b] of this._solidIntervals()) {
      const x0 = Math.max(a, Math.floor(left));
      const x1 = Math.min(b, Math.ceil(right));
      if (x1 <= x0) continue;
      ctx.beginPath();
      const step = 1;
      ctx.moveTo(x0, this.terrain.heightAt(x0));
      for (let x = x0 + step; x < x1; x += step) ctx.lineTo(x, this.terrain.heightAt(x));
      ctx.lineTo(x1, this.terrain.heightAt(x1));
      ctx.lineTo(x1, bottom);
      ctx.lineTo(x0, bottom);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // Glowing top edge.
      ctx.save();
      ctx.strokeStyle = rgba(edgeColor, 0.9);
      ctx.lineWidth = 2.4 / px;
      ctx.shadowColor = edgeColor;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(x0, this.terrain.heightAt(x0));
      for (let x = x0 + step; x <= x1; x += step) ctx.lineTo(x, this.terrain.heightAt(x));
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = rgba('#ffffff', 0.35);
      ctx.lineWidth = 0.8 / px;
      ctx.stroke();
      ctx.restore();
    }

    // Rift mist for gaps.
    for (const g of this.gapList) {
      if (g.x1 < left || g.x0 > right) continue;
      const top = Math.max(this.terrain.heightAt(g.x0 - 1), this.terrain.heightAt(g.x1 + 1));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const mg = ctx.createLinearGradient(0, top, 0, bottom);
      mg.addColorStop(0, rgba(edgeColor, 0.4));
      mg.addColorStop(0.35, rgba(theme.colors.violet, 0.16));
      mg.addColorStop(1, rgba(edgeColor, 0));
      ctx.fillStyle = mg;
      ctx.fillRect(g.x0 - 0.3, bottom, g.x1 - g.x0 + 0.6, top - bottom);
      // Rift threads.
      ctx.strokeStyle = rgba(theme.colors.violet, 0.5);
      ctx.lineWidth = 0.045;
      for (let i = 0; i < 4; i++) {
        const xx = g.x0 + ((i + 0.5) / 4) * (g.x1 - g.x0);
        ctx.beginPath();
        for (let y = bottom; y <= top; y += 0.8) {
          const off = Math.sin(y * 1.3 + time * 2 + i * 1.7) * 0.14;
          if (y === bottom) ctx.moveTo(xx + off, y);
          else ctx.lineTo(xx + off, y);
        }
        ctx.stroke();
      }
      // Edge light.
      ctx.strokeStyle = rgba(edgeColor, 0.9);
      ctx.lineWidth = 2.2 / px;
      ctx.shadowColor = edgeColor;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(g.x0, bottom);
      ctx.lineTo(g.x0, top + 0.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(g.x1, bottom);
      ctx.lineTo(g.x1, top + 0.2);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawDecor(ctx, left, right) {
    const env = this.env;
    for (const d of this.decor) {
      if (d.x < left - 2 || d.x > right + 2) continue;
      const gy = this.terrain.heightAt(d.x);
      if (gy <= VOID_THRESHOLD) continue;
      ctx.save();
      ctx.translate(d.x, gy);
      for (const it of d.items) {
        const x = it.lean * it.h * 0.5 + it.dx;
        const g = ctx.createLinearGradient(0, 0, 0, it.h);
        g.addColorStop(0, 'rgba(5,8,16,0.8)');
        g.addColorStop(1, rgba(env.accent, 0.05 + it.bright * 0.2));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x - it.w, 0);
        ctx.lineTo(x - it.w * 0.2 + it.lean * it.h, it.h);
        ctx.lineTo(x + it.w * 0.35, it.h * 0.85);
        ctx.lineTo(x + it.w, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = rgba(env.accent, 0.16 + it.bright * 0.25);
        ctx.lineWidth = 1 / 56;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawCrystals(ctx, world, left, right, time) {
    const env = this.env;
    for (const c of world.crystals) {
      if (c.x < left - 4 || c.x > right + 4) continue;
      if (!c.alive) {
        // Broken shards on the ground.
        ctx.save();
        ctx.fillStyle = rgba(env.accent, 0.22);
        for (let i = 0; i < 4; i++) {
          const ang = -0.9 + i * 0.55;
          const len = c.w * (0.35 + (i % 2) * 0.2);
          ctx.beginPath();
          ctx.moveTo(c.x - c.w * 0.5, c.baseY);
          ctx.lineTo(c.x - c.w * 0.5 + Math.cos(ang) * len, c.baseY + Math.abs(Math.sin(ang)) * len * 0.7);
          ctx.lineTo(c.x - c.w * 0.5 + Math.cos(ang) * len + 0.1, c.baseY);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        continue;
      }
      const frac = clamp01(c.hp / c.maxHp);
      const sway = Math.sin(time * 1.4 + c.x) * 0.03;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      glowCircle(ctx, c.x, c.baseY + c.h * 0.5, c.h * 0.9, env.accent, 0.2);
      ctx.restore();
      // Main crystal + side shards.
      const shards = [
        { dx: -c.w * 0.45, w: c.w * 0.45, h: c.h * 0.72, lean: -0.12 },
        { dx: c.w * 0.42, w: c.w * 0.38, h: c.h * 0.86, lean: 0.16 },
        { dx: 0, w: c.w * 0.62, h: c.h, lean: sway },
      ];
      for (const s of shards) {
        const x = c.x + s.dx;
        const top = c.baseY + s.h;
        const g = ctx.createLinearGradient(0, c.baseY, 0, top);
        g.addColorStop(0, rgba(env.accent, 0.25 + frac * 0.25));
        g.addColorStop(0.5, rgba(env.accent, 0.55 + frac * 0.25));
        g.addColorStop(1, rgba('#ffffff', 0.75));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x - s.w, c.baseY);
        ctx.lineTo(x - s.w * 0.35 + s.lean * s.h, top);
        ctx.lineTo(x + s.w * 0.15 + s.lean * s.h, top - s.h * 0.06);
        ctx.lineTo(x + s.w, c.baseY);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = rgba(env.accent, 0.85);
        ctx.lineWidth = 0.03;
        ctx.stroke();
        ctx.strokeStyle = rgba('#ffffff', 0.4);
        ctx.lineWidth = 0.015;
        ctx.beginPath();
        ctx.moveTo(x - s.w * 0.1, c.baseY + 0.1);
        ctx.lineTo(x - s.w * 0.1 + s.lean * s.h, top - 0.15);
        ctx.stroke();
      }
      // Crack lines when damaged.
      if (frac < 0.7) {
        ctx.save();
        ctx.strokeStyle = rgba('#ffffff', 0.35 + (1 - frac) * 0.4);
        ctx.lineWidth = 0.025;
        ctx.beginPath();
        ctx.moveTo(c.x - c.w * 0.1, c.baseY + c.h * 0.25);
        ctx.lineTo(c.x + c.w * 0.08, c.baseY + c.h * 0.45);
        ctx.lineTo(c.x - c.w * 0.05, c.baseY + c.h * 0.64);
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      glowCircle(ctx, c.x, c.baseY + c.h * 0.75, 0.4 + c.h * 0.1, env.accent, 0.35 * frac);
      ctx.restore();
    }
  }

  _drawCreatures(ctx, world, left, right, time) {
    for (const c of world.creatures) {
      if (!c.alive) continue;
      if (c.x < left - 3 || c.x > right + 3) continue;
      const color = this.creaturePalette[c.kind] || this.env.accent;
      const bob = Math.sin(time * 2.6 + c.phase) * (c.kind === 'wisp' ? 0.12 : 0.05);
      const y = c.y + bob;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      glowCircle(ctx, c.x, y, c.radius * 2.8, color, 0.28);
      ctx.restore();
      if (c.kind === 'wisp') {
        // Floating jelly orb with trailing tentacles.
        for (let i = 0; i < 5; i++) {
          const ox = (i - 2) * c.radius * 0.28;
          ctx.strokeStyle = rgba(color, 0.55);
          ctx.lineWidth = 0.035;
          ctx.beginPath();
          for (let t = 0; t <= 1.001; t += 0.2) {
            const yy = y - c.radius * 0.3 - t * c.radius * 1.25;
            const xx = c.x + ox + Math.sin(time * 3 + c.phase + i + t * 4) * c.radius * 0.16 * t;
            if (t === 0) ctx.moveTo(xx, yy);
            else ctx.lineTo(xx, yy);
          }
          ctx.stroke();
        }
        const g = ctx.createRadialGradient(c.x - c.radius * 0.25, y + c.radius * 0.25, c.radius * 0.1, c.x, y, c.radius);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.25, color);
        g.addColorStop(0.8, rgba(color, 0.6));
        g.addColorStop(1, rgba(color, 0.15));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(c.x, y, c.radius, 0, TAU);
        ctx.fill();
        // eye
        ctx.fillStyle = '#06101a';
        ctx.beginPath();
        ctx.arc(c.x + c.radius * 0.3, y + c.radius * 0.1, c.radius * 0.16, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(c.x + c.radius * 0.34, y + c.radius * 0.14, c.radius * 0.06, 0, TAU);
        ctx.fill();
      } else if (c.kind === 'crawler') {
        const body = ctx.createLinearGradient(0, y - c.radius, 0, y + c.radius);
        body.addColorStop(0, '#0d1722');
        body.addColorStop(1, rgba(color, 0.6));
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.ellipse(c.x, y, c.radius, c.radius * 0.68, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 0.035;
        ctx.stroke();
        // spikes and legs
        ctx.fillStyle = rgba(color, 0.8);
        for (let i = -2; i <= 2; i++) {
          const sx = c.x + i * c.radius * 0.32;
          ctx.beginPath();
          ctx.moveTo(sx - 0.06, y + c.radius * 0.5);
          ctx.lineTo(sx, y + c.radius * (0.95 + (i % 2) * 0.1));
          ctx.lineTo(sx + 0.07, y + c.radius * 0.5);
          ctx.closePath();
          ctx.fill();
        }
        ctx.strokeStyle = rgba(color, 0.65);
        ctx.lineWidth = 0.05;
        for (let i = 0; i < 3; i++) {
          const lx = c.x + (i - 1) * c.radius * 0.55;
          ctx.beginPath();
          ctx.moveTo(lx, y - c.radius * 0.3);
          ctx.lineTo(lx - 0.15, y - c.radius * 0.9);
          ctx.lineTo(lx + 0.12, y - c.radius * 1.05);
          ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(c.x + c.radius * 0.5, y + c.radius * 0.1, 0.045, 0, TAU);
        ctx.fill();
      } else {
        // Brute: heavy plated crystal-beast.
        const r = c.radius;
        ctx.save();
        ctx.translate(c.x, y);
        const g = ctx.createLinearGradient(0, -r, 0, r);
        g.addColorStop(0, rgba(color, 0.85));
        g.addColorStop(0.5, '#160b12');
        g.addColorStop(1, '#05060c');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-r * 1.1, -r * 0.1);
        ctx.lineTo(-r * 0.5, r * 0.95);
        ctx.lineTo(r * 0.35, r * 0.8);
        ctx.lineTo(r * 1.15, r * 0.1);
        ctx.lineTo(r * 0.55, -r * 0.85);
        ctx.lineTo(-r * 0.55, -r * 0.8);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = rgba(color, 0.8);
        ctx.lineWidth = 0.04;
        ctx.stroke();
        // Horns
        ctx.fillStyle = rgba(color, 0.9);
        ctx.beginPath();
        ctx.moveTo(-r * 0.55, -r * 0.7);
        ctx.lineTo(-r * 1.1, -r * 1.5);
        ctx.lineTo(-r * 0.28, -r * 0.9);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(r * 0.35, -r * 0.75);
        ctx.lineTo(r * 0.95, -r * 1.45);
        ctx.lineTo(r * 0.85, -r * 0.6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffd9a0';
        ctx.shadowColor = color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(r * 0.35, r * 0.15, 0.06, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  _drawFinish(ctx, time, left, right) {
    const x = this.level.finishX;
    if (x < left - 12 || x > right + 12) return;
    const gy = this.terrain.heightAt(x);
    if (gy <= VOID_THRESHOLD) return;
    const env = this.env;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // Vertical rift beam.
    const g = ctx.createLinearGradient(0, gy, 0, gy + 14);
    g.addColorStop(0, rgba(env.accent, 0.5));
    g.addColorStop(0.45, rgba(theme.colors.violet, 0.16));
    g.addColorStop(1, rgba(env.accent, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - 0.55, gy, 1.1, 14);
    glowEllipse(ctx, x, gy + 0.2, 3.5, 0.8, env.accent, 0.55);
    ctx.strokeStyle = rgba('#ffffff', 0.75);
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x, gy + 12);
    ctx.stroke();
    // Arch.
    ctx.strokeStyle = rgba(env.accent, 0.85);
    ctx.lineWidth = 0.11;
    ctx.shadowColor = env.accent;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(x - 2.4, gy);
    ctx.lineTo(x - 2.4, gy + 3.8);
    ctx.bezierCurveTo(x - 2.4, gy + 5.2, x + 2.4, gy + 5.2, x + 2.4, gy + 3.8);
    ctx.lineTo(x + 2.4, gy);
    ctx.stroke();
    ctx.restore();
    // Pylon crystals.
    for (const side of [-1, 1]) {
      const px = x + side * 2.4;
      const grad = ctx.createLinearGradient(0, gy, 0, gy + 3.8);
      grad.addColorStop(0, rgba(env.accent, 0.2));
      grad.addColorStop(1, rgba('#ffffff', 0.75));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(px - 0.28, gy);
      ctx.lineTo(px - 0.12, gy + 3.8);
      ctx.lineTo(px + 0.18, gy + 3.5);
      ctx.lineTo(px + 0.28, gy);
      ctx.closePath();
      ctx.fill();
    }
  }

  _drawVehicle(ctx, world, camera, alpha, time) {
    const v = world.vehicle;
    const prev = v.prev || { x: v.x, y: v.y, angle: v.angle };
    const x = lerp(prev.x, v.x, alpha);
    const y = lerp(prev.y, v.y, alpha);
    const angle = angleLerp(prev.angle, v.angle, alpha);
    // Ground shadow.
    const gy = this.terrain.heightAt(x);
    if (gy > VOID_THRESHOLD) {
      ctx.save();
      const a = clamp01(1 - Math.max(0, y - gy) / 6);
      ctx.globalAlpha = 0.35 * a;
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.ellipse(x, gy + 0.04, v.halfL * 1.15, 0.16, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      glowEllipse(ctx, x, gy + 0.04, v.halfL * 1.4, 0.35, v.spec.visual.colors.glow, 0.2 * a);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    drawVehicleLocal(ctx, v.spec, {
      wheels: v.wheels,
      time,
      shieldTimer: v.shieldTimer,
      glideTimer: v.glideTimer,
      boostTimer: v.boostTimer,
      ramTimer: v.ramTimer,
    });
    ctx.restore();
  }

  drawFinishMarker(ctx, camera) {
    // Screen-space marker/label for the finish gate.
    const px = camera.pxPerM;
    const sx = camera.anchorX + (this.level.finishX - camera.x) * px;
    if (sx > -80 && sx < VW + 80) {
      const x = clamp(sx, 24, VW - 24);
      drawText(ctx, 'RIFT GATE', x, 84, {
        size: 11, weight: '700', color: this.env.accent, align: 'center', letterSpacing: 2, glow: 8,
      });
      // little arrow
      ctx.save();
      ctx.strokeStyle = rgba(this.env.accent, 0.8);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 92);
      ctx.lineTo(x, 108);
      ctx.moveTo(x - 5, 100);
      ctx.lineTo(x, 108);
      ctx.lineTo(x + 5, 100);
      ctx.stroke();
      ctx.restore();
    }
  }
}
