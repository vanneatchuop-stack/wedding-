import { defaultData, migrateData } from './defaults.js';

// ~32k UTF-16 units is at most ~96 KB of UTF-8, safely under every Durable Object value limit.
const CHUNK = 32_000;
const MEDIA_CHUNK = 100_000;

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

  // Photos, QR codes and music: bytes in 100 KB pieces, apart from the wedding data.
  async putMedia(id, bytes) {
    const entries = {};
    let count = 0;
    for (let start = 0; start < bytes.length; start += MEDIA_CHUNK, count += 1) {
      entries[`media:${id}:${count}`] = bytes.slice(start, start + MEDIA_CHUNK);
    }
    entries[`media:${id}`] = count;
    for (const keys = Object.keys(entries); keys.length; ) {
      const batch = keys.splice(0, 100); // storage writes take at most 128 keys
      await this.storage.put(Object.fromEntries(batch.map((k) => [k, entries[k]])));
    }
  }

  async getMedia(id) {
    const count = await this.storage.get(`media:${id}`);
    if (!count) return null;
    const keys = Array.from({ length: count }, (_, i) => `media:${id}:${i}`);
    const parts = [];
    for (let i = 0; i < keys.length; i += 100) {
      const values = await this.storage.get(keys.slice(i, i + 100));
      for (const k of keys.slice(i, i + 100)) parts.push(values.get(k));
    }
    const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
    let offset = 0;
    for (const part of parts) {
      out.set(part, offset);
      offset += part.length;
    }
    return out;
  }

  async deleteMedia(id) {
    const count = (await this.storage.get(`media:${id}`)) || 0;
    const keys = [`media:${id}`, ...Array.from({ length: count }, (_, i) => `media:${id}:${i}`)];
    for (let i = 0; i < keys.length; i += 100) await this.storage.delete(keys.slice(i, i + 100));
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
