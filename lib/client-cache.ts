/**
 * Last answer of a slow request, kept in localStorage, so a page can show it at
 * once and refresh it in the background (stale-while-revalidate).
 */
const PREFIX = "ken_cache_v1:";

type Stored<T> = { v: T; at: number };

/** The cached value if younger than `maxAgeMs`, else undefined. */
export function readClientCache<T>(key: string, maxAgeMs = 7 * 24 * 60 * 60_000): T | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return undefined;
    const s = JSON.parse(raw) as Stored<T>;
    if (!s || typeof s.at !== "number" || Date.now() - s.at > maxAgeMs) return undefined;
    return s.v;
  } catch {
    return undefined;
  }
}

export function writeClientCache<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ v: value, at: Date.now() } satisfies Stored<T>));
  } catch {
    /* quota or private mode: just no cache */
  }
}
