// src/utils/storage.js
// IndexedDB persistence for large hydrated collections (diary, watchlist, watchedCatalog).
// Tiny preferences stay in localStorage. Reads fall back to localStorage and auto-migrate.

const DB_NAME = 'cinefy_db';
const DB_VERSION = 1;
const STORE = 'kv';

// localStorage keys that hold large collections and migrate into IndexedDB
export const COLLECTION_KEYS = {
  diary: 'cinefy_diary',
  watchlist: 'cinefy_watchlist',
  watchedCatalog: 'cinefy_watched_catalog'
};

let dbPromise = null;

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) {
            db.createObjectStore(STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function getItem(key) {
  const db = await openDb();
  if (!db) return null;
  try {
    const tx = db.transaction(STORE, 'readonly');
    const store = tx.objectStore(STORE);
    const value = await new Promise((resolve, reject) => {
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
    await txDone(tx);
    return value ?? null;
  } catch {
    return null;
  }
}

export async function setItem(key, value) {
  const db = await openDb();
  if (!db) return false;
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    await txDone(tx);
    return true;
  } catch {
    return false;
  }
}

export async function removeItem(key) {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    await txDone(tx);
  } catch {
    // ignore
  }
}

/**
 * Read a collection: IndexedDB first; if absent, migrate the matching
 * localStorage key into IndexedDB and return its parsed value.
 * Returns the raw stored value (string) or null when nothing is stored.
 */
export async function loadCollection(storageKey, localStorageKey) {
  const idbValue = await getItem(storageKey);
  if (idbValue !== null && idbValue !== undefined) {
    return typeof idbValue === 'string' ? idbValue : JSON.stringify(idbValue);
  }
  try {
    const saved = localStorage.getItem(localStorageKey);
    if (saved !== null) {
      await setItem(storageKey, saved);
      localStorage.removeItem(localStorageKey);
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

/** Persist a collection to IndexedDB; mirror to localStorage best-effort. */
export async function persistCollection(storageKey, localStorageKey, json) {
  const ok = await setItem(storageKey, json);
  if (!ok) {
    // IndexedDB unavailable — fall back to localStorage
    try {
      localStorage.setItem(localStorageKey, json);
    } catch {
      // quota exceeded; IndexedDB was the only hope
    }
    return;
  }
  try {
    localStorage.setItem(localStorageKey, json);
  } catch {
    // large payloads may exceed localStorage quota — IndexedDB already has it
    try {
      localStorage.removeItem(localStorageKey);
    } catch {
      // ignore
    }
  }
}

/** Remove a collection from both IndexedDB and localStorage. */
export async function clearCollection(storageKey, localStorageKey) {
  await removeItem(storageKey);
  try {
    localStorage.removeItem(localStorageKey);
  } catch {
    // ignore
  }
}
