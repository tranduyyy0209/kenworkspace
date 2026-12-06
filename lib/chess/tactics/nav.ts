/**
 * Session state for "next puzzle" inside Tactics from my games: the list
 * page writes the filter + current page, the solve screen reads it.
 */
export const TACTICS_PAGE_SIZE = 24;

export type TacticsNav = {
  themes: string[];
  owner: "me" | "opp" | null;
  status: "unsolved" | "solved" | "all";
  sort: "newest" | "random" | "hardest";
  /** "target" = the default rating band (1500–1700), "all" = every rating. */
  band: "target" | "all";
  page: number;
  index: number;
  pageItems: { id: string }[];
  total: number;
};

const NAV_KEY = "ken_chess_tactics_nav_v1";
const CACHE_KEY = "ken_chess_tactics_cache_v1";

export function writeTacticsNav(nav: TacticsNav): void {
  try {
    sessionStorage.setItem(NAV_KEY, JSON.stringify(nav));
  } catch {
    /* ignore quota */
  }
}

export function readTacticsNav(): TacticsNav | null {
  try {
    const raw = sessionStorage.getItem(NAV_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<TacticsNav>;
    if (!Array.isArray(p.pageItems)) return null;
    return {
      themes: Array.isArray(p.themes) ? p.themes.map(String) : [],
      owner: p.owner === "me" || p.owner === "opp" ? p.owner : null,
      status: p.status === "solved" || p.status === "all" ? p.status : "unsolved",
      sort: p.sort === "random" || p.sort === "hardest" ? p.sort : "newest",
      band: p.band === "all" ? "all" : "target",
      page: typeof p.page === "number" ? p.page : 1,
      index: typeof p.index === "number" ? p.index : 0,
      pageItems: p.pageItems.map((x) => ({ id: String((x as { id?: unknown }).id ?? "") })).filter((x) => x.id),
      total: typeof p.total === "number" ? p.total : 0,
    };
  } catch {
    return null;
  }
}

export function tacticsListParams(nav: Pick<TacticsNav, "themes" | "owner" | "status" | "sort" | "band">, page: number): URLSearchParams {
  const p = new URLSearchParams({
    status: nav.status,
    sort: nav.sort,
    band: nav.band,
    limit: String(TACTICS_PAGE_SIZE),
    offset: String((page - 1) * TACTICS_PAGE_SIZE),
  });
  if (nav.themes.length) p.set("themes", nav.themes.join(","));
  if (nav.owner) p.set("owner", nav.owner);
  return p;
}

export function writeTacticsCache(items: { id: string }[]): void {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(items));
  } catch {
    /* ignore quota */
  }
}

export function readTacticFromCache<T extends { id: string }>(id: string): T | null {
  try {
    const arr = JSON.parse(sessionStorage.getItem(CACHE_KEY) ?? "[]") as unknown;
    if (!Array.isArray(arr)) return null;
    return ((arr as { id?: unknown }[]).find((x) => x?.id === id) as T) ?? null;
  } catch {
    return null;
  }
}
