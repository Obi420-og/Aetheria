// Aetheria — deterministic driving bot.
// Used by the economy simulator / balance report and as a debug autopilot.
// It only sees the same state a player sees. It drives at full throttle,
// uses abilities with some restraint (important for balance measurement),
// and wiggles itself unstuck.

export class AutoPilot {
  constructor(level, spec) {
    this.level = level;
    this.spec = spec;
    this.stuckTimer = 0;
    this.reverseTimer = 0;
    this.time = 0;
    this.abilityHeld = false;
  }

  _nearestGap(v) {
    let best = null;
    let bestDist = Infinity;
    for (const g of this.level.gaps) {
      const d = g.x0 - (v.x + v.halfL + 0.35);
      if (d > -1.5 && d < bestDist) {
        bestDist = d;
        best = g;
      }
    }
    return best ? { gap: best, dist: bestDist, width: best.x1 - best.x0 } : null;
  }

  _nearHazard(world, range) {
    const v = world.vehicle;
    for (const c of world.crystals) {
      if (c.alive && c.x - v.x > v.halfL - 1 && c.x - v.x < range) return true;
    }
    for (const c of world.creatures) {
      if (c.alive && c.x - v.x > v.halfL - 1 && c.x - v.x < range) return true;
    }
    return false;
  }

  controls(world, dt) {
    const v = world.vehicle;
    const spec = this.spec;
    const ab = spec.ability.type;
    this.time += dt;
    let throttle = 1;
    const groundSpeed = Math.max(1, v.vx);
    const gap = this._nearestGap(v);
    const chargeReady = v.charge >= spec.charge.cost && v.abilityCooldown <= 0;

    // How much air does this gap actually need? Small gaps on a ramp are
    // cleared by momentum alone; only jump/boost for the big rifts.
    const bigGap = !!gap && gap.width > groundSpeed * 0.35;
    const jumpWindow = !!gap && gap.dist > -1.5 && gap.dist < Math.max(1.0, v.vx * 0.18 + 0.35);

    let want = false;
    if (chargeReady) {
      switch (ab) {
        case 'jump':
          if (v.grounded && bigGap && jumpWindow) want = true;
          break;
        case 'boost':
          if (gap && gap.dist > 0 && gap.dist < 18 && bigGap) want = true;
          break;
        case 'glide':
          if (!v.grounded && v.vy < 0.5) want = true;
          break;
        case 'shield':
          if (this._nearHazard(world, 12) || v.health < v.maxHealth * 0.7) want = true;
          break;
        case 'ram':
          if (this._nearHazard(world, 8)) want = true;
          if (gap && gap.dist > 0 && gap.dist < 9 && bigGap) want = true;
          break;
        default:
          break;
      }
    }

    // Stuck recovery: any vehicle can spend charge to hop or thrust out.
    if (v.grounded && v.speed < 1.4) this.stuckTimer += dt;
    else this.stuckTimer = Math.max(0, this.stuckTimer - dt * 2.2);
    if (this.stuckTimer > 0.9 && chargeReady) {
      if (ab === 'jump' || ab === 'boost' || ab === 'ram') want = true;
    }
    if (this.stuckTimer > 1.7) {
      this.reverseTimer = 0.65;
      this.stuckTimer = 0;
    }
    if (this.reverseTimer > 0) {
      throttle = -1;
      this.reverseTimer -= dt;
      want = false;
    }

    // One ability press per episode (except glide, which may re-arm when the
    // current glide ends while still airborne).
    if (ab === 'glide' && v.glideTimer <= 0 && !v.grounded) this.abilityHeld = false;
    if (!chargeReady) this.abilityHeld = false;
    const ability = want && !this.abilityHeld;
    this.abilityHeld = want;

    return { throttle, ability };
  }
}
