// Aetheria — ECS-backed particle / VFX system.
// Particles are pure data entities (position, velocity, life, style) held in the
// custom EntitySystem. Rendering uses the active camera transform.

import { EntitySystem } from '../core/ecs.js';
import { Rng } from '../core/rng.js';
import { clamp01, TAU } from '../core/math.js';
import { rgba } from '../ui/draw.js';

const KINDS = ['dust', 'spark', 'shard', 'smoke', 'ember', 'ring'];

export class Particles {
  constructor(seed = 1, max = 520) {
    this.ecs = new EntitySystem();
    this.rng = new Rng(`aetheria:particles:${seed}`);
    this.max = max;
  }

  clear() {
    this.ecs.clear();
  }

  spawn(opts) {
    if (this.ecs.count >= this.max) return null;
    const life = opts.life ?? 0.6;
    const p = {
      x: opts.x,
      y: opts.y,
      vx: opts.vx ?? 0,
      vy: opts.vy ?? 0,
      life,
      maxLife: life,
      size: opts.size ?? 0.1,
      color: opts.color ?? '#8dfbff',
      kind: opts.kind ?? 'spark',
      gravity: opts.gravity ?? 0,
      drag: opts.drag ?? 0.5,
      rotation: opts.rotation ?? 0,
      spin: opts.spin ?? 0,
      additive: opts.additive ?? (opts.kind === 'spark' || opts.kind === 'ring'),
      grow: opts.grow ?? 0,
      alpha: opts.alpha ?? 1,
    };
    return this.ecs.create({ particle: p });
  }

  burst(x, y, opts = {}) {
    const {
      count = 10,
      kind = 'spark',
      color = '#8dfbff',
      speed = [2, 7],
      size = [0.05, 0.14],
      life = [0.25, 0.7],
      gravity = 6,
      angle = [-Math.PI, 0],
      spread = Math.PI,
      drag = 0.7,
      vx = 0,
      vy = 0,
      additive = undefined,
      grow = 0,
    } = opts;
    for (let i = 0; i < count; i++) {
      const a = angle[0] + this.rng.next() * (angle[1] - angle[0]) + (spread ? (this.rng.next() - 0.5) * 0.0 : 0);
      const s = speed[0] + this.rng.next() * (speed[1] - speed[0]);
      const l = life[0] + this.rng.next() * (life[1] - life[0]);
      this.spawn({
        x: x + (this.rng.next() - 0.5) * 0.25,
        y: y + (this.rng.next() - 0.5) * 0.2,
        vx: vx + Math.cos(a) * s,
        vy: vy + Math.sin(a) * s,
        life: l,
        size: size[0] + this.rng.next() * (size[1] - size[0]),
        color,
        kind,
        gravity,
        drag,
        additive,
        grow,
        rotation: this.rng.next() * TAU,
        spin: (this.rng.next() - 0.5) * 12,
      });
    }
  }

  update(dt) {
    for (const [id, p] of this.ecs.query('particle')) {
      p.life -= dt;
      if (p.life <= 0) {
        this.ecs.destroy(id);
        continue;
      }
      p.vy -= p.gravity * dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.spin * dt;
      p.size += p.grow * dt;
      if (p.kind === 'dust' || p.kind === 'smoke') p.size += 0.12 * dt;
    }
  }

  draw(ctx) {
    for (const [, p] of this.ecs.query('particle')) {
      const t = clamp01(p.life / p.maxLife);
      const alpha = (p.kind === 'dust' || p.kind === 'smoke' ? t * 0.42 : t) * p.alpha;
      if (alpha <= 0.01) continue;
      ctx.save();
      if (p.additive) ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;
      if (p.kind === 'dust' || p.kind === 'smoke') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, TAU);
        ctx.fill();
      } else if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 0.06;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size + (1 - t) * 0.9, 0, TAU);
        ctx.stroke();
      } else if (p.kind === 'shard') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(-p.size, -p.size);
        ctx.lineTo(p.size, -p.size * 0.3);
        ctx.lineTo(p.size * 0.3, p.size);
        ctx.lineTo(-p.size * 0.6, p.size * 0.5);
        ctx.closePath();
        ctx.fill();
      } else {
        // spark / ember
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, TAU);
        ctx.fill();
        if (p.kind === 'ember') {
          ctx.globalAlpha = alpha * 0.35;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 2.4, 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }
}
