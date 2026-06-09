/** Session cache for /api/fetch-article payloads — instant re-open of the same article. */

const STORAGE_KEY = "kfc-article-fetch-v1";
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 40;

export type ArticleFetchClientCacheEntry = {
  title: string;
  content: string;
  url: string;
  at: number;
};

type StoreShape = Record<string, ArticleFetchClientCacheEntry>;

function readStore(): StoreShape {
  if (typeof sessionStorage === "undefined") return {};
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StoreShape;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store: StoreShape): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* quota exceeded — ignore */
  }
}

export function getArticleFetchClientCache(
  url: string,
): ArticleFetchClientCacheEntry | null {
  const hit = readStore()[url];
  if (!hit) return null;
  if (Date.now() - hit.at > TTL_MS) {
    const store = readStore();
    delete store[url];
    writeStore(store);
    return null;
  }
  if (!hit.content?.trim()) return null;
  return hit;
}

export function setArticleFetchClientCache(
  url: string,
  entry: Omit<ArticleFetchClientCacheEntry, "at">,
): void {
  const store = readStore();
  store[url] = { ...entry, at: Date.now() };
  const keys = Object.keys(store);
  if (keys.length > MAX_ENTRIES) {
    keys
      .sort((a, b) => (store[a]?.at ?? 0) - (store[b]?.at ?? 0))
      .slice(0, keys.length - MAX_ENTRIES)
      .forEach((k) => delete store[k]);
  }
  writeStore(store);
}
