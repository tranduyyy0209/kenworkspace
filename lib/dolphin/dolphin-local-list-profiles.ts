import {
  type DolphinBrowserProfileRow,
  extractDolphinBrowserProfileRows,
} from "@/lib/dolphin/dolphin-cloud-list-profiles";
import {
  describeDolphinLocalApiFailure,
  isDolphinLocalApiFeatureDisabledResponse,
  markDolphinLocalApiListDisabled,
} from "@/lib/dolphin/dolphin-local-session-token";
import { fetchDolphinLocalApiWithSession } from "@/lib/dolphin/local-api-start-profile";
import { dolphinLocalApiV1Base } from "@/lib/dolphin/local-api-origin";

const LOCAL_LIST_TIMEOUT_MS = 12_000;

function extractDolphinBrowserProfileListObjects(
  data: unknown,
): Record<string, unknown>[] {
  const rows = Array.isArray(data)
    ? data
    : data && typeof data === "object"
      ? ((data as Record<string, unknown>).data ??
        (data as Record<string, unknown>).browserProfiles ??
        (data as Record<string, unknown>).browser_profiles)
      : null;
  if (!Array.isArray(rows)) return [];
  const out: Record<string, unknown>[] = [];
  for (const row of rows) {
    if (row && typeof row === "object") out.push(row as Record<string, unknown>);
  }
  return out;
}

function profileIdFromListRow(row: Record<string, unknown>): string {
  return String(row.id ?? row.browserProfileId ?? row.profileId ?? "").trim();
}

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
      if (isDolphinLocalApiFeatureDisabledResponse(res.status, body)) {
        markDolphinLocalApiListDisabled();
      }
      throw new Error(
        `Dolphin Local API list failed (HTTP ${res.status}). ${describeDolphinLocalApiFailure(res.status, body)}`,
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

/** Full profile row from Local API list (includes Notes when Anty returns them). */
export async function findDolphinBrowserProfileFromLocalList(
  profileId: string,
  params?: { maxPages?: number },
): Promise<unknown | null> {
  const target = profileId.trim();
  if (!target) return null;
  const maxPages = params?.maxPages ?? 15;
  const base = dolphinLocalApiV1Base();

  for (let page = 1; page <= maxPages; page++) {
    const url = `${base}/browser_profiles?page=${page}&limit=100`;
    const res = await fetchDolphinLocalApiWithSession(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(LOCAL_LIST_TIMEOUT_MS),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(
        `Dolphin Local API list failed (HTTP ${res.status}). ${describeDolphinLocalApiFailure(res.status, body)}`,
      );
    }
    const data: unknown = await res.json().catch(() => null);
    const rows = extractDolphinBrowserProfileListObjects(data);
    if (rows.length === 0) break;
    for (const row of rows) {
      if (profileIdFromListRow(row) === target) return row;
    }
    if (rows.length < 100) break;
  }

  return null;
}
