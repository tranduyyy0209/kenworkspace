import "server-only";

import { after } from "next/server";
import { pgOne, pgRows } from "@/lib/chess/puzzles-api/db";

type Kept<T> = { at: number; items: T[] };
type Built<T> = { items: T[]; /** False: some items are unfinished, do not keep the list. */ complete: boolean };

/** Older than this, a list is worth waiting for. */
const MAX_STALE_MS = 24 * 60 * 60_000;

/**
 * A list that takes seconds to build (feeds + translation), answered at once: from memory, else
 * from the database (survives a restart), and rebuilt in the background when older than `freshMs`.
 */
export function createListCache<T>(key: string, freshMs: number, build: (known: T[]) => Promise<Built<T>>) {
  let kept: Kept<T> | null = null;
  let building: Promise<Built<T>> | null = null;
  const age = () => (kept ? Date.now() - kept.at : Infinity);

  async function load(): Promise<void> {
    try {
      const row = await pgOne<{ value: T[]; updated_at: Date }>(
        "SELECT value, updated_at FROM public.app_cache WHERE key = $1",
        [key],
      );
      const at = row ? new Date(row.updated_at).getTime() : 0;
      if (row && Array.isArray(row.value) && at > (kept?.at ?? 0)) kept = { at, items: row.value };
    } catch (e) {
      console.warn("[list-cache] read", key, e instanceof Error ? e.message : e);
    }
  }

  function rebuild(): Promise<Built<T>> {
    building ??= (async () => {
      const built = await build(kept?.items ?? []);
      if (built.complete && built.items.length) {
        kept = { at: Date.now(), items: built.items };
        await pgRows(
          `INSERT INTO public.app_cache (key, value, updated_at) VALUES ($1, $2::jsonb, now())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
          [key, JSON.stringify(built.items)],
        ).catch((e) => console.warn("[list-cache] save", key, e instanceof Error ? e.message : e));
      }
      return built;
    })().finally(() => {
      building = null;
    });
    return building;
  }

  /** `refreshing`: an older list, a newer one is being made. */
  return async function read(): Promise<Built<T> & { refreshing: boolean }> {
    if (age() >= freshMs) await load();
    if (kept && age() < freshMs) return { items: kept.items, complete: true, refreshing: false };
    if (kept && age() < MAX_STALE_MS) {
      const items = kept.items;
      after(() => rebuild().then(() => undefined, (e) => console.warn("[list-cache] rebuild", key, e)));
      return { items, complete: false, refreshing: true };
    }
    return { ...(await rebuild()), refreshing: false };
  };
}
