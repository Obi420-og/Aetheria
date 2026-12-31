// Aetheria — custom economy engine.
//
// Aether Shards are earned from distance, kills and completions, and spent on
// per-vehicle upgrade tiers and new vehicles. All numbers (rewards, costs,
// effects, unlock rules) are read from data/economy.json and data/vehicles.json.
// This module is pure: it mutates the supplied save object and never touches
// the DOM, which makes it fully testable and reusable by the simulator.

import { buildVehicleSpec, upgradeCost, vehicleUnlocked, emptyUpgrades, UPGRADE_KEYS, normalizeUpgradeLevels } from '../vehicle/spec.js';

export const UPGRADE_PRIORITY = ['armor', 'suspension', 'engine', 'core', 'grip'];

export class Economy {
  constructor({ save, config, vehicles, levels, onChange = null }) {
    this.save = save;
    this.config = config;
    this.vehicles = vehicles;
    this.levels = [...levels].sort((a, b) => a.order - b.order);
    this.vehicleById = new Map(vehicles.map((v) => [v.id, v]));
    this.levelById = new Map(this.levels.map((l) => [l.id, l]));
    this.onChange = onChange;
    this._ensureSaveShape();
  }

  _ensureSaveShape() {
    this.save.upgrades = this.save.upgrades || {};
    for (const id of this.save.ownedVehicles) {
      const vehicle = this.vehicleById.get(id);
      if (vehicle) this.save.upgrades[id] = normalizeUpgradeLevels(vehicle, this.save.upgrades[id] || {});
    }
    this.save.stats = this.save.stats || { runs: 0, totalShardsEarned: 0, bestDistance: {}, totalKills: 0 };
    this.save.stats.bestDistance = this.save.stats.bestDistance || {};
  }

  _changed() {
    if (typeof this.onChange === 'function') this.onChange(this.save);
  }

  // ---- Currency ---------------------------------------------------------
  get shards() {
    return this.save.shards;
  }

  addShards(amount) {
    const n = Math.max(0, Math.round(amount));
    this.save.shards += n;
    this._changed();
    return this.save.shards;
  }

  // ---- Vehicles ---------------------------------------------------------
  getVehicle(id) {
    return this.vehicleById.get(id) || null;
  }

  get equippedVehicle() {
    return this.getVehicle(this.save.equippedVehicle);
  }

  isOwned(id) {
    return this.save.ownedVehicles.includes(id);
  }

  isVehicleUnlocked(id) {
    const vehicle = this.getVehicle(id);
    return !!vehicle && vehicleUnlocked(vehicle, this.save);
  }

  canBuyVehicle(id) {
    const vehicle = this.getVehicle(id);
    if (!vehicle || this.isOwned(id) || !this.isVehicleUnlocked(id)) return false;
    return this.save.shards >= vehicle.cost;
  }

  buyVehicle(id) {
    const vehicle = this.getVehicle(id);
    if (!vehicle) return { ok: false, reason: 'unknown' };
    if (this.isOwned(id)) return { ok: false, reason: 'owned' };
    if (!this.isVehicleUnlocked(id)) return { ok: false, reason: 'locked' };
    if (this.save.shards < vehicle.cost) return { ok: false, reason: 'poor', cost: vehicle.cost };
    this.save.shards -= vehicle.cost;
    this.save.ownedVehicles.push(id);
    if (!this.save.upgrades[id]) this.save.upgrades[id] = emptyUpgrades();
    this._changed();
    return { ok: true, cost: vehicle.cost };
  }

  equipVehicle(id) {
    if (!this.isOwned(id)) return { ok: false, reason: 'not-owned' };
    this.save.equippedVehicle = id;
    this._changed();
    return { ok: true };
  }

  // ---- Upgrades ---------------------------------------------------------
  getUpgradeLevels(vehicleId) {
    const vehicle = this.getVehicle(vehicleId);
    if (!vehicle) return emptyUpgrades();
    return normalizeUpgradeLevels(vehicle, this.save.upgrades?.[vehicleId] || {});
  }

  getUpgradeLevel(vehicleId, key) {
    return this.getUpgradeLevels(vehicleId)[key] ?? 0;
  }

  getUpgradeCap(vehicleId, key) {
    const vehicle = this.getVehicle(vehicleId);
    return vehicle?.upgradeCaps?.[key] ?? 0;
  }

  getUpgradeCost(vehicleId, key) {
    const vehicle = this.getVehicle(vehicleId);
    const def = this.config.upgrades[key];
    if (!vehicle || !def) return Infinity;
    const level = this.getUpgradeLevel(vehicleId, key);
    if (level >= this.getUpgradeCap(vehicleId, key)) return Infinity;
    return upgradeCost(vehicle, def, level);
  }

  canUpgrade(vehicleId, key) {
    if (!this.isOwned(vehicleId)) return false;
    if (!this.config.upgrades[key]) return false;
    const level = this.getUpgradeLevel(vehicleId, key);
    if (level >= this.getUpgradeCap(vehicleId, key)) return false;
    return this.save.shards >= this.getUpgradeCost(vehicleId, key);
  }

