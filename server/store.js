/**
 * QORVEX AI — durable document store.
 *
 * A small, dependency-free persistence layer: collections of documents held in
 * memory and flushed to disk as an atomic JSON snapshot (write temp file +
 * rename). Chosen because the deployment target has no persistent disk and no
 * native build toolchain, while still giving real persistence, real schemas and
 * real data isolation. See docs/DATABASE.md for the relational schema and the
 * Postgres upgrade path.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const COLLECTIONS = [
  'users',
  'sessions',
  'conversations',
  'messages',
  'documents',
  'projects',
  'tasks',
  'notes',
  'researchRuns',
  'portfolios',
  'positions',
  'trades',
  'agentTasks',
  'auditLogs',
  'usageEvents',
  'settings',
  'passwordResets',
];

export function newId(prefix = '') {
  return `${prefix}${crypto.randomUUID()}`;
}

export function nowIso() {
  return new Date().toISOString();
}

export class Store {
  /**
   * @param {{ file?: string | null, flushDelayMs?: number }} options
   */
  constructor({ file = null, flushDelayMs = 150 } = {}) {
    this.file = file;
    this.flushDelayMs = flushDelayMs;
    this.timer = null;
    this.data = { version: 1, createdAt: nowIso(), collections: {} };
    for (const name of COLLECTIONS) this.data.collections[name] = [];
    if (this.file) this.#load();
  }

  #load() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.collections) {
        this.data = parsed;
        for (const name of COLLECTIONS) {
          if (!Array.isArray(this.data.collections[name])) this.data.collections[name] = [];
        }
      }
    } catch (error) {
      if (error.code !== 'ENOENT') {
        // A corrupt snapshot must not silently destroy data: keep it aside.
        try {
          fs.renameSync(this.file, `${this.file}.corrupt-${Date.now()}`);
        } catch {
          /* ignore */
        }
      }
    }
  }

  #collection(name) {
    if (!this.data.collections[name]) this.data.collections[name] = [];
    return this.data.collections[name];
  }

  all(name) {
    return this.#collection(name).slice();
  }

  where(name, predicate) {
    return this.#collection(name).filter(predicate);
  }

  get(name, id) {
    if (!id) return null;
    return this.#collection(name).find((doc) => doc.id === id) || null;
  }

  findBy(name, predicate) {
    return this.#collection(name).find(predicate) || null;
  }

  insert(name, doc) {
    const record = { id: doc.id || newId(), createdAt: doc.createdAt || nowIso(), ...doc };
    this.#collection(name).push(record);
    this.save();
    return record;
  }

  update(name, id, patch) {
    const collection = this.#collection(name);
    const index = collection.findIndex((doc) => doc.id === id);
    if (index === -1) return null;
    collection[index] = { ...collection[index], ...patch, updatedAt: nowIso() };
    this.save();
    return collection[index];
  }

  remove(name, id) {
    const collection = this.#collection(name);
    const index = collection.findIndex((doc) => doc.id === id);
    if (index === -1) return false;
    collection.splice(index, 1);
    this.save();
    return true;
  }

  removeWhere(name, predicate) {
    const collection = this.#collection(name);
    const keep = collection.filter((doc) => !predicate(doc));
    const removed = collection.length - keep.length;
    this.data.collections[name] = keep;
    if (removed) this.save();
    return removed;
  }

  save() {
    if (!this.file) return;
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, this.flushDelayMs);
    if (typeof this.timer.unref === 'function') this.timer.unref();
  }

  flush() {
    if (!this.file) return;
    const dir = path.dirname(this.file);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  stats() {
    const out = {};
    for (const name of COLLECTIONS) out[name] = this.#collection(name).length;
    return out;
  }
}

export function createStore(options = {}) {
  const dir = options.dataDir;
  const file = dir ? path.join(dir, 'qorvex.json') : null;
  return new Store({ file, flushDelayMs: options.flushDelayMs });
}

export { COLLECTIONS };
