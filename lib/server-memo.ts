/**
 * Small in-memory cache for API routes (per warm server / serverless instance).
 *
 * - `memo(key, ttlMs, fn)`: returns the cached value while fresh; concurrent
 *   callers for the same key share one in-flight promise. Failures are not cached.
 * - Bounded (oldest entries dropped past MAX_ENTRIES) so it never grows unchecked.
 */
const MAX_ENTRIES = 2000;

type Slot = { value: unknown; exp: number };
const store = new Map<string, Slot>();
const inflight = new Map<string, Promise<unknown>>();

function prune(): void {
  if (store.size <= MAX_ENTRIES) return;
  const now = Date.now();
  for (const [k, v] of store) if (v.exp <= now) store.delete(k);
  while (store.size > MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest === undefined) break;
    store.delete(oldest);
  }
}

export function memoGet<T>(key: string): T | undefined {
  const s = store.get(key);
  if (!s) return undefined;
  if (s.exp <= Date.now()) {
    store.delete(key);
    return undefined;
  }
  return s.value as T;
}

export function memoSet<T>(key: string, value: T, ttlMs: number): void {
  store.delete(key); // re-insert at the end (newest)
  store.set(key, { value, exp: Date.now() + ttlMs });
  prune();
}

export function memoDelete(key: string): void {
  store.delete(key);
}

/** Drop every entry whose key starts with `prefix` (e.g. one user's YouTube data). */
export function memoDeletePrefix(prefix: string): void {
  for (const k of store.keys()) if (k.startsWith(prefix)) store.delete(k);
}

/**
 * Cached `fn()` for `ttlMs`. `shouldCache` can refuse a result (e.g. empty
 * because of an upstream error) so the next call tries again.
 */
export async function memo<T>(
  key: string,
  ttlMs: number,
  fn: () => Promise<T>,
  shouldCache: (v: T) => boolean = () => true,
): Promise<T> {
  const hit = memoGet<T>(key);
  if (hit !== undefined) return hit;
  const running = inflight.get(key) as Promise<T> | undefined;
  if (running) return running;
  const p = fn()
    .then((v) => {
      if (shouldCache(v)) memoSet(key, v, ttlMs);
      return v;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
