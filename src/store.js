import fs from 'node:fs';
import path from 'node:path';
import { defaultData, migrateData } from './defaults.js';

/**
 * Local (Node.js) storage: all data lives in one JSON file. Writes are batched and atomic
 * (write a temp file, then rename), so a crash mid-write never leaves a half-written file.
 * Pass file = null for an in-memory store (used by tests).
 */
export class Store {
  constructor(file, { logger = console } = {}) {
    this.file = file || null;
    this.logger = logger;
    this.data = null;
    this.timer = null;
    this.memoryMedia = new Map(); // tests (no file)
  }

  // Photos, QR codes and music are kept as files in a media/ folder beside the data file.
  mediaPath(id) {
    return path.join(path.dirname(this.file), 'media', id.replace(/[^\w-]/g, ''));
  }

  async putMedia(id, bytes) {
    if (!this.file) return void this.memoryMedia.set(id, bytes);
    await fs.promises.mkdir(path.dirname(this.mediaPath(id)), { recursive: true });
    await fs.promises.writeFile(this.mediaPath(id), bytes);
  }

  async getMedia(id) {
    if (!this.file) return this.memoryMedia.get(id) || null;
    try {
      return new Uint8Array(await fs.promises.readFile(this.mediaPath(id)));
    } catch {
      return null;
    }
  }

  async deleteMedia(id) {
    if (!this.file) return void this.memoryMedia.delete(id);
    await fs.promises.rm(this.mediaPath(id), { force: true });
  }

  load() {
    if (this.file && fs.existsSync(this.file)) {
      let parsed;
      try {
        parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      } catch (err) {
        throw new Error(`Could not read ${this.file}: ${err.message}. Fix the file or restore ${this.file}.bak.`);
      }
      fs.copyFileSync(this.file, `${this.file}.bak`);
      this.data = migrateData(parsed);
    } else {
      this.data = defaultData();
      this.saveNow();
    }
    return this;
  }

  /** Schedule a write shortly; many changes in a burst become one write. */
  save() {
    if (!this.file || this.timer) return;
    this.timer = setTimeout(() => {
      try {
        this.saveNow();
      } catch (err) {
        this.logger.error('Failed to save data:', err);
      }
    }, 100);
  }

  saveNow() {
    clearTimeout(this.timer);
    this.timer = null;
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  async flush() {
    if (this.timer) this.saveNow();
  }
}
