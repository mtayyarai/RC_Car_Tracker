// Thin promise wrapper over IndexedDB. Mirrors what Dexie gave us in the React app.

const DB_NAME = 'rc-laptimer';
const DB_VERSION = 1;
const STORES = ['profiles', 'sessions', 'laps', 'settings'];

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('profiles')) {
        const s = db.createObjectStore('profiles', { keyPath: 'id', autoIncrement: true });
        s.createIndex('createdAt', 'createdAt');
      }
      if (!db.objectStoreNames.contains('sessions')) {
        const s = db.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true });
        s.createIndex('profileId', 'profileId');
        s.createIndex('startedAt', 'startedAt');
      }
      if (!db.objectStoreNames.contains('laps')) {
        const s = db.createObjectStore('laps', { keyPath: 'id', autoIncrement: true });
        s.createIndex('sessionId', 'sessionId');
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function txStore(storeName, mode = 'readonly') {
  return openDb().then((db) => {
    const tx = db.transaction(storeName, mode);
    return { tx, store: tx.objectStore(storeName) };
  });
}

function reqToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const db = {
  async add(storeName, value) {
    const { store } = await txStore(storeName, 'readwrite');
    const id = await reqToPromise(store.add(value));
    return id;
  },
  async put(storeName, value) {
    const { store } = await txStore(storeName, 'readwrite');
    return reqToPromise(store.put(value));
  },
  async update(storeName, key, patch) {
    const { store } = await txStore(storeName, 'readwrite');
    const existing = await reqToPromise(store.get(key));
    if (!existing) return null;
    const next = { ...existing, ...patch };
    await reqToPromise(store.put(next));
    return next;
  },
  async get(storeName, key) {
    const { store } = await txStore(storeName);
    return reqToPromise(store.get(key));
  },
  async getAll(storeName, indexName, query) {
    const { store } = await txStore(storeName);
    const target = indexName ? store.index(indexName) : store;
    return reqToPromise(target.getAll(query));
  },
  async deleteWhere(storeName, indexName, value) {
    const { store } = await txStore(storeName, 'readwrite');
    const target = indexName ? store.index(indexName) : store;
    const keys = await reqToPromise(target.getAllKeys(value));
    for (const k of keys) await reqToPromise(store.delete(k));
  },
  async delete(storeName, key) {
    const { store } = await txStore(storeName, 'readwrite');
    return reqToPromise(store.delete(key));
  },
  async clear(storeName) {
    const { store } = await txStore(storeName, 'readwrite');
    return reqToPromise(store.clear());
  },

  // Convenience helpers used across the app -------------------------------------
  async firstProfile() {
    const list = await this.getAll('profiles');
    list.sort((a, b) => a.createdAt - b.createdAt);
    return list[0] ?? null;
  },
  async createProfile(name) {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Name required');
    const createdAt = Date.now();
    const id = await this.add('profiles', { name: trimmed, createdAt });
    return { id, name: trimmed, createdAt };
  },
  async sessionsByProfile(profileId) {
    const list = await this.getAll('sessions', 'profileId', profileId);
    list.sort((a, b) => b.startedAt - a.startedAt);
    return list;
  },
  async lapsBySession(sessionId) {
    const list = await this.getAll('laps', 'sessionId', sessionId);
    list.sort((a, b) => a.lapNumber - b.lapNumber);
    return list;
  },
  async deleteSession(sessionId) {
    await this.deleteWhere('laps', 'sessionId', sessionId);
    await this.delete('sessions', sessionId);
  },
  async getSettings() {
    const row = await this.get('settings', 'app');
    return row?.value ?? null;
  },
  async putSettings(value) {
    return this.put('settings', { key: 'app', value });
  }
};

export { STORES };
