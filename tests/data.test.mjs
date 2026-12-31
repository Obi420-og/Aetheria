import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const vehiclesData = read('../data/vehicles.json');
const levelsData = read('../data/levels.json');
const economy = read('../data/economy.json');
const vehicles = vehiclesData.vehicles;
const levels = levelsData.levels.slice().sort((a, b) => a.order - b.order);

test('vehicle catalog has 30 distinct data-driven vehicles across six tiers', () => {
  assert.equal(vehicles.length, 30);
  assert.equal(new Set(vehicles.map((v) => v.id)).size, 30);
  assert.equal(new Set(vehicles.map((v) => v.name)).size, 30);
  const counts = {};
  for (const v of vehicles) counts[v.tier] = (counts[v.tier] || 0) + 1;
  assert.deepEqual(counts, { 1: 3, 2: 4, 3: 5, 4: 5, 5: 6, 6: 7 });
  const classes = new Set(vehicles.map((v) => v.class));
  for (const cls of ['rover', 'crawler', 'skimmer', 'hauler', 'tank', 'racer', 'sled']) assert.ok(classes.has(cls), cls);

  const silhouettes = new Set(vehicles.map((v) => JSON.stringify(v.visual)));
  assert.equal(silhouettes.size, 30, 'every silhouette/config must be unique');
  for (const v of vehicles) {
    assert.equal(v.unlockLevel, v.tier - 1);
    assert.equal(v.visual.style, v.class);
    assert.ok(v.cost >= 0);
    assert.ok(v.tagline.length > 8 && v.description.length > v.tagline.length);
    assert.match(v.visual.colors.primary, /^#[0-9a-f]{6}$/i);
    assert.match(v.visual.colors.glow, /^#[0-9a-f]{6}$/i);
    assert.ok(['jump', 'boost', 'glide', 'shield', 'ram'].includes(v.ability));
    assert.ok(v.stats.axles.length >= 2 && v.stats.axles.length <= 3);
    assert.ok(v.stats.axles.every((a) => a.radius > 0.2 && a.radius < 0.9 && a.drive === true));
    assert.ok(v.stats.mass > 100 && v.stats.power > 1000 && v.stats.topSpeed > 20 && v.stats.durability > 50);
    assert.ok(v.stats.chassis.length > 1.5 && v.stats.chassis.height > 0.3);
    assert.ok(v.stats.charge.cost > 0 && v.stats.charge.regen > 0 && v.stats.charge.cooldown > 0);
    assert.ok(v.stats.ability.type === v.ability);
    assert.ok(v.stats.suspensionStiffness > 0 && v.stats.suspensionDamping > 0 && v.stats.restLength > 0.1);
    for (const key of ['engine', 'grip', 'suspension', 'armor', 'core']) {
      assert.ok(v.upgradeCaps[key] >= 3 && v.upgradeCaps[key] <= 10, `${v.id} cap ${key}`);
      assert.ok(v.upgradeAffinity[key] > 0.5 && v.upgradeAffinity[key] <= 1.5, `${v.id} affinity ${key}`);
    }
    assert.ok(v.upgradeCostFactor >= 0.5 && v.upgradeCostFactor <= 2.5);
  }
  const abilities = new Set(vehicles.map((v) => v.ability));
  assert.deepEqual([...abilities].sort(), ['boost', 'glide', 'jump', 'ram', 'shield']);
});

test('vehicle costs form a clean tier ladder', () => {
  const byTier = {};
  for (const v of vehicles) (byTier[v.tier] ||= []).push(v.cost);
  for (let t = 2; t <= 6; t++) {
    assert.ok(Math.min(...byTier[t]) > Math.max(...byTier[t - 1]), `tier ${t} must cost more than tier ${t - 1}`);
  }
  assert.equal(vehicles.find((v) => v.id === economy.firstVehicle).cost, 0);
});

test('economy config matches the vehicle and level data sets', () => {
  assert.equal(economy.version, 1);
  assert.equal(economy.firstVehicle, 'dustfang');
  assert.ok(vehicles.some((v) => v.id === economy.firstVehicle));
  assert.deepEqual(Object.keys(economy.upgrades).sort(), ['armor', 'core', 'engine', 'grip', 'suspension']);
  for (const [key, def] of Object.entries(economy.upgrades)) {
    assert.ok(def.name && def.icon && def.blurb, key);
    assert.ok(def.baseCost > 0 && def.costGrowth > 1);
    assert.ok(Array.isArray(def.effects) && def.effects.length > 0);
    for (const effect of def.effects) {
      assert.ok(['mult', 'add'].includes(effect.mode));
      assert.ok(effect.perLevel > 0);
      assert.ok(typeof effect.stat === 'string' && effect.stat.length > 0);
    }
  }
  assert.equal(Object.keys(economy.levels).length, 6);
  for (const level of levels) {
    const payout = economy.levels[level.id];
    assert.ok(payout, level.id);
    assert.ok(payout.distanceRate > 0 && payout.killValue > 0 && payout.completionBonus > 0 && payout.firstClearBonus >= 0);
  }
  assert.ok(economy.balanceTargets.completedAll === true);
  assert.ok(economy.balanceTargets.totalRuns.min < economy.balanceTargets.totalRuns.max);
  assert.ok(economy.balanceTargets.maxRunsPerLevel > 0);
});

test('level data is complete and internally consistent', () => {
  assert.equal(levels.length, 6);
  assert.deepEqual(levels.map((l) => l.order), [1, 2, 3, 4, 5, 6]);
  assert.equal(new Set(levels.map((l) => l.id)).size, 6);
  for (const level of levels) {
    const sum = level.segments.reduce((a, s) => a + s.len, 0);
    assert.equal(sum, level.length, `${level.id} segment sum`);
    assert.equal(level.finishX, level.length - 30);
    for (const seg of level.segments) {
      assert.ok(seg.len > 0);
      assert.ok(['flat', 'hills', 'rough', 'ramp', 'gap'].includes(seg.type));
      if (seg.type === 'gap') assert.ok(seg.len >= 2);
    }
    // Every gap must be bracketed by ramps (takeoff + landing).
    for (let i = 0; i < level.segments.length; i++) {
      if (level.segments[i].type === 'gap') {
        assert.equal(level.segments[i - 1]?.type, 'ramp', `${level.id} gap takeoff`);
        assert.equal(level.segments[i + 1]?.type, 'ramp', `${level.id} gap landing`);
        assert.ok(level.segments[i - 1].rise > 0);
        assert.ok(level.segments[i + 1].rise < 0);
      }
    }
    assert.equal(level.segments.at(-1).type, 'flat');
    assert.ok(level.spawn.creatureCount >= 8 && level.spawn.crystalCount >= 3);
    assert.ok(level.spawn.mix.wisp > 0);
    assert.ok(level.environment.accent && level.environment.skyTop && level.environment.ground);
    assert.ok(level.hint.length > 10);
  }
  assert.equal(levels.filter((l) => l.segments.some((s) => s.type === 'gap')).length, 6);
});
