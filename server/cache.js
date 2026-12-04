class BoundedCache {
  constructor(maxEntries = 200, ttlMs = 120000, now = Date.now) {
    this.entries = new Map();
    Object.assign(this, { maxEntries, ttlMs, now });
  }
  get(key) {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (this.now() - entry.at > this.ttlMs) { this.entries.delete(key); return null; }
    return entry;
  }
  set(key, value, at = this.now()) {
    for (const [k, e] of this.entries) if (this.now() - e.at > this.ttlMs) this.entries.delete(k);
    this.entries.delete(key);
    this.entries.set(key, { value, at });
    while (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value);
  }
}
module.exports = { BoundedCache };
