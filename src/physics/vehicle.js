// Aetheria — deterministic 2D vehicle physics.
//
// Model: one rigid chassis body (x, y, angle, vx, vy, angular velocity) with
// raycast-style wheel springs and ground traction on the terrain heightfield.
// Wheel mounts generate spring-damper forces along the terrain normal; drive
// force is applied at the wheel contact patch, limited by grip × normal load.
// The chassis hull itself collides with the terrain via stiff penalty points,
// which produces flip/crash damage. No randomness, no timestep-dependent state:
// feeding the same controls at the same fixed step always gives the same run.

import { clamp, wrapAngle, TAU } from '../core/math.js';
import { VOID_THRESHOLD } from './terrain.js';
import { TUNING } from './tuning.js';

export const GRAVITY = 9.81;
export const KILL_Y = -18;

const clampFn = clamp;

export class VehicleBody {
  constructor(spec, terrain, x = 8) {
    this.spec = spec;
    this.terrain = terrain;
    this.events = [];

    const chassis = spec.chassis;
    this.halfL = chassis.length / 2;
    this.halfH = chassis.height / 2;
    this.mountY = chassis.mountY;
    this.inertia = (spec.mass * (chassis.length * chassis.length + chassis.height * chassis.height)) / 12 * 1.35;
    this.dragK = spec.power / Math.max(1, spec.topSpeed * spec.topSpeed);
    this.kHull = spec.mass * TUNING.hullStiffnessPerMass;
    this.cHull = 2 * 1.1 * Math.sqrt(this.kHull * spec.mass);

    this.hullPoints = [
      { lx: -this.halfL, ly: -this.halfH, label: 'rear-bottom' },
      { lx: this.halfL, ly: -this.halfH, label: 'front-bottom' },
      { lx: -this.halfL, ly: this.halfH, label: 'rear-top' },
      { lx: this.halfL, ly: this.halfH, label: 'front-top' },
      { lx: -this.halfL * 0.15, ly: this.halfH + 0.34, label: 'driver', driver: true },
    ];

    this.impactCooldowns = new Map();
    this.spawnX = x;
    this.reset(x);
  }

  reset(x = this.spawnX) {
    const maxR = Math.max(...this.spec.axles.map((a) => a.radius));
    const ground = this.terrain.heightAt(x);
    this.x = x;
    this.y = (ground > VOID_THRESHOLD ? ground : 0) + maxR + this.spec.restLength + Math.abs(this.mountY);
    this.vx = 0;
    this.vy = 0;
    this.angle = 0;
    this.angVel = 0;
    this.time = 0;
    this.health = this.spec.durability;
    this.maxHealth = this.spec.durability;
    this.dead = false;
    this.damageTaken = 0;
    this.charge = this.spec.charge.max;
    this.abilityCooldown = 0;
    this.boostTimer = 0;
    this.glideTimer = 0;
    this.shieldTimer = 0;
    this.ramTimer = 0;
    this.grounded = false;
    this.events.length = 0;
    this.impactCooldowns.clear();
    this.prev = { x: this.x, y: this.y, angle: this.angle };
    this.wheels = this.spec.axles.map((ax, i) => ({
      index: i,
      axle: ax,
      x: ax.x,
      radius: ax.radius,
      grounded: false,
      compression: 0,
      spin: 0,
      contactX: 0,
      contactY: 0,
      groundNormal: { x: 0, y: 1 },
      slip: 0,
      wasGrounded: true,
    }));
  }

  _event(type, data = {}) {
    this.events.push({ type, x: this.x, y: this.y, ...data });
  }

