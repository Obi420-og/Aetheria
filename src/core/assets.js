// Aetheria — tiny custom asset pipeline.
// "Assets" here are procedurally generated (canvas thumbnails, cached glow
// textures, etc.). Generators are registered by name and invoked lazily exactly
// once; the cache can be cleared per scope. No external asset formats needed.

export class AssetPipeline {
  constructor() {
    this.generators = new Map();
    this.cache = new Map();
    this.hits = 0;
    this.misses = 0;
  }

  register(name, generator, { scope = 'global' } = {}) {
    if (typeof generator !== 'function') throw new Error(`asset ${name}: generator must be a function`);
    this.generators.set(name, { generator, scope });
    return this;
  }

  has(name) {
    return this.cache.has(name) || this.generators.has(name);
  }

  get(name, ...args) {
    if (this.cache.has(name)) {
      this.hits++;
      return this.cache.get(name);
    }
    const entry = this.generators.get(name);
    if (!entry) throw new Error(`asset not registered: ${name}`);
    this.misses++;
    const value = entry.generator(...args);
    this.cache.set(name, value);
    return value;
  }

  clear(scope = null) {
    if (scope === null) {
      this.cache.clear();
      return;
    }
    for (const [name, entry] of this.generators) {
      if (entry.scope === scope) {
        this.cache.delete(name);
        this.generators.delete(name);
      }
    }
  }

  get size() {
    return this.cache.size;
  }
}
