// Aetheria — deterministic level builder. Handcrafted segment lists (data/levels.json)
// are expanded into a heightfield, gaps, and seeded gameplay objects.

import { Rng, hashString } from '../core/rng.js';
import { clamp, lerp, smoothstep, roundTo } from '../core/math.js';
import { Terrain, VOID_HEIGHT, VOID_THRESHOLD } from '../physics/terrain.js';

export const TERRAIN_DX = 0.5;

export const CREATURE_KINDS = {
  wisp: { id: 'wisp', name: 'Rift Wisp', radius: 0.42, mass: 12, killSpeed: 4.2, hp: 1 },
  crawler: { id: 'crawler', name: 'Crawler', radius: 0.56, mass: 28, killSpeed: 5.2, hp: 1 },
  brute: { id: 'brute', name: 'Brute', radius: 0.78, mass: 55, killSpeed: 7.0, hp: 1 },
};

/** Expand handcrafted segments into height samples + gap intervals. */
export function buildHeightfield(def) {
  const dx = TERRAIN_DX;
  const segments = def.segments;
  let total = 0;
  const segInfo = [];
  let base = 0;
  for (const seg of segments) {
    const start = total;
    total += seg.len;
    const baseStart = base;
    let baseEnd = base;
    if (seg.type === 'ramp') baseEnd = base + seg.rise;
    segInfo.push({ ...seg, start, end: total, baseStart, baseEnd });
    base = baseEnd;
  }
  const length = total;
  const count = Math.floor(length / dx) + 1;
  const heights = new Float64Array(count);
  const gaps = [];
  const segIndexAt = (x) => {
    // binary search for the segment containing x (half-open [start, end))
    let lo = 0;
    let hi = segInfo.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (segInfo[mid].start <= x) lo = mid;
      else hi = mid - 1;
    }
    return segInfo[lo];
  };
  const seed = def.seed >>> 0;

  for (let i = 0; i < count; i++) {
    const x = i * dx;
    if (x >= length) {
      heights[i] = segInfo[segInfo.length - 1].baseEnd;
      continue;
    }
    const seg = segIndexAt(x);
    const t = clamp((x - seg.start) / seg.len, 0, 1);
    const local = x - seg.start;
    switch (seg.type) {
      case 'flat':
        heights[i] = seg.baseStart;
        break;
      case 'hills': {
        const waves = Math.max(1, Math.round(seg.waves || 1));
        const s = Math.sin(Math.PI * waves * t);
        heights[i] = seg.baseStart + seg.amp * s * s;
        break;
      }
      case 'rough': {
        const window = Math.sin(Math.PI * t);
        const w = window * window;
        const p1 = (seed % 997) * 0.13;
        const p2 = (seed % 613) * 0.21;
        const noise =
          Math.sin((local / seg.len) * Math.PI * 2 * 3.1 + p1) * 0.62 +
          Math.sin((local / seg.len) * Math.PI * 2 * 5.7 + p2) * 0.38;
        heights[i] = seg.baseStart + seg.amp * w * noise;
        break;
      }
      case 'ramp':
        heights[i] = lerp(seg.baseStart, seg.baseEnd, smoothstep(t));
        break;
      case 'gap':
        heights[i] = VOID_HEIGHT;
        break;
      default:
        heights[i] = seg.baseStart;
    }
  }

  // Gap intervals come from the handcrafted segments themselves.
  for (const seg of segInfo) {
    if (seg.type === 'gap') {
      const x0 = seg.start;
      const x1 = seg.end;
      // Narrow the recorded interval so a wheel at the cliff edge still touches
      // the last solid sample.
      gaps.push({ x0: x0 + dx * 0.5, x1: x1 - dx * 0.5 });
    }
  }

  const finishX = length - 30;
  const terrain = new Terrain(heights, dx, finishX, gaps);
  return { terrain, gaps, length, finishX, segments: segInfo };
}

function sampleGround(terrain, x) {
  return terrain.heightAt(x);
}