  buyUpgrade(vehicleId, key) {
    const vehicle = this.getVehicle(vehicleId);
    if (!vehicle) return { ok: false, reason: 'unknown' };
    if (!this.isOwned(vehicleId)) return { ok: false, reason: 'not-owned' };
    const def = this.config.upgrades[key];
    if (!def) return { ok: false, reason: 'unknown-upgrade' };
    const levels = this.getUpgradeLevels(vehicleId);
    const current = levels[key] ?? 0;
    const cap = this.getUpgradeCap(vehicleId, key);
    if (current >= cap) return { ok: false, reason: 'maxed' };
    const cost = upgradeCost(vehicle, def, current);
    if (this.save.shards < cost) return { ok: false, reason: 'poor', cost };
    this.save.shards -= cost;
    this.save.upgrades[vehicleId] = { ...levels, [key]: current + 1 };
    this._changed();
    return { ok: true, cost, key, level: current + 1 };
  }

  getSpec(vehicleId) {
    const vehicle = this.getVehicle(vehicleId);
    if (!vehicle) return null;
    return buildVehicleSpec(vehicle, this.config.upgrades, this.getUpgradeLevels(vehicleId));
  }

  getEquippedSpec() {
    return this.getSpec(this.save.equippedVehicle);
  }

  /** Sum of upgrade levels bought for a vehicle (used by UI). */
  getTotalUpgradeLevels(vehicleId) {
    const lv = this.getUpgradeLevels(vehicleId);
    return UPGRADE_KEYS.reduce((sum, k) => sum + (lv[k] || 0), 0);
  }

  // ---- Levels / progression --------------------------------------------
  isLevelUnlocked(levelId) {
    return this.save.unlockedLevels.includes(levelId);
  }

  isLevelCompleted(levelId) {
    return this.save.completedLevels.includes(levelId);
  }

  getLevel(levelId) {
    return this.levelById.get(levelId) || null;
  }

  getNextLevelId(levelId) {
    const idx = this.levels.findIndex((l) => l.id === levelId);
    if (idx < 0 || idx + 1 >= this.levels.length) return null;
    return this.levels[idx + 1].id;
  }

  completeLevel(levelId) {
    const level = this.levelById.get(levelId);
    if (!level) return { completed: false };
    const wasCompleted = this.isLevelCompleted(levelId);
    if (!wasCompleted) this.save.completedLevels.push(levelId);
    const nextId = this.getNextLevelId(levelId);
    let unlockedNext = null;
    if (nextId && !this.isLevelUnlocked(nextId)) {
      this.save.unlockedLevels.push(nextId);
      unlockedNext = nextId;
    }
    this._changed();
    return { completed: true, wasCompleted, completedCount: this.save.completedLevels.length, nextLevelId: unlockedNext || nextId };
  }

  // ---- Rewards ----------------------------------------------------------
  calculateRunRewards(levelId, { distance = 0, kills = 0, completed = false } = {}) {
    const cfg = this.config.levels[levelId];
    if (!cfg) {
      return { distance: 0, kills: 0, completion: 0, firstClear: 0, total: 0, completed: false, firstClearFlag: false };
    }
    const distReward = Math.floor(Math.max(0, distance) * cfg.distanceRate);
    const killReward = Math.max(0, Math.round(kills)) * cfg.killValue;
    const firstClearFlag = !!completed && !this.isLevelCompleted(levelId);
    const completion = completed ? cfg.completionBonus : 0;
    const firstClear = firstClearFlag ? cfg.firstClearBonus : 0;
    return {
      distance: distReward,
      kills: killReward,
      completion,
      firstClear,
      total: distReward + killReward + completion + firstClear,
      completed: !!completed,
      firstClearFlag,
    };
  }

  /** Apply a finished run: grant shards, record stats, complete/unlock. */
  applyRunRewards(levelId, run = {}) {
    const breakdown = this.calculateRunRewards(levelId, run);
    this.save.shards += breakdown.total;
    this.save.stats.runs += 1;
    this.save.stats.totalShardsEarned += breakdown.total;
    this.save.stats.bestDistance[levelId] = Math.max(this.save.stats.bestDistance[levelId] || 0, run.distance || 0);
    this.save.stats.totalKills += Math.max(0, Math.round(run.kills || 0));
    let levelResult = { completed: false };
    if (run.completed) levelResult = this.completeLevel(levelId);
    this._changed();
    return { breakdown, ...levelResult };
  }

  // ---- Simulation helpers ----------------------------------------------
  /** Greedy purchase step used by the balance simulator and "auto-spend". */
  autoSpend() {
    const purchases = [];
    const equipped = this.save.equippedVehicle;
    if (!equipped) return purchases;
    // First: buy a higher-tier vehicle if one is already affordable.
    const currentTier = this.getVehicle(equipped)?.tier ?? 0;
    const upgradeable = this.vehicles
      .filter((v) => !this.isOwned(v.id) && this.isVehicleUnlocked(v.id) && v.tier > currentTier)
      .sort((a, b) => a.cost - b.cost || a.tier - b.tier);
    const affordableVehicle = upgradeable.find((v) => v.cost <= this.save.shards);
    if (affordableVehicle) {
      const res = this.buyVehicle(affordableVehicle.id);
      if (res.ok) {
        this.equipVehicle(affordableVehicle.id);
        purchases.push({ type: 'vehicle', id: affordableVehicle.id, cost: res.cost });
        return purchases;
      }
    }
    // Otherwise: buy the first affordable upgrade in priority order.
    for (const key of UPGRADE_PRIORITY) {
      const cost = this.getUpgradeCost(equipped, key);
      if (Number.isFinite(cost) && cost <= this.save.shards) {
        const res = this.buyUpgrade(equipped, key);
        if (res.ok) {
          purchases.push({ type: 'upgrade', key, level: res.level, cost: res.cost, vehicleId: equipped });
          return purchases;
        }
      }
    }
    return purchases;
  }
}
