/** In-browser pool of Preply referral links collected from Farm profiles. */

export type RefLinkPoolEntry = {
  id: string;
  farmProfileName: string;
  link: string;
  addedAt: number;
};

const POOL_KEY = "kfc-dolphin-preply-ref-pool-v1";
const MAX_POOL = 200;

export function loadRefLinkPool(): RefLinkPoolEntry[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(POOL_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    return arr.filter(
      (e): e is RefLinkPoolEntry =>
        e &&
        typeof e === "object" &&
        typeof e.id === "string" &&
        typeof e.farmProfileName === "string" &&
        typeof e.link === "string" &&
        typeof e.addedAt === "number",
    );
  } catch {
    return [];
  }
}

export function saveRefLinkPool(pool: RefLinkPoolEntry[]): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(POOL_KEY, JSON.stringify(pool.slice(0, MAX_POOL)));
  } catch {
    /* quota */
  }
}

export function addToRefLinkPool(
  farmProfileName: string,
  link: string,
): RefLinkPoolEntry[] {
  return upsertRefLinkPoolEntry(farmProfileName, link);
}

/** Replace any prior entry for this Farm profile; dedupe identical links. */
export function upsertRefLinkPoolEntry(
  farmProfileName: string,
  link: string,
): RefLinkPoolEntry[] {
  const pool = loadRefLinkPool();
  const existing = pool.find(
    (e) => e.farmProfileName === farmProfileName && e.link === link,
  );
  if (existing) return pool;
  const entry: RefLinkPoolEntry = {
    id: crypto.randomUUID(),
    farmProfileName,
    link,
    addedAt: Date.now(),
  };
  const next = [
    entry,
    ...pool.filter(
      (e) => e.farmProfileName !== farmProfileName && e.link !== link,
    ),
  ].slice(0, MAX_POOL);
  saveRefLinkPool(next);
  return next;
}

export function removeFromRefLinkPool(id: string): RefLinkPoolEntry[] {
  const next = loadRefLinkPool().filter((e) => e.id !== id);
  saveRefLinkPool(next);
  return next;
}

export function clearRefLinkPool(): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(POOL_KEY);
  } catch {
    /* ignore */
  }
}
