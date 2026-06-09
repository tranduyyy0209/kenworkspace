/** Persist merged article TTS audio — instant replay without re-calling OpenAI. */

const DB_NAME = "kfc-article-tts-v1";
const STORE = "audio";
const DB_VERSION = 1;
const MAX_ENTRIES = 24;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("indexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("idb open failed"));
  });
}

export async function getArticleTtsIdbBlob(key: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => {
        const v = req.result as { blob?: Blob; at?: number } | Blob | undefined;
        if (v instanceof Blob) {
          resolve(v);
          return;
        }
        if (v?.blob instanceof Blob) {
          resolve(v.blob);
          return;
        }
        resolve(null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function putArticleTtsIdbBlob(key: string, blob: Blob): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({ blob, at: Date.now() }, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    await trimArticleTtsIdbCache();
  } catch {
    /* quota / private mode — ignore */
  }
}

async function trimArticleTtsIdbCache(): Promise<void> {
  try {
    const db = await openDb();
    const entries: Array<{ key: string; at: number }> = [];
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const store = tx.objectStore(STORE);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve();
          return;
        }
        const val = cursor.value as { at?: number };
        entries.push({
          key: String(cursor.key),
          at: typeof val?.at === "number" ? val.at : 0,
        });
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    });
    if (entries.length <= MAX_ENTRIES) return;
    entries
      .sort((a, b) => a.at - b.at)
      .slice(0, entries.length - MAX_ENTRIES)
      .forEach(({ key }) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).delete(key);
      });
  } catch {
    /* ignore */
  }
}
