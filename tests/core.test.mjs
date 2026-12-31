import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  clamp, clamp01, lerp, smoothstep, wrapAngle, formatInt, hsl, hexToRgb, rgba, mixHex,
} from '../src/core/math.js';
import { Rng, mulberry32, hashString } from '../src/core/rng.js';
import { EntitySystem } from '../src/core/ecs.js';
import { AssetPipeline } from '../src/core/assets.js';
import {
  SAVE_VERSION, DEFAULT_SETTINGS, createDefaultSave, normalizeSave, migrateSave, SaveManager,
} from '../src/core/save.js';

const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const vehicles = read('../data/vehicles.json').vehicles;
const levels = read('../data/levels.json').levels.slice().sort((a, b) => a.order - b.order);
const ctx = { vehicles, levels, firstVehicle: 'dustfang', startShards: 0 };

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('math helpers clamp, interpolate, format and wrap', () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp01(-1), 0);
  assert.equal(lerp(10, 20, 0.25), 12.5);
  assert.equal(smoothstep(0), 0);
  assert.equal(smoothstep(1), 1);
  assert.ok(Math.abs(smoothstep(0.5) - 0.5) < 1e-9);
  assert.ok(Math.abs(wrapAngle(Math.PI * 3 - 0.2) - (Math.PI - 0.2)) < 1e-9);
  assert.equal(formatInt(1234567), '1,234,567');
  assert.equal(hsl(0, 1, 0.5), '#ff0000');
  assert.deepEqual(hexToRgb('#0f0'), { r: 0, g: 255, b: 0 });
  assert.equal(rgba('#ff0000', 0.5), 'rgba(255,0,0,0.5)');
  assert.equal(mixHex('#000000', '#ffffff', 0.5), '#808080');
});

test('seeded RNG and Rng wrapper are deterministic', () => {
  const a = mulberry32(1234);
  const b = mulberry32(1234);
  for (let i = 0; i < 50; i++) assert.equal(a(), b());
  assert.notEqual(mulberry32(1234)(), mulberry32(1235)());
  assert.equal(hashString('aetheria'), hashString('aetheria'));
  assert.notEqual(hashString('aetheria'), hashString('aetheria!'));
  const r1 = new Rng('dustfang');
  const r2 = new Rng('dustfang');
  assert.deepEqual([r1.float(), r1.int(1, 9), r1.pick(['a', 'b', 'c'])], [r2.float(), r2.int(1, 9), r2.pick(['a', 'b', 'c'])]);
  assert.equal(r1.fork('sub').next(), new Rng('dustfang').fork('sub').next());
});

test('EntitySystem creates, queries, caches and destroys entities', () => {
  const ecs = new EntitySystem();
  const a = ecs.create({ transform: { x: 1, y: 2 }, particle: { life: 1 } });
  const b = ecs.create({ transform: { x: 3, y: 4 } });
  assert.equal(ecs.count, 2);
  assert.equal(ecs.query('particle').length, 1);
  assert.equal(ecs.query('transform').length, 2);
  assert.equal(ecs.query('transform', 'particle')[0][0], a);
  // Cached query invalidates when a component is added.
  const before = ecs.query('transform', 'particle');
  ecs.add(b, 'particle', { life: 2 });
  const after = ecs.query('transform', 'particle');
  assert.equal(before.length, 1);
  assert.equal(after.length, 2);
  ecs.remove(a, 'particle');
  assert.equal(ecs.query('particle').length, 1);
  ecs.destroy(b);
  assert.equal(ecs.count, 1);
  ecs.clear();
  assert.equal(ecs.count, 0);
});

test('AssetPipeline generates assets lazily and caches them', () => {
  const assets = new AssetPipeline();
  let calls = 0;
  assets.register('thing', () => {
    calls++;
    return { value: calls };
  });
  assert.equal(assets.has('thing'), true);
  assert.equal(assets.has('nope'), false);
  const first = assets.get('thing');
  const second = assets.get('thing');
  assert.equal(first, second);
  assert.equal(calls, 1);
  assert.equal(assets.hits, 1);
  assert.equal(assets.misses, 1);
  assert.throws(() => assets.get('nope'), /not registered/);
  assert.throws(() => assets.register('bad', 42), /must be a function/);
  assets.clear();
  assert.equal(assets.size, 0);
  assert.equal(assets.has('thing'), true);
});

