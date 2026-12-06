import type { NewsKindleBasketEntry } from "@/lib/news-kindle-basket";

const STORAGE_KEY = "kfc-news-kindle-basket-v1";

export type NewsKindleBasketSnapshot = {
  v: 1;
  selectMode: boolean;
  entries: NewsKindleBasketEntry[];
};

export function loadNewsKindleBasketSnapshot(): NewsKindleBasketSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NewsKindleBasketSnapshot;
    if (parsed?.v !== 1 || !Array.isArray(parsed.entries)) return null;
    const entries = parsed.entries.filter(
      (e): e is NewsKindleBasketEntry =>
        e?.kind === "engoo" || e?.kind === "guardian" || e?.kind === "bongda" || e?.kind === "vnexpress",
    );
    return {
      v: 1,
      selectMode: Boolean(parsed.selectMode),
      entries,
    };
  } catch {
    return null;
  }
}

export function saveNewsKindleBasketSnapshot(
  selectMode: boolean,
  entries: NewsKindleBasketEntry[],
): void {
  if (typeof window === "undefined") return;
  try {
    const payload: NewsKindleBasketSnapshot = { v: 1, selectMode, entries };
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    /* quota / private mode */
  }
}

export function clearNewsKindleBasketSnapshot(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
