// Aetheria — vehicle engine: turns a vehicle definition + purchased upgrade
// levels into a concrete physics spec, and computes upgrade costs.
// Pure functions; no DOM.

import { clamp, roundTo } from '../core/math.js';

export const UPGRADE_KEYS = ['engine', 'grip', 'suspension', 'armor', 'core'];

/** Deep clone of plain JSON-ish data. */
export function cloneData(obj) {
  if (typeof structuredClone === 'function') return structuredClone(obj);
  return JSON.parse(JSON.stringify(obj));
}

export function emptyUpgrades(vehicle) {
  const out = {};
  for (const key of UPGRADE_KEYS) out[key] = 0;
  return out;
}

export function normalizeUpgradeLevels(vehicle, levels = {}) {
  const out = {};
  for (const key of UPGRADE_KEYS) {
    const cap = vehicle.upgradeCaps?.[key] ?? 0;
    out[key] = clamp(Math.floor(levels?.[key] ?? 0), 0, cap);
  }
  return out;
}

/** Cost of the NEXT level (currentLevel is the already-purchased level). */
export function upgradeCost(vehicle, upgradeDef, currentLevel) {
  const cost = upgradeDef.baseCost * Math.pow(upgradeDef.costGrowth, currentLevel) * vehicle.upgradeCostFactor;
  return Math.max(1, Math.round(cost));
}

export function vehicleUnlocked(vehicle, save) {
  const completed = save.completedLevels?.length ?? 0;
  return completed >= (vehicle.unlockLevel ?? 0);
}

export function canAffordVehicle(vehicle, save) {
  return vehicleUnlocked(vehicle, save) && save.shards >= vehicle.cost;
}

function applyEffect(target, path, mode, amount) {
  const parts = path.split('.');
  let node = target;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!node[parts[i]] || typeof node[parts[i]] !== 'object') node[parts[i]] = {};
    node = node[parts[i]];
  }
  const key = parts[parts.length - 1];
  const base = typeof node[key] === 'number' ? node[key] : 0;
  node[key] = mode === 'mult' ? base * (1 + amount) : base + amount;
}

/**
 * Build the effective physics spec for a vehicle at given upgrade levels.
 * Affinity scales each upgrade's per-level effect; caps limit levels.
 */
export function buildVehicleSpec(vehicle, upgradeDefs, levels = {}) {
  const data = cloneData(vehicle);
  const normalized = normalizeUpgradeLevels(vehicle, levels);
  const stats = data.stats;
  stats.impactResist = 0;
  stats.damageResist = 0;
  stats.abilityPower = 0;

  for (const key of UPGRADE_KEYS) {
    const def = upgradeDefs[key];
    const lv = normalized[key];
    if (!def || !lv) continue;
    const affinity = data.upgradeAffinity?.[key] ?? 1;
    for (const effect of def.effects) {
      const amount = effect.perLevel * affinity * lv;
      applyEffect(stats, effect.stat, effect.mode, amount);
    }
  }
  stats.impactResist = clamp(stats.impactResist, 0, 0.35);
  stats.damageResist = clamp(stats.damageResist, 0, 0.55);
  stats.abilityPower = clamp(stats.abilityPower, 0, 0.6);
  stats.mass = Math.max(50, stats.mass);
  stats.power = Math.max(100, stats.power);
  stats.topSpeed = Math.max(5, stats.topSpeed);
  stats.grip = Math.max(0.1, stats.grip);
  stats.durability = Math.max(10, stats.durability);
  stats.charge.max = Math.max(1, stats.charge.max);
  stats.charge.regen = Math.max(0, stats.charge.regen);

  // Flat convenience fields for physics + HUD.
  const spec = {
    id: data.id,
    name: data.name,
    tier: data.tier,
    class: data.class,
    ability: data.stats.ability,
    abilityType: data.ability,
    visual: data.visual,
    mass: stats.mass,
    power: stats.power,
    topSpeed: stats.topSpeed,
    grip: stats.grip,
    durability: stats.durability,
    suspensionStiffness: stats.suspensionStiffness,
    suspensionDamping: stats.suspensionDamping,
    restLength: stats.restLength,
    chassis: stats.chassis,
    axles: stats.axles,
    charge: stats.charge,
    impactResist: stats.impactResist,
    damageResist: stats.damageResist,
    abilityPower: stats.abilityPower,
    upgradeLevels: normalized,
    baseVehicle: data,
  };
  return spec;
}

export function statPreview(vehicle, upgradeDefs, levels) {
  const spec = buildVehicleSpec(vehicle, upgradeDefs, levels);
  return {
    power: Math.round(spec.power),
    topSpeed: roundTo(spec.topSpeed * 3.6, 0),
    grip: roundTo(spec.grip, 2),
    durability: Math.round(spec.durability),
    chargeRegen: roundTo(spec.charge.regen, 1),
    abilityPower: roundTo(spec.abilityPower * 100, 0),
  };
}
