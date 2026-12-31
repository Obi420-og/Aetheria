// Aetheria — deterministic pseudo-random helpers.
// Everything that feeds simulation (terrain, obstacles, creatures, physics)
// uses these seeded generators so a level replays identically on every machine.

/** FNV-1a style string hash → unsigned 32-bit int. */
export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Mulberry32 PRNG: small, fast, deterministic. Returns [0, 1). */
export function mulberry32(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Convenience wrapper with typed helpers. */
export class Rng {
  constructor(seed) {
    this.seed = typeof seed === 'string' ? hashString(seed) : seed >>> 0;
    this.next = mulberry32(this.seed);
  }
  float(min = 0, max = 1) {
    return min + this.next() * (max - min);
  }
  int(min, max) {
    return Math.floor(this.float(min, max + 1));
  }
  chance(p) {
    return this.next() < p;
  }
  pick(arr) {
    return arr[Math.floor(this.next() * arr.length)];
  }
  /** Deterministic fork for independent sub-streams. */
  fork(salt = '') {
    return new Rng(hashString(`${this.seed}:${salt}`));
  }
}

/** A deterministic value-noise-ish 1D function built from sine octaves. */
export function waveNoise(x, seed = 0) {
  return (
    Math.sin(x * 1.0 + seed * 1.7) * 0.55 +
    Math.sin(x * 2.3 + seed * 3.1) * 0.28 +
    Math.sin(x * 4.1 + seed * 5.9) * 0.17
  );
}
