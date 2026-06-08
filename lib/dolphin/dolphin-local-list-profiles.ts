import {
  type DolphinBrowserProfileRow,
  extractDolphinBrowserProfileRows,
} from "@/lib/dolphin/dolphin-cloud-list-profiles";
import { fetchDolphinLocalApiWithSession } from "@/lib/dolphin/local-api-start-profile";
import { dolphinLocalApiV1Base } from "@/lib/dolphin/local-api-origin";

const LOCAL_LIST_TIMEOUT_MS = 12_000;

/** Paginated profile list from Dolphin Anty Local API (desktop app). */
export async function listDolphinBrowserProfilesFromLocalApi(params?: {
  maxPages?: number;
}): Promise<DolphinBrowserProfileRow[]> {
  const maxPages = params?.maxPages ?? 15;
  const base = dolphinLocalApiV1Base();
  const seen = new Set<string>();
  const out: DolphinBrowserProfileRow[] = [];

  for (let page = 1; page <= maxPages; page++) {
    const url = `${base}/browser_profiles?page=${page}&limit=100`;
    const res = await fetchDolphinLocalApiWithSession(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(LOCAL_LIST_TIMEOUT_MS),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(
        `Dolphin Local API list failed (HTTP ${res.status}).${body ? ` ${body.slice(0, 200)}` : ""}`,
      );
    }
    const data: unknown = await res.json().catch(() => null);
    const rows = extractDolphinBrowserProfileRows(data);
    if (rows.length === 0) break;
    for (const row of rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      out.push(row);
    }
    if (rows.length < 100) break;
  }

  return out;
}
