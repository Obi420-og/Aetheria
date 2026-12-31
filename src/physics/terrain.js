// Aetheria — 1D heightfield terrain. The world's ground is a polyline sampled
// at a fixed interval; gaps are represented as deep void samples. This keeps
// collision cheap, deterministic, and trivially serializable.

import { clamp, lerp } from '../core/math.js';

export const VOID_HEIGHT = -60;
export const VOID_THRESHOLD = -30;

export class Terrain {
  constructor(heights, dx, finishX, gaps = []) {
    this.heights = heights instanceof Float64Array ? heights : Float64Array.from(heights);
    this.dx = dx;
    this.finishX = finishX;
    this.gaps = gaps;
    this.maxX = (this.heights.length - 1) * dx;
    this._slopeCacheX = null;
    this._slopeCacheV = 0;
  }

  /**
   * Height of the ground at world x. Between a solid sample and a void sample
   * the ledge is treated as a hard cliff (the void does not interpolate), so
   * cars drive off an edge and land on solid ground.
   */
  heightAt(x) {
    if (x <= 0) return this.heights[0];
    if (x >= this.maxX) return this.heights[this.heights.length - 1];
    const s = x / this.dx;
    const i = Math.floor(s);
    const a = this.heights[i];
    const b = this.heights[i + 1];
    if (a <= VOID_THRESHOLD || b <= VOID_THRESHOLD) return VOID_HEIGHT;
    return lerp(a, b, s - i);
  }

  isSolidAt(x) {
    return this.heightAt(x) > VOID_THRESHOLD;
  }

  /** Terrain slope (dy/dx), clamped to a sane range; zero over voids. */
  slopeAt(x) {
    if (x === this._slopeCacheX) return this._slopeCacheV;
    const h = 0.35;
    const a = this.heightAt(x - h);
    const b = this.heightAt(x + h);
    let s = 0;
    if (a > VOID_THRESHOLD && b > VOID_THRESHOLD) s = clamp((b - a) / (2 * h), -1.6, 1.6);
    this._slopeCacheX = x;
    this._slopeCacheV = s;
    return s;
  }

  /** Unit surface normal pointing up. */
  normalAt(x) {
    const s = this.slopeAt(x);
    const len = Math.sqrt(1 + s * s);
    return { x: -s / len, y: 1 / len };
  }

  /** Surface tangent pointing in +x direction. */
  tangentAt(x) {
    const n = this.normalAt(x);
    return { x: n.y, y: -n.x };
  }

  minHeight(fromX = 0, toX = this.maxX) {
    const a = Math.max(0, Math.floor(fromX / this.dx));
    const b = Math.min(this.heights.length - 1, Math.ceil(toX / this.dx));
    let m = Infinity;
    for (let i = a; i <= b; i++) if (this.heights[i] > VOID_THRESHOLD) m = Math.min(m, this.heights[i]);
    return m === Infinity ? 0 : m;
  }
}
