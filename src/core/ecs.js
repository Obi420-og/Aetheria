// Aetheria — lightweight entity/component store.
//
// The simulated vehicle is a dedicated deterministic rigid body (see
// physics/vehicle.js) because replay determinism matters there. Everything
// else that lives in a scene — particles, floating text, pickups, debris —
// is tracked here as plain data components. The store is intentionally tiny:
// numeric ids, typed component buckets, and cached query arrays.

export class EntitySystem {
  constructor() {
    this.nextId = 1;
    this.entities = new Map(); // id -> Set<type>
    this.components = new Map(); // type -> Map<id, data>
    this._queryCache = new Map();
    this._version = 0;
  }

  create(components = {}) {
    const id = this.nextId++;
    this.entities.set(id, new Set());
    for (const [type, data] of Object.entries(components)) this.add(id, type, data);
    this._version++;
    return id;
  }

  add(id, type, data = {}) {
    if (!this.entities.has(id)) this.entities.set(id, new Set());
    this.entities.get(id).add(type);
    let bucket = this.components.get(type);
    if (!bucket) {
      bucket = new Map();
      this.components.set(type, bucket);
    }
    bucket.set(id, data);
    this._version++;
    return data;
  }

  remove(id, type) {
    const bucket = this.components.get(type);
    if (bucket) bucket.delete(id);
    const set = this.entities.get(id);
    if (set) set.delete(type);
    this._version++;
  }

  get(id, type) {
    return this.components.get(type)?.get(id);
  }

  has(id, type) {
    return this.entities.get(id)?.has(type) ?? false;
  }

  destroy(id) {
    const set = this.entities.get(id);
    if (!set) return;
    for (const type of set) this.components.get(type)?.delete(id);
    this.entities.delete(id);
    this._version++;
  }

  /** Returns an array of [id, component, ...] tuples. Cached per version. */
  query(...types) {
    const key = types.join('+');
    const cached = this._queryCache.get(key);
    if (cached && cached.version === this._version) return cached.rows;
    if (!types.length) return [];
    const first = this.components.get(types[0]);
    if (!first) return [];
    const rows = [];
    for (const [id, data] of first) {
      const values = [id, data];
      let ok = true;
      for (let i = 1; i < types.length; i++) {
        const c = this.components.get(types[i])?.get(id);
        if (c === undefined) {
          ok = false;
          break;
        }
        values.push(c);
      }
      if (ok) rows.push(values);
    }
    this._queryCache.set(key, { version: this._version, rows });
    return rows;
  }

  clear() {
    this.entities.clear();
    this.components.clear();
    this._queryCache.clear();
    this._version++;
  }

  get count() {
    return this.entities.size;
  }
}