  takeDamage(amount, source = 'crash') {
    if (this.dead) return 0;
    let dmg = amount * (1 - this.spec.damageResist);
    if (source === 'crash' || source === 'driver' || source === 'landing') dmg *= 1 - this.spec.impactResist;
    if (this.shieldTimer > 0) dmg = 0;
    else if (this.ramTimer > 0) dmg *= 0.25;
    if (dmg <= 0) return 0;
    this.health -= dmg;
    this.damageTaken += dmg;
    if (this.health <= 0) {
      this.health = 0;
      this.dead = true;
      this._event('death', { source });
    } else if (dmg > 0.8) {
      this._event('damage', { amount: dmg, source });
    }
    return dmg;
  }

  tryAbility() {
    const chargeCfg = this.spec.charge;
    const ab = this.spec.ability;
    if (this.abilityCooldown > 0 || this.charge < chargeCfg.cost) {
      this._event('abilityDenied');
      return false;
    }
    this.charge -= chargeCfg.cost;
    this.abilityCooldown = chargeCfg.cooldown;
    const power = this.spec.abilityPower || 0;
    switch (ab.type) {
      case 'jump':
        this.vy += ab.jumpVelocity * (1 + power);
        this._event('ability', { kind: 'jump' });
        break;
      case 'boost':
        this.boostTimer = ab.duration * (1 + power * 0.35);
        this._event('ability', { kind: 'boost' });
        break;
      case 'glide':
        this.glideTimer = ab.duration * (1 + power * 0.35);
        this._event('ability', { kind: 'glide' });
        break;
      case 'shield':
        this.shieldTimer = ab.duration * (1 + power * 0.6);
        this._event('ability', { kind: 'shield' });
        break;
      case 'ram':
        this.ramTimer = ab.duration * (1 + power * 0.35);
        this._event('ability', { kind: 'ram' });
        break;
      default:
        break;
    }
    return true;
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  get forwardSpeed() {
    return this.vx * Math.cos(this.angle) + this.vy * Math.sin(this.angle);
  }

  step(dt, controls = {}, terrain = this.terrain) {
    if (this.dead) return;
    this.prev.x = this.x;
    this.prev.y = this.y;
    this.prev.angle = this.angle;
    this.time += dt;

    const throttle = clamp(controls.throttle ?? 0, -1, 1);
    const abilityPressed = !!controls.ability;

    // Timers / cooldowns first; a fresh ability activated this step runs for
    // the remainder of the step.
    this.abilityCooldown = Math.max(0, this.abilityCooldown - dt);
    this.boostTimer = Math.max(0, this.boostTimer - dt);
    this.glideTimer = Math.max(0, this.glideTimer - dt);
    this.shieldTimer = Math.max(0, this.shieldTimer - dt);
    this.ramTimer = Math.max(0, this.ramTimer - dt);
    if (abilityPressed) this.tryAbility();
    const chargeCfg = this.spec.charge;
    this.charge = Math.min(chargeCfg.max, this.charge + chargeCfg.regen * dt);

    let fx = 0;
    let fy = 0;
    let torque = 0;
    const applyForce = (forceX, forceY, px, py) => {
      fx += forceX;
      fy += forceY;
      torque += (px - this.x) * forceY - (py - this.y) * forceX;
    };

    const spec = this.spec;
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);

    // ---- Gravity with glide support -------------------------------------
    let gravityFactor = 1;
    if (this.glideTimer > 0 && this.vy < 0) gravityFactor = spec.ability.gravityScale ?? 0.3;
    fy -= spec.mass * GRAVITY * gravityFactor;

    // ---- Wheels: contact + suspension + traction -------------------------
    const axles = spec.axles;
    const restLength = spec.restLength;
    let drivenGrounded = 0;
    let groundedCount = 0;
    for (let i = 0; i < axles.length; i++) {
      const wheel = this.wheels[i];
      const ax = axles[i];
      const lx = ax.x;
      const ly = this.mountY;
      const mountX = this.x + lx * cos - ly * sin;
      const mountYw = this.y + lx * sin + ly * cos;
      const ground = terrain.heightAt(mountX);
      wheel.contactX = mountX;
      const n = terrain.normalAt(mountX);
      wheel.groundNormal = n;
      wheel.contactY = ground;
      if (ground <= VOID_THRESHOLD) {
        wheel.grounded = false;
        wheel.compression = 0;
        wheel.slip = 0;
        wheel.wasGrounded = false;
        continue;
      }
      // The wheel just touches when mountY = ground + radius + restLength.
      const compression = ground + ax.radius + restLength - mountYw;
      if (compression > 0) {
        wheel.grounded = true;
        wheel.compression = clamp(compression, 0, restLength);
        groundedCount++;
        if (ax.drive) drivenGrounded++;
      } else {
        wheel.grounded = false;
        wheel.compression = 0;
        wheel.slip = 0;
      }
      wheel.justLanded = wheel.grounded && !wheel.wasGrounded;
      wheel.wasGrounded = wheel.grounded;
    }

    for (let i = 0; i < axles.length; i++) {
      const wheel = this.wheels[i];
      if (!wheel.grounded) {
        wheel.spin += throttle * 18 * dt;
        continue;
      }
      const ax = axles[i];
      const lx = ax.x;
      const ly = this.mountY;
      const mountX = this.x + lx * cos - ly * sin;
      const mountYw = this.y + lx * sin + ly * cos;
      const n = wheel.groundNormal;
      const compression = wheel.compression;

      // Velocity of the chassis at the wheel mount.
      const vMountX = this.vx - this.angVel * (mountYw - this.y);
      const vMountY = this.vy + this.angVel * (mountX - this.x);
      const vNormal = vMountX * n.x + vMountY * n.y;

      const springForce = spec.suspensionStiffness * compression - spec.suspensionDamping * vNormal;
      const normalForce = Math.max(0, springForce);
      if (normalForce > 0) {
        applyForce(n.x * normalForce, n.y * normalForce, mountX, mountYw);
      }

      const tangent = { x: n.y, y: -n.x };
      const groundY = wheel.contactY;
      // Velocity at the contact patch (for wheel spin + slip).
      const vContactX = this.vx - this.angVel * (groundY - this.y);
      const vContactY = this.vy + this.angVel * (mountX - this.x);
      const vTangent = vContactX * tangent.x + vContactY * tangent.y;

      if (wheel.justLanded) {
        wheel.justLanded = false;
        if (vNormal < -2.2) this._event('land', { intensity: -vNormal });
        if (vNormal < -TUNING.landingImpactThreshold) {
          this.takeDamage((-vNormal - TUNING.landingImpactThreshold) * TUNING.landingDamageScale, 'landing');
        }
      }

      const drivePower = ax.drive ? spec.power / Math.max(1, drivenGrounded) : 0;
      let traction = throttle * drivePower;
      // Rolling resistance (small), scaled by vehicle mass.
      traction -= vTangent * spec.mass * 0.012;
      const maxTraction = spec.grip * normalForce;
      traction = clamp(traction, -maxTraction, maxTraction);

      // Apply traction at chassis center height rather than at the ground
      // contact. Wheels still spin at the true contact velocity, but this
      // removes the huge wheelie torque that would otherwise flip light
      // vehicles instantly at full throttle (arcade anti-squat).
      applyForce(tangent.x * traction, tangent.y * traction, mountX, this.y + TUNING.tractionHeightOffset);
      wheel.slip = Math.abs(traction) >= maxTraction - 1 && Math.abs(throttle) > 0.5 ? 1 : 0;
      wheel.spin += (vTangent / ax.radius) * dt;
      wheel.compression = compression;
    }
    this.grounded = groundedCount > 0;

    // ---- Active ability forces -------------------------------------------
    const abilityPower = spec.abilityPower || 0;
    if (this.boostTimer > 0) {
      const thrust = spec.power * (spec.ability.thrust ?? 0.8) * (1 + abilityPower * 0.5);
      applyForce(cos * thrust, sin * thrust, this.x, this.y);
    }
    if (this.ramTimer > 0) {
      const thrust = spec.power * (spec.ability.thrust ?? 0.45) * (1 + abilityPower * 0.5);
      applyForce(cos * thrust, sin * thrust, this.x, this.y);
    }

    // ---- Chassis hull vs terrain ------------------------------------------
    for (const p of this.hullPoints) {
      const px = this.x + p.lx * cos - p.ly * sin;
      const py = this.y + p.lx * sin + p.ly * cos;
      const ground = terrain.heightAt(px);
      if (ground <= VOID_THRESHOLD) continue;
      const penetration = ground - py;
      if (penetration <= 0) continue;
      const n = terrain.normalAt(px);
      const vPx = this.vx - this.angVel * (py - this.y);
      const vPy = this.vy + this.angVel * (px - this.x);
      const vn = vPx * n.x + vPy * n.y;

      const springForce = this.kHull * penetration - this.cHull * Math.min(0, vn);
      const fn = Math.max(0, springForce);
      applyForce(n.x * fn, n.y * fn, px, py);

      // Kinetic friction along the hull contact.
      const tangent = { x: n.y, y: -n.x };
      const vt = vPx * tangent.x + vPy * tangent.y;
      const friction = clamp(-vt * 0.35, -0.55 * fn, 0.55 * fn);
      applyForce(tangent.x * friction, tangent.y * friction, px, py);

      // Impacts.
      const impact = -vn;
      const last = this.impactCooldowns.get(p.label) ?? -10;
      if (impact > 3 && this.time - last > 0.22) {
        this.impactCooldowns.set(p.label, this.time);
        this._event('impact', { intensity: impact, driver: !!p.driver, label: p.label });
      }
      const threshold = p.driver ? TUNING.driverThreshold : TUNING.hullCrashThreshold;
      const scale = p.driver ? TUNING.driverScale : TUNING.hullCrashScale;
      if (impact > threshold && this.time - last > 0.25) {
        this.impactCooldowns.set(p.label, this.time);
        this.takeDamage((impact - threshold) * scale, p.driver ? 'driver' : 'crash');
      }
      if (p.driver && penetration > 0.01) {
        // The driver's head is grinding on the ground. Flip back or die.
        this.takeDamage(TUNING.driverGrindPerSecond * dt, 'driver');
      }
    }

    // ---- Arcade angular stabilizer ----------------------------------------
    // Real 2D wheel-spring cars pitch wildly on rough ground. A soft
    // self-righting torque keeps the vehicle readable and lets the player
    // fight gaps and creatures instead of fighting the suspension. It is
    // deterministic and identical on every machine.
    {
      let targetAngle = 0;
      if (this.grounded) {
        targetAngle = clamp(Math.atan(terrain.slopeAt(this.x)), -0.75, 0.75);
      }
      const err = wrapAngle(targetAngle - this.angle);
      const kAng = this.grounded ? TUNING.angularStabilizerGround : TUNING.angularStabilizerAir;
      const cAng = this.grounded ? TUNING.angularDampingGround : TUNING.angularDampingAir;
      torque += this.inertia * (kAng * err - cAng * this.angVel);
    }

    // ---- Aero drag + angular damping --------------------------------------
    const speed = Math.hypot(this.vx, this.vy);
    if (speed > 0.0001) {
      const drag = this.dragK * speed;
      fx -= this.vx * drag;
      fy -= this.vy * drag;
    }
    this.angVel *= Math.exp(-(this.grounded ? 0.08 : 0.5) * dt);
    this.angVel = clamp(this.angVel, -TUNING.maxAngularVelocity, TUNING.maxAngularVelocity);

    // ---- Integrate (semi-implicit Euler) -----------------------------------
    this.vx += (fx / spec.mass) * dt;
    this.vy += (fy / spec.mass) * dt;
    this.angVel += (torque / this.inertia) * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.angle += this.angVel * dt;
    if (this.angle > TAU * 8 || this.angle < -TAU * 8) this.angle = wrapAngle(this.angle);
  }
}

export { clampFn };