test('default save is complete and normalized saves are safe', () => {
  const save = createDefaultSave({ firstVehicle: 'dustfang', levels, startShards: 0 });
  assert.equal(save.version, SAVE_VERSION);
  assert.deepEqual(save.ownedVehicles, ['dustfang']);
  assert.equal(save.equippedVehicle, 'dustfang');
  assert.deepEqual(save.unlockedLevels, ['cinder_flats']);
  assert.equal(save.settings.master, DEFAULT_SETTINGS.master);
  assert.equal(save.stats.runs, 0);

  const dust = vehicles.find((v) => v.id === 'dustfang');
  const raw = {
    version: 0,
    shards: 1234.9,
    ownedVehicles: ['dustfang', 'not-a-vehicle', 'glimmer_skiff'],
    equippedVehicle: 'not-owned',
    upgrades: { dustfang: { engine: 99, armor: -3, bogus: 10 }, ghost: { engine: 3 } },
    completedLevels: ['cinder_flats', 'nope'],
    unlockedLevels: ['whatever'],
    stats: { runs: -4, totalShardsEarned: 150.2, bestDistance: { cinder_flats: 321, fake: 999 } },
    settings: { master: 9, music: -2, sfx: 0.3, highContrast: true, quality: 'ultra' },
    tutorialSeen: 1,
  };
  const norm = normalizeSave(raw, ctx);
  assert.equal(norm.shards, 1235);
  assert.deepEqual(norm.ownedVehicles.sort(), ['dustfang', 'glimmer_skiff']);
  assert.equal(norm.equippedVehicle, 'dustfang');
  assert.equal(norm.upgrades.dustfang.engine, dust.upgradeCaps.engine);
  assert.equal(norm.upgrades.dustfang.armor, 0);
  assert.equal(norm.upgrades.dustfang.bogus, undefined);
  assert.equal(norm.upgrades.ghost, undefined);
  assert.deepEqual(norm.completedLevels, ['cinder_flats']);
  assert.deepEqual(norm.unlockedLevels, ['cinder_flats', 'glassfall_ridge']);
  assert.equal(norm.stats.runs, 0);
  assert.equal(norm.stats.bestDistance.cinder_flats, 321);
  assert.equal(norm.stats.bestDistance.fake, undefined);
  assert.equal(norm.settings.master, 1);
  assert.equal(norm.settings.music, 0);
  assert.equal(norm.settings.sfx, 0.3);
  assert.equal(norm.settings.highContrast, true);
  assert.equal(norm.settings.quality, 'high');
  assert.equal(norm.tutorialSeen, true);
  assert.deepEqual(normalizeSave(null, ctx).ownedVehicles, ['dustfang']);
  assert.deepEqual(migrateSave({ shards: 5 }, ctx).ownedVehicles, ['dustfang']);
});

test('SaveManager round-trips, survives corruption, and resets', () => {
  const storage = memoryStorage();
  const manager = new SaveManager(storage, ctx);
  const initial = manager.load();
  assert.equal(initial.shards, 0);
  initial.shards = 777;
  initial.completedLevels = ['cinder_flats'];
  assert.equal(manager.save(initial), true);
  const loaded = manager.load();
  assert.equal(loaded.shards, 777);
  assert.deepEqual(loaded.unlockedLevels, ['cinder_flats', 'glassfall_ridge']);

  storage.setItem(manager.key, '{definitely not json');
  const recovered = manager.load();
  assert.equal(recovered.shards, 0);
  assert.deepEqual(recovered.ownedVehicles, ['dustfang']);
  assert.ok(manager.lastError);

  const reset = manager.reset();
  assert.equal(reset.shards, 0);
  assert.equal(storage.getItem(manager.key), null);
});
