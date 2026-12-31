// Aetheria — save data, defaults, validation and migration.
// Storage is injected (localStorage in the browser/Electron renderer, a mock in tests).

import { clamp } from './math.js';
import { UPGRADE_KEYS, emptyUpgrades, normalizeUpgradeLevels } from '../vehicle/spec.js';

export const SAVE_VERSION = 1;

export const DEFAULT_SETTINGS = {
  master: 0.85,
  music: 0.65,
  sfx: 0.85,
  screenShake: 1,
  showHints: true,
  quality: 'high',
  highContrast: false,
};

const clamp01 = (v, fallback = 0) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return clamp(n, 0, 1);
};

export function createDefaultSave({ firstVehicle, levels, startShards = 0 } = {}) {
  const firstLevel = levels?.[0]?.id;
  return {
    version: SAVE_VERSION,
    shards: Math.max(0, Math.round(startShards || 0)),
    ownedVehicles: firstVehicle ? [firstVehicle] : [],
    equippedVehicle: firstVehicle || null,
    upgrades: firstVehicle ? { [firstVehicle]: emptyUpgrades() } : {},
    completedLevels: [],
    unlockedLevels: firstLevel ? [firstLevel] : [],
    stats: {
      runs: 0,
      totalShardsEarned: 0,
      bestDistance: {},
      totalKills: 0,
    },
    settings: { ...DEFAULT_SETTINGS },
    tutorialSeen: false,
  };
}

function unlockLevelsFromCompletion(levels, completed) {
  const completedSet = new Set(completed);
  const unlocked = [];
  levels.forEach((lvl, i) => {
    if (i === 0 || completedSet.has(levels[i - 1].id)) unlocked.push(lvl.id);
  });
  return unlocked;
}

/**
 * Coerce arbitrary/old save data into a valid save for the current data set.
 * Unknown vehicles/levels/upgrades are dropped; numbers are clamped; unlocked
 * levels are re-derived from completion so progress can never desync.
 */
export function normalizeSave(raw, ctx) {
  const { vehicles, levels, firstVehicle, startShards = 0 } = ctx;
  const validVehicles = new Set(vehicles.map((v) => v.id));
  const validLevels = new Set(levels.map((l) => l.id));
  const fallback = createDefaultSave({ firstVehicle, levels, startShards });
  if (!raw || typeof raw !== 'object') return fallback;

  const save = {
    version: SAVE_VERSION,
    shards: Math.max(0, Math.round(Number.isFinite(Number(raw.shards)) ? Number(raw.shards) : fallback.shards)),
    ownedVehicles: [],
    equippedVehicle: null,
    upgrades: {},
    completedLevels: [],
    unlockedLevels: [],
    stats: { runs: 0, totalShardsEarned: 0, bestDistance: {}, totalKills: 0 },
    settings: { ...DEFAULT_SETTINGS },
    tutorialSeen: !!raw.tutorialSeen,
  };

  const owned = new Set();
  if (Array.isArray(raw.ownedVehicles)) {
    for (const id of raw.ownedVehicles) if (validVehicles.has(id)) owned.add(id);
  }
  if (firstVehicle) owned.add(firstVehicle);
  save.ownedVehicles = [...owned];

  if (typeof raw.equippedVehicle === 'string' && owned.has(raw.equippedVehicle)) {
    save.equippedVehicle = raw.equippedVehicle;
  } else {
    save.equippedVehicle = save.ownedVehicles.includes(firstVehicle) ? firstVehicle : save.ownedVehicles[0] || null;
  }

  for (const id of save.ownedVehicles) {
    const vehicle = vehicles.find((v) => v.id === id);
    save.upgrades[id] = normalizeUpgradeLevels(vehicle, raw.upgrades?.[id] || {});
  }

  if (Array.isArray(raw.completedLevels)) {
    save.completedLevels = [...new Set(raw.completedLevels.filter((id) => validLevels.has(id)))];
  }
  save.unlockedLevels = unlockLevelsFromCompletion(levels, save.completedLevels);

  if (raw.stats && typeof raw.stats === 'object') {
    save.stats.runs = Math.max(0, Math.floor(Number(raw.stats.runs) || 0));
    save.stats.totalShardsEarned = Math.max(0, Math.round(Number(raw.stats.totalShardsEarned) || 0));
    save.stats.totalKills = Math.max(0, Math.floor(Number(raw.stats.totalKills) || 0));
    if (raw.stats.bestDistance && typeof raw.stats.bestDistance === 'object') {
      for (const [id, value] of Object.entries(raw.stats.bestDistance)) {
        if (validLevels.has(id) && Number.isFinite(Number(value))) save.stats.bestDistance[id] = Math.max(0, Number(value));
      }
    }
  }

  const s = raw.settings || {};
  save.settings = {
    master: clamp01(s.master, DEFAULT_SETTINGS.master),
    music: clamp01(s.music, DEFAULT_SETTINGS.music),
    sfx: clamp01(s.sfx, DEFAULT_SETTINGS.sfx),
    screenShake: clamp01(s.screenShake, DEFAULT_SETTINGS.screenShake),
    showHints: s.showHints === undefined ? DEFAULT_SETTINGS.showHints : !!s.showHints,
    quality: ['low', 'high'].includes(s.quality) ? s.quality : DEFAULT_SETTINGS.quality,
    highContrast: !!s.highContrast,
  };
  save.version = SAVE_VERSION;
  return save;
}

/** Migrate a raw save of any known older version, then normalize it. */
export function migrateSave(raw, ctx) {
  if (!raw || typeof raw !== 'object') return normalizeSave(raw, ctx);
  // v0 saves (pre-release/prototypes) used the same shape with fewer fields.
  return normalizeSave(raw, ctx);
}

export class SaveManager {
  constructor(storage, ctx) {
    this.storage = storage;
    this.ctx = ctx;
    this.key = 'aetheria.save.v1';
    this.lastError = null;
  }

  load() {
    let raw = null;
    try {
      const text = this.storage?.getItem?.(this.key);
      if (text) raw = JSON.parse(text);
    } catch (err) {
      this.lastError = err;
      raw = null;
    }
    return migrateSave(raw, this.ctx);
  }

  save(save) {
    try {
      this.storage?.setItem?.(this.key, JSON.stringify(save));
      return true;
    } catch (err) {
      this.lastError = err;
      return false;
    }
  }

  reset() {
    try {
      this.storage?.removeItem?.(this.key);
    } catch {
      /* ignore */
    }
    return createDefaultSave(this.ctx);
  }
}

export { UPGRADE_KEYS };
