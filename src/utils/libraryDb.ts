import type { CatalogItem } from '../types/ps3';

const DB_NAME = 'cellxmb_library_db';
const DB_VERSION = 1;
const STORE_NAME = 'custom_items';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

export async function loadCustomItemsFromDb(): Promise<CatalogItem[]> {
  try {
    const db = await openDb();
    if (!db) return [];
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get('all_custom_items');
      req.onsuccess = () => {
        const val = req.result;
        resolve(Array.isArray(val) ? (val as CatalogItem[]) : []);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function saveCustomItemsToDb(items: CatalogItem[]): Promise<void> {
  try {
    const db = await openDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(items, 'all_custom_items');
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore storage failures in restricted browsing modes
  }
}
