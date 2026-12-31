// Aetheria — the deterministic gameplay world: one vehicle, creatures, breakable
// crystals and a finish line. World.step() is the only thing gameplay advances
// at the fixed timestep, which makes runs reproducible and testable headlessly.

import { clamp } from '../core/math.js';
import { VehicleBody } from './vehicle.js';
import { VOID_THRESHOLD } from './terrain.js';
import { TUNING } from './tuning.js';

export class World {
  constructor({ level, spec, startX = 8 }) {
    this.level = level;
    this.terrain = level.terrain;
    this.finishX = level.finishX;
    this.spec = spec;
    this.vehicle = new VehicleBody(spec, level.terrain, startX);
    this.creatures = level.creatures.map((c) => ({ ...c }));
    this.crystals = level.crystals.map((c) => ({ ...c }));
    this.time = 0;
    this.state = 'running'; // running | finished | dead
    this.events = [];
    this.kills = 0;
    this.creatureKills = 0;
    this.crystalKills = 0;
    this.distance = 0;
    this.finishedAt = null;
  }

  step(dt, controls = {}) {
    if (this.state !== 'running') return;
    this.time += dt;
    const vehicle = this.vehicle;
    vehicle.step(dt, controls, this.terrain);
    this.flushVehicleEvents();
    this.collideCreatures(dt);
    this.collideCrystals(dt);
    this.distance = Math.max(this.distance, Math.max(0, vehicle.x));

    // Abilities/creature damage may have killed the driver this step.
    if (vehicle.x >= this.finishX && !vehicle.dead) {
      this.state = 'finished';
      this.finishedAt = this.time;
      this.events.push({ type: 'finish', x: this.finishX, y: vehicle.y });
    } else if (vehicle.dead) {
      this.state = 'dead';
      this.events.push({ type: 'fail', reason: 'health', x: vehicle.x, y: vehicle.y });
    } else if (vehicle.y < -18 || (vehicle.y < -4 && !this.terrain.isSolidAt(vehicle.x))) {
      vehicle.dead = true;
      vehicle.health = 0;
      this.state = 'dead';
      this.events.push({ type: 'fail', reason: 'fall', x: vehicle.x, y: vehicle.y });
    }
  }

  flushVehicleEvents() {
    const v = this.vehicle;
    if (v.events.length) {
      for (const ev of v.events) this.events.push(ev);
      v.events.length = 0;
    }
  }

  collideCreatures(dt) {
    const v = this.vehicle;
    if (v.dead) return;
    const cos = Math.cos(v.angle);
    const sin = Math.sin(v.angle);
    const hl = v.halfL;
    const hh = v.halfH;
    for (const c of this.creatures) {
      if (!c.alive) continue;
      c.hitCooldown = Math.max(0, c.hitCooldown - dt);
      // Circle vs oriented box (vehicle hull).
      const dx = c.x - v.x;
      const dy = c.y - v.y;
      const lx = dx * cos + dy * sin;
      const ly = -dx * sin + dy * cos;
      const nx = clamp(lx, -hl, hl);
      const ny = clamp(ly, -hh, hh);
      const ddx = lx - nx;
      const ddy = ly - ny;
      if (ddx * ddx + ddy * ddy > c.radius * c.radius) continue;

      const speed = v.speed;
      const ramming = v.ramTimer > 0;
      if (ramming || speed >= c.killSpeed) {
        c.alive = false;
        this.kills++;
        this.creatureKills++;
        this.events.push({
          type: 'kill', kind: c.kind, x: c.x, y: c.y, radius: c.radius,
          power: clamp(speed / Math.max(1, c.killSpeed), 0.5, 3),
        });
        if (!ramming) {
          // Momentum cost for plowing through a creature.
          const slow = 1 - clamp(c.mass / (this.spec.mass + c.mass), 0, 1) * TUNING.creatureSlowFactor;
          v.vx *= slow;
          v.vy *= slow;
          v.angVel *= 0.9;
        }
      } else if (c.hitCooldown <= 0) {
        c.hitCooldown = 0.65;
        this.events.push({ type: 'creatureHit', x: c.x, y: c.y, radius: c.radius });
        v.takeDamage(5 + c.mass * 0.06, 'crash');
        v.vx *= 0.86;
        this.flushVehicleEvents();
        if (v.dead) return;
      }
    }
  }

  collideCrystals(dt) {
    const v = this.vehicle;
    if (v.dead) return;
    const hl = v.halfL;
    const hh = v.halfH;
    for (const c of this.crystals) {
      if (!c.alive) continue;
      c.hitCooldown = Math.max(0, c.hitCooldown - dt);
      if (c.hitCooldown > 0) continue;

      // AABB check; crystals are columns rooted in the ground.
      const carLeft = v.x - hl;
      const carRight = v.x + hl;
      const carBottom = v.y - hh;
      const carTop = v.y + hh;
      if (carRight < c.x - c.w / 2 || carLeft > c.x + c.w / 2) continue;
      if (carTop < c.baseY || carBottom > c.baseY + c.h) continue;

      const speed = Math.max(0, v.vx);
      const ramming = v.ramTimer > 0;
      const dmg = (speed * speed * 0.75 + 6) * (ramming ? 2.5 : 1);
      c.hp -= dmg;
      c.hitCooldown = 0.3;
      if (c.hp <= 0) {
        c.alive = false;
        this.kills++;
        this.crystalKills++;
        this.events.push({ type: 'crystalBreak', x: c.x, y: c.baseY + c.h / 2, speed });
        if (!ramming) v.vx *= 0.9;
      } else {
        const stopX = c.x - c.w / 2 - hl - 0.05;
        if (v.x > stopX) v.x = stopX;
        if (v.vx > 0) v.vx = -v.vx * 0.22;
        this.events.push({ type: 'crystalHit', x: c.x, y: c.baseY + c.h / 2, speed });
        v.takeDamage(3 + Math.min(18, speed * 0.7), 'crash');
        this.flushVehicleEvents();
        if (v.dead) return;
      }
    }
  }
}

/** Distance from x to the start of the next gap, or Infinity. */
export function nextGapAhead(level, x, frontBack = 2) {
  let best = Infinity;
  for (const g of level.gaps) {
    const d = g.x0 - x - frontBack;
    if (d > -1.5 && d < best) best = d;
  }
  return best;
}

export function gapAt(level, x) {
  for (const g of level.gaps) if (x >= g.x0 && x <= g.x1) return g;
  return null;
}

export { VOID_THRESHOLD };
