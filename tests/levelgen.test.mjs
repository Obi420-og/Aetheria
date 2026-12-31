import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateLevel, buildHeightfield, CREATURE_KINDS } from '../src/game/levelgen.js';
import { Terrain, VOID_HEIGHT, VOID_THRESHOLD } from '../src/physics/terrain.js';

const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const levels = read('../data/levels.json').levels.slice().sort((a, b) => a.order - b.order);

test('terrain heightfield samples, slopes and void gaps behave predictably', () => {
  const heights = new Float64Array([0, 0, 1, 2, 3, 3, 2, 1, 0]);
  const terrain = new Terrain(heights, 1, 10, []);
  assert.equal(terrain.heightAt(-5), 0);
  assert.equal(terrain.heightAt(0), 0);
  assert.ok(Math.abs(terrain.heightAt(2.5) - 1.5) < 1e-9);
  assert.equal(terrain.heightAt(8), 0);
  assert.equal(terrain.heightAt(99), 0);
  const slope = terrain.slopeAt(2.5);
  assert.ok(slope > 0.9 && slope < 1.1);
  const normal = terrain.normalAt(2.5);
  assert.ok(Math.abs(Math.hypot(normal.x, normal.y) - 1) < 1e-9);
  assert.equal(normal.y > 0, true);
  // A void sample dominates the interpolation so ledges are cliffs.
  const withGap = new Terrain(new Float64Array([0, 0, 0, VOID_HEIGHT, VOID_HEIGHT, 0, 0, 0]), 1, 10, [{ x0: 3, x1: 5 }]);
  assert.equal(withGap.heightAt(3.2), VOID_HEIGHT);
  assert.equal(withGap.isSolidAt(3.2), false);
  assert.equal(withGap.slopeAt(3.2), 0);
  assert.equal(withGap.heightAt(2.9), VOID_HEIGHT);
  assert.ok(withGap.heightAt(1.9) > VOID_THRESHOLD);
});

test('every route generates the exact requested content deterministically', () => {
  for (const def of levels) {
    const built = buildHeightfield(def);
    assert.equal(built.length, def.length);
    assert.equal(built.finishX, def.length - 30);
    assert.equal(built.terrain.heights.length, Math.floor(def.length / 0.5) + 1);
    assert.equal(built.gaps.length, def.segments.filter((s) => s.type === 'gap').length);
    const levelA = generateLevel(def);
    const levelB = generateLevel(def);
    assert.equal(levelA.creatures.length, def.spawn.creatureCount, `${def.id} creatures`);
    assert.equal(levelA.crystals.length, def.spawn.crystalCount, `${def.id} crystals`);
    assert.deepEqual(Array.from(levelA.terrain.heights), Array.from(levelB.terrain.heights));
    assert.deepEqual(levelA.creatures, levelB.creatures);
    assert.deepEqual(levelA.crystals, levelB.crystals);
    assert.equal(levelA.finishX, def.length - 30);
    assert.equal(levelA.gaps.length, built.gaps.length);

    for (const g of levelA.gaps) {
      assert.ok(g.x1 > g.x0);
      assert.equal(levelA.terrain.isSolidAt((g.x0 + g.x1) / 2), false);
    }
    for (const c of levelA.creatures) {
      assert.ok(c.alive);
      assert.ok(CREATURE_KINDS[c.kind], c.kind);
      assert.ok(Number.isFinite(c.x) && Number.isFinite(c.y) && c.radius > 0 && c.mass > 0);
      assert.ok(c.x > 40 && c.x < levelA.finishX - 20);
      assert.equal(levelA.terrain.isSolidAt(c.x), true);
      assert.ok(!levelA.gaps.some((g) => c.x > g.x0 - 2 && c.x < g.x1 + 2), 'creature must not spawn in a gap');
    }
    for (const c of levelA.crystals) {
      assert.ok(c.alive && c.hp === c.maxHp && c.hp > 0 && c.w > 0 && c.h > 0);
      assert.equal(levelA.terrain.isSolidAt(c.x), true);
      assert.ok(!levelA.gaps.some((g) => c.x > g.x0 - 2 && c.x < g.x1 + 2), 'crystal must not spawn in a gap');
    }
    // Levels get denser and longer as the route order rises.
    assert.ok(levelA.creatures.length > 0 && levelA.crystals.length > 0);
  }
  const gens = levels.map(generateLevel);
  for (let i = 1; i < gens.length; i++) {
    assert.ok(gens[i].length > gens[i - 1].length);
    assert.ok(gens[i].creatures.length >= gens[i - 1].creatures.length);
  }
});
