import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDefaultSave, normalizeSave } from '../src/core/save.js';
import { Economy } from '../src/economy/economy.js';
import { simulateProgression } from '../src/economy/simulator.js';
import { simulateRun } from '../src/game/simulate.js';
import { generateLevel } from '../src/game/levelgen.js';
import { buildVehicleSpec, upgradeCost, upgradeCost as costFn } from '../src/vehicle/spec.js';

const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const vehicles = read('../data/vehicles.json').vehicles;
const levels = read('../data/levels.json').levels.slice().sort((a, b) => a.order - b.order);
const config = read('../data/economy.json');
const ctx = { vehicles, levels, firstVehicle: config.firstVehicle, startShards: config.startShards };
const vehicleById = new Map(vehicles.map((v) => [v.id, v]));

function makeEconomy(shards = 0, mutate = null) {
  const save = createDefaultSave({ firstVehicle: config.firstVehicle, levels, startShards: shards });
  if (mutate) mutate(save);
  return new Economy({ save, config, vehicles, levels });
}

test('upgrade costs follow the data-driven growth formula and caps', () => {
  const eco = makeEconomy(500);
  const dust = vehicleById.get('dustfang');
  const def = config.upgrades.engine;
  const expected0 = upgradeCost(dust, def, 0);
  assert.equal(eco.getUpgradeCost('dustfang', 'engine'), expected0);
  assert.equal(expected0, Math.round(def.baseCost * Math.pow(def.costGrowth, 0) * dust.upgradeCostFactor));
  const before = eco.shards;
  const bought = eco.buyUpgrade('dustfang', 'engine');
  assert.equal(bought.ok, true);
  assert.equal(bought.level, 1);
  assert.equal(eco.shards, before - bought.cost);
  assert.equal(eco.getUpgradeLevel('dustfang', 'engine'), 1);
  const expected1 = upgradeCost(dust, def, 1);
  assert.equal(eco.getUpgradeCost('dustfang', 'engine'), expected1);
  assert.ok(expected1 > expected0);

  const poor = makeEconomy(0);
  assert.equal(poor.canUpgrade('dustfang', 'engine'), false);
  assert.equal(poor.buyUpgrade('dustfang', 'engine').reason, 'poor');
  // Unowned vehicle cannot be upgraded.
  assert.equal(poor.buyUpgrade('glass_titan', 'engine').reason, 'not-owned');
  // Max level.
  const maxed = makeEconomy(999999);
  const cap = dust.upgradeCaps.armor;
  for (let i = 0; i < cap; i++) assert.equal(maxed.buyUpgrade('dustfang', 'armor').ok, true);
  assert.equal(maxed.getUpgradeLevel('dustfang', 'armor'), cap);
  assert.equal(Number.isFinite(maxed.getUpgradeCost('dustfang', 'armor')), false);
  assert.equal(maxed.buyUpgrade('dustfang', 'armor').reason, 'maxed');
});

test('vehicle purchases respect tier unlock gating and budget', () => {
  const eco = makeEconomy(2000);
  const t2 = vehicles.filter((v) => v.tier === 2).sort((a, b) => a.cost - b.cost)[0];
  assert.equal(eco.isVehicleUnlocked(t2.id), false);
  assert.equal(eco.canBuyVehicle(t2.id), false);
  assert.equal(eco.buyVehicle(t2.id).reason, 'locked');
  eco.completeLevel('cinder_flats');
  assert.equal(eco.isVehicleUnlocked(t2.id), true);
  const before = eco.shards;
  const res = eco.buyVehicle(t2.id);
  assert.equal(res.ok, true);
  assert.equal(eco.shards, before - t2.cost);
  assert.equal(eco.isOwned(t2.id), true);
  assert.equal(eco.equipVehicle(t2.id).ok, true);
  assert.equal(eco.save.equippedVehicle, t2.id);
  // Cannot buy the same vehicle twice.
  assert.equal(eco.buyVehicle(t2.id).reason, 'owned');
  // Cannot equip something unowned.
  assert.equal(eco.equipVehicle('glass_titan').reason, 'not-owned');
  // Too poor.
  const empty = makeEconomy(0);
  empty.completeLevel('cinder_flats');
  assert.equal(empty.buyVehicle(t2.id).reason, 'poor');
});

test('rewards cover distance, kills, completion and first-clear bonus once', () => {
  const eco = makeEconomy(0);
  const cfg = config.levels.cinder_flats;
  const partial = eco.calculateRunRewards('cinder_flats', { distance: 500.9, kills: 3, completed: false });
  assert.equal(partial.distance, Math.floor(500.9 * cfg.distanceRate));
  assert.equal(partial.kills, 3 * cfg.killValue);
  assert.equal(partial.completion, 0);
  assert.equal(partial.firstClear, 0);
  assert.equal(partial.total, partial.distance + partial.kills);

  const first = eco.applyRunRewards('cinder_flats', { distance: 700, kills: 5, completed: true });
  assert.equal(first.breakdown.completion, cfg.completionBonus);
  assert.equal(first.breakdown.firstClear, cfg.firstClearBonus);
  assert.equal(first.breakdown.firstClearFlag, true);
  assert.equal(first.completed, true);
  assert.equal(eco.shards, first.breakdown.total);
  assert.equal(eco.save.stats.runs, 1);
  assert.equal(eco.isLevelUnlocked('glassfall_ridge'), true);
  assert.equal(eco.save.stats.bestDistance.cinder_flats, 700);

  const second = eco.applyRunRewards('cinder_flats', { distance: 700, kills: 5, completed: true });
  assert.equal(second.breakdown.completion, cfg.completionBonus);
  assert.equal(second.breakdown.firstClear, 0);
  assert.equal(second.breakdown.firstClearFlag, false);
  assert.equal(eco.save.completedLevels.filter((id) => id === 'cinder_flats').length, 1);
  assert.equal(eco.save.stats.runs, 2);
});