/** Place creatures and crystals on solid, non-gap ground. */
function populate(def, terrain, rng) {
  const creatures = [];
  const crystals = [];
  const finishX = terrain.finishX;
  const minX = 52;
  const maxX = finishX - 26;

  const isSafeGround = (x, margin = 3) => {
    for (const g of terrain.gaps) {
      if (x > g.x0 - margin - 2.5 && x < g.x1 + margin + 2.5) return false;
    }
    if (x < minX || x > maxX) return false;
    const h = terrain.heightAt(x);
    if (h <= VOID_THRESHOLD) return false;
    const h2 = terrain.heightAt(x + 1.2);
    const h3 = terrain.heightAt(x - 1.2);
    if (h2 <= VOID_THRESHOLD || h3 <= VOID_THRESHOLD) return false;
    // Avoid landing-ramp cliffs where they'd be unfair to place objects.
    if (Math.abs(h - h2) > 1.6 || Math.abs(h - h3) > 1.6) return false;
    return true;
  };

  // Creatures: stratified jittered positions across the route.
  const mix = def.spawn.mix || { wisp: 0.6, crawler: 0.3, brute: 0.1 };
  const kindNames = Object.keys(mix);
  const pickKind = () => {
    let r = rng.next();
    for (const k of kindNames) {
      r -= mix[k];
      if (r <= 0) return k;
    }
    return kindNames[kindNames.length - 1];
  };
  const nCreatures = def.spawn.creatureCount;
  let guard = 0;
  const usedCrystalX = [];
  while (creatures.length < nCreatures && guard++ < 2000) {
    const slot = (creatures.length + rng.float(0.1, 0.9)) / nCreatures;
    let x = lerp(minX, maxX, slot) + rng.float(-18, 18);
    x = clamp(x, minX, maxX);
    if (!isSafeGround(x, 1.5)) {
      x = lerp(minX, maxX, (creatures.length + 0.5) / nCreatures);
      if (!isSafeGround(x, 1.5)) continue;
    }
    if (creatures.some((c) => Math.abs(c.x - x) < 2.2)) continue;
    if (usedCrystalX.some((cx) => Math.abs(cx - x) < 3)) continue;
    const kind = pickKind();
    const k = CREATURE_KINDS[kind];
    const scale = rng.float(0.9, 1.15);
    creatures.push({
      kind,
      x: roundTo(x, 2),
      y: roundTo(sampleGround(terrain, x) + k.radius * scale, 2),
      radius: roundTo(k.radius * scale, 2),
      mass: k.mass,
      killSpeed: k.killSpeed,
      hp: k.hp,
      alive: true,
      phase: rng.float(0, Math.PI * 2),
      hitCooldown: 0,
      variant: rng.int(0, 2),
    });
  }

  // Crystals: breakable barrier nodes. They use a bit more spacing.
  let cGuard = 0;
  while (crystals.length < def.spawn.crystalCount && cGuard++ < 2000) {
    let x = rng.float(minX + 10, maxX - 10);
    if (!isSafeGround(x, 4)) continue;
    if (crystals.some((c) => Math.abs(c.x - x) < 6)) continue;
    if (creatures.some((c) => Math.abs(c.x - x) < 2.5)) continue;
    const w = rng.float(0.9, 1.25);
    const h = rng.float(1.35, 2.15);
    const toughness = def.spawn.crystalToughness * rng.float(0.85, 1.2);
    crystals.push({
      x: roundTo(x, 2),
      baseY: roundTo(sampleGround(terrain, x), 2),
      w: roundTo(w, 2),
      h: roundTo(h, 2),
      hp: roundTo(toughness, 1),
      maxHp: roundTo(toughness, 1),
      alive: true,
      variant: rng.int(0, 2),
      hitCooldown: 0,
    });
  }

  usedCrystalX.push(...crystals.map((c) => c.x));
  return { creatures, crystals };
}

/** Build a complete deterministic level instance from a levels.json entry. */
export function generateLevel(def) {
  const built = buildHeightfield(def);
  const rng = new Rng(hashString(`aetheria:level:${def.id}:${def.seed}`));
  const { creatures, crystals } = populate(def, built.terrain, rng);
  return {
    id: def.id,
    name: def.name,
    subtitle: def.subtitle,
    difficulty: def.difficulty,
    theme: def.theme,
    environment: def.environment,
    hint: def.hint,
    seed: def.seed,
    length: built.length,
    finishX: built.finishX,
    terrain: built.terrain,
    gaps: built.gaps,
    segments: built.segments,
    creatures,
    crystals,
    def,
  };
}
