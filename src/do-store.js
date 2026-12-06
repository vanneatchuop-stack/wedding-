import { defaultData, migrateData } from './defaults.js';

// ~32k UTF-16 units is at most ~96 KB of UTF-8, safely under every Durable Object value limit.
const CHUNK = 32_000;

/**
 * Cloudflare storage: the same JSON document as the local version, kept in Durable Object
 * storage in chunks. save() marks the data dirty; the Durable Object calls flush() before
 * answering each request, so a reply is only sent once its changes are stored.
 */
export class DurableStore {
  constructor(storage) {
    this.storage = storage;
    this.data = null;
    this.dirty = false;
  }

  async load() {
    const count = await this.storage.get('chunks');
    if (count) {
      const keys = Array.from({ length: count }, (_, i) => `chunk:${i}`);
      const values = await this.storage.get(keys);
      this.data = migrateData(JSON.parse(keys.map((k) => values.get(k) ?? '').join('')));
    } else {
      this.data = defaultData();
      this.dirty = true;
      await this.flush();
    }
    return this;
  }

  save() {
    this.dirty = true;
  }

  async flush() {
    if (!this.dirty) return;
    this.dirty = false;
    const json = JSON.stringify(this.data);
    const entries = {};
    let count = 0;
    for (let start = 0; start < json.length; ) {
      let end = Math.min(start + CHUNK, json.length);
      const code = json.charCodeAt(end - 1);
      if (end < json.length && code >= 0xd800 && code <= 0xdbff) end -= 1; // keep emoji pairs together
      entries[`chunk:${count}`] = json.slice(start, end);
      count += 1;
      start = end;
    }
    if (count > 120) throw new Error('Wedding data is too large to store');
    const previous = (await this.storage.get('chunks')) || 0;
    await this.storage.put({ ...entries, chunks: count });
    if (previous > count) {
      await this.storage.delete(Array.from({ length: previous - count }, (_, i) => `chunk:${count + i}`));
    }
  }
}