test('auto-spend buys an affordable higher-tier vehicle, otherwise upgrades in priority order', () => {
  // Upgrade path first: armor is the top priority and costs 29 for the starter.
  const eco = makeEconomy(30);
  const first = eco.autoSpend();
  assert.equal(first.length, 1);
  assert.equal(first[0].type, 'upgrade');
  assert.equal(first[0].key, 'armor');
  assert.equal(eco.getUpgradeLevel('dustfang', 'armor'), 1);

  // With a route cleared and enough shards, the cheapest higher-tier vehicle is bought.
  const eco2 = makeEconomy(1000, (s) => {
    s.completedLevels = ['cinder_flats'];
    s.unlockedLevels = ['cinder_flats', 'glassfall_ridge'];
  });
  const cheapest = vehicles.filter((v) => v.tier === 2).sort((a, b) => a.cost - b.cost)[0];
  const purchase = eco2.autoSpend();
  assert.equal(purchase.length, 1);
  assert.equal(purchase[0].type, 'vehicle');
  assert.equal(purchase[0].id, cheapest.id);
  assert.equal(eco2.isOwned(cheapest.id), true);
  assert.equal(eco2.save.equippedVehicle, cheapest.id);

  // Too poor for anything: no purchase and no negative balance.
  const eco3 = makeEconomy(0);
  assert.deepEqual(eco3.autoSpend(), []);
  // At the cap the next priority is picked once affordable.
  const eco4 = makeEconomy(0, (s) => {
    const cap = vehicleById.get('dustfang').upgradeCaps.armor;
    s.upgrades = { dustfang: { engine: 0, grip: 0, suspension: 0, armor: cap, core: 0 } };
  });
  eco4.addShards(eco4.getUpgradeCost('dustfang', 'suspension'));
  const next = eco4.autoSpend();
  assert.equal(next[0].key, 'suspension');
});

test('level 1 requires at least one upgrade for the starter before it can be cleared', () => {
  const def = levels[0];
  const gen = generateLevel(def);
  const dust = vehicleById.get('dustfang');
  const baseRun = simulateRun(def, buildVehicleSpec(dust, config.upgrades, {}), { level: gen, maxSeconds: 120 });
  assert.notEqual(baseRun.state, 'finished', 'starter should not clear route 1 unupgraded');
  const armorRun = simulateRun(def, buildVehicleSpec(dust, config.upgrades, { armor: 1 }), { level: gen, maxSeconds: 120 });
  assert.equal(armorRun.state, 'finished', 'one armor level should let the starter clear route 1');
});

test('the calibrated auto-player completes every route within the configured pacing targets', () => {
  const targets = config.balanceTargets;
  const r = simulateProgression({
    vehicles, levels, economyConfig: config,
    maxRunsPerLevel: targets.maxRunsPerLevel,
    maxTotalRuns: 200,
  });
  assert.equal(r.completedAll, true, `stuck at ${r.stuckAt}`);
  assert.equal(r.levels.length, 6);
  assert.ok(r.totalRuns >= targets.totalRuns.min && r.totalRuns <= targets.totalRuns.max, `total runs ${r.totalRuns}`);
  for (const l of r.levels) {
    assert.equal(l.completed, true, l.id);
    assert.ok(l.runs <= targets.maxRunsPerLevel, `${l.id} took ${l.runs} runs`);
  }
  assert.ok(r.levels[0].runs >= targets.minRunsPerLevel1, 'route 1 should require at least one retry');
  const vehicleBuys = r.purchases.filter((p) => p.type === 'vehicle').length;
  const upgradeBuys = r.purchases.filter((p) => p.type === 'upgrade').length;
  assert.ok(vehicleBuys >= targets.minVehiclePurchases, `vehicle purchases ${vehicleBuys}`);
  assert.ok(upgradeBuys >= targets.minUpgradePurchases, `upgrade purchases ${upgradeBuys}`);
  assert.equal(r.finalSave.completedLevels.length, 6);
  // Deterministic: replay the same simulation and compare the report.
  const r2 = simulateProgression({
    vehicles, levels, economyConfig: config,
    maxRunsPerLevel: targets.maxRunsPerLevel,
    maxTotalRuns: 200,
  });
  assert.equal(r2.totalRuns, r.totalRuns);
  assert.deepEqual(r2.levels.map((l) => l.runs), r.levels.map((l) => l.runs));
  assert.deepEqual(r2.finalSave.completedLevels, r.finalSave.completedLevels);
});

test('normalized corrupted saves cannot break economy rule checks', () => {
  const raw = { shards: 'oops', ownedVehicles: ['dustfang'], completedLevels: ['cinder_flats', 'bogus'], upgrades: { dustfang: { engine: 100 } } };
  const norm = normalizeSave(raw, ctx);
  const eco = new Economy({ save: norm, config, vehicles, levels });
  assert.equal(eco.shards, 0);
  assert.equal(eco.getUpgradeLevel('dustfang', 'engine'), vehicleById.get('dustfang').upgradeCaps.engine);
  assert.equal(eco.isLevelUnlocked('cinder_flats'), true);
  assert.equal(eco.isLevelUnlocked('glassfall_ridge'), true);
  assert.equal(eco.isLevelUnlocked('sporeweald'), false);
});

// Guard against importing the same function under two names by accident.
test('upgradeCost export is a function', () => {
  assert.equal(typeof costFn, 'function');
});
