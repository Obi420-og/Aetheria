// Aetheria — data validator. Checks the cross-file invariants that make the
// data-driven engines safe: vehicle IDs, tiers, costs, upgrade tracks, routes
// and payouts. Run with `npm run validate`.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
const errors = [];
const check = (cond, message) => {
  if (!cond) errors.push(message);
};

const vehiclesData = read('data/vehicles.json');
const levelsData = read('data/levels.json');
const economy = read('data/economy.json');
const vehicles = vehiclesData.vehicles;
const levels = levelsData.levels.slice().sort((a, b) => a.order - b.order);

// Vehicles.
check(vehicles.length === 30, `expected 30 vehicles, got ${vehicles.length}`);
check(new Set(vehicles.map((v) => v.id)).size === vehicles.length, 'duplicate vehicle id');
check(new Set(vehicles.map((v) => v.name)).size === vehicles.length, 'duplicate vehicle name');
check(new Set(vehicles.map((v) => JSON.stringify(v.visual))).size === vehicles.length, 'duplicate visual config');
const tiers = {};
for (const v of vehicles) {
  tiers[v.tier] = (tiers[v.tier] || 0) + 1;
  check(Number.isInteger(v.tier) && v.tier >= 1 && v.tier <= 6, `${v.id}: tier`);
  check(v.unlockLevel === v.tier - 1, `${v.id}: unlockLevel should be tier - 1`);
  check(Number.isFinite(v.cost) && v.cost >= 0, `${v.id}: cost`);
  check(v.visual.style === v.class, `${v.id}: visual.style/class mismatch`);
  check(['jump', 'boost', 'glide', 'shield', 'ram'].includes(v.ability), `${v.id}: ability`);
  check(v.stats.axles.length >= 2 && v.stats.axles.length <= 3, `${v.id}: axle count`);
  for (const key of ['engine', 'grip', 'suspension', 'armor', 'core']) {
    check(v.upgradeCaps[key] >= 3 && v.upgradeCaps[key] <= 10, `${v.id}: cap ${key}`);
    check(v.upgradeAffinity[key] > 0.5 && v.upgradeAffinity[key] <= 1.5, `${v.id}: affinity ${key}`);
  }
  check(v.stats.charge.cost > 0 && v.stats.charge.regen > 0 && v.stats.charge.cooldown > 0, `${v.id}: charge config`);
  check(v.stats.ability.type === v.ability, `${v.id}: ability config mismatch`);
}
check(Object.keys(tiers).length === 6, 'expected six tiers');
for (let t = 2; t <= 6; t++) {
  const prevMax = Math.max(...vehicles.filter((v) => v.tier === t - 1).map((v) => v.cost));
  const min = Math.min(...vehicles.filter((v) => v.tier === t).map((v) => v.cost));
  check(min > prevMax, `tier ${t} must cost more than tier ${t - 1}`);
}

// Economy.
check(economy.firstVehicle === 'dustfang', 'firstVehicle must be dustfang');
check(vehicles.some((v) => v.id === economy.firstVehicle), 'firstVehicle must exist');
const upgradeKeys = ['engine', 'grip', 'suspension', 'armor', 'core'];
check(JSON.stringify(Object.keys(economy.upgrades).sort()) === JSON.stringify([...upgradeKeys].sort()), 'upgrade tracks');
const allowedStats = new Set([
  'power', 'topSpeed', 'grip', 'suspensionStiffness', 'suspensionDamping', 'impactResist',
  'durability', 'damageResist', 'charge.max', 'charge.regen', 'abilityPower',
]);
for (const [key, def] of Object.entries(economy.upgrades)) {
  check(def.baseCost > 0 && def.costGrowth > 1, `${key}: cost curve`);
  check(Array.isArray(def.effects) && def.effects.length > 0, `${key}: effects`);
  for (const effect of def.effects) {
    check(allowedStats.has(effect.stat), `${key}: unknown effect stat ${effect.stat}`);
    check(effect.perLevel > 0 && ['mult', 'add'].includes(effect.mode), `${key}: effect ${effect.stat}`);
  }
}
check(economy.startShards >= 0, 'startShards');
check(economy.levels && Object.keys(economy.levels).length === levels.length, 'payout table length');
for (const level of levels) {
  const payout = economy.levels[level.id];
  check(!!payout, `missing payout for ${level.id}`);
  if (payout) {
    check(payout.distanceRate > 0 && payout.killValue > 0 && payout.completionBonus > 0 && payout.firstClearBonus >= 0, `${level.id}: payout amounts`);
  }
}
check(economy.balanceTargets && economy.balanceTargets.completedAll === true, 'balance targets');

// Levels.
check(levels.length === 6, `expected 6 levels, got ${levels.length}`);
check(new Set(levels.map((l) => l.id)).size === levels.length, 'duplicate level id');
check(levels.every((l, i) => l.order === i + 1), 'level order must be 1..6');
for (const level of levels) {
  const sum = level.segments.reduce((a, s) => a + s.len, 0);
  check(sum === level.length, `${level.id}: segment sum ${sum} != ${level.length}`);
  check(level.finishX === level.length - 30, `${level.id}: finishX`);
  check(level.segments.at(-1).type === 'flat', `${level.id}: route must end flat`);
  level.segments.forEach((seg, i) => {
    check(seg.len > 0, `${level.id}: segment ${i} length`);
    check(['flat', 'hills', 'rough', 'ramp', 'gap'].includes(seg.type), `${level.id}: segment ${i} type`);
    if (seg.type === 'gap') {
      check(level.segments[i - 1]?.type === 'ramp' && level.segments[i - 1].rise > 0, `${level.id}: gap ${i} takeoff ramp`);
      check(level.segments[i + 1]?.type === 'ramp' && level.segments[i + 1].rise < 0, `${level.id}: gap ${i} landing ramp`);
    }
  });
  check(level.spawn.creatureCount >= 8 && level.spawn.crystalCount >= 3, `${level.id}: spawn counts`);
  check(level.spawn.mix && Math.abs(Object.values(level.spawn.mix).reduce((a, b) => a + b, 0) - 1) < 1e-9, `${level.id}: spawn mix sum`);
  check(level.environment && level.environment.accent && level.environment.skyTop && level.environment.ground, `${level.id}: environment`);
}
// Vehicle unlock levels must reference an existing route sequence.
for (const v of vehicles) check(v.unlockLevel >= 0 && v.unlockLevel <= levels.length - 1, `${v.id}: unlockLevel range`);

if (errors.length) {
  console.error(`Data validation failed with ${errors.length} error(s):`);
  for (const e of errors) console.error(' -', e);
  process.exit(1);
}
console.log(`Data OK: ${vehicles.length} vehicles · ${levels.length} routes · ${upgradeKeys.length} upgrade tracks · ${Object.keys(economy.levels).length} payout rows`);
console.log(`Tier distribution: ${Object.entries(tiers).map(([t, n]) => `T${t}=${n}`).join(' ')}`);
console.log(`Route lengths: ${levels.map((l) => `${l.id}=${l.length}m`).join(', ')}`);
