import {
  DOLPHIN_API_BASE,
  DOLPHIN_API_TOKEN_ENV,
} from "@/lib/dolphin/constants";
import {
  extractDolphinProfileNotes,
  fetchDolphinBrowserProfile,
} from "@/lib/dolphin/dolphin-cloud-profile-notes";
import { describeDolphinLocalApiFailure } from "@/lib/dolphin/dolphin-local-session-token";
import { fetchDolphinLocalApiWithSession } from "@/lib/dolphin/local-api-start-profile";
import { dolphinLocalApiV1Base } from "@/lib/dolphin/local-api-origin";
import { isDolphinBuffProfileName } from "@/lib/dolphin/dolphin-profile-role-hints";

const LIST_TIMEOUT_MS = 12_000;
const NOTES_FETCH_CONCURRENCY = 4;

export type DolphinProfileNotesRow = {
  id: string;
  name: string;
  notesContent: string | null;
};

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

function rowToNotesEntry(row: Record<string, unknown>): DolphinProfileNotesRow | null {
  const id = String(row.id ?? row.browserProfileId ?? row.profileId ?? "").trim();
  if (!id) return null;
  const name = String(row.name ?? row.profileName ?? "").trim();
  const notesContent = extractDolphinProfileNotes(row)?.content?.trim() || null;
  return { id, name, notesContent };
}

async function listFromLocalRaw(maxPages: number): Promise<DolphinProfileNotesRow[]> {
  const base = dolphinLocalApiV1Base();
  const seen = new Set<string>();
  const out: DolphinProfileNotesRow[] = [];

  for (let page = 1; page <= maxPages; page++) {
    const url = `${base}/browser_profiles?page=${page}&limit=100`;
    const res = await fetchDolphinLocalApiWithSession(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(LIST_TIMEOUT_MS),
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
      const entry = rowToNotesEntry(row);
      if (!entry || seen.has(entry.id)) continue;
      seen.add(entry.id);
      out.push(entry);
    }
    if (rows.length < 100) break;
  }

  return out;
}

async function listFromCloudRaw(maxPages: number): Promise<DolphinProfileNotesRow[]> {
  const token = process.env[DOLPHIN_API_TOKEN_ENV]?.trim();
  if (!token) {
    throw new Error(
      `${DOLPHIN_API_TOKEN_ENV} is not set — cannot list Dolphin profiles.`,
    );
  }

  const seen = new Set<string>();
  const out: DolphinProfileNotesRow[] = [];

  for (let page = 1; page <= maxPages; page++) {
    const res = await fetch(
      `${DOLPHIN_API_BASE}/browser_profiles?page=${page}&limit=100`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      },
    );
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(
        `Dolphin list profiles failed (HTTP ${res.status}).${body ? ` ${body.slice(0, 300)}` : ""}`,
      );
    }
    const data: unknown = await res.json().catch(() => null);
    const rows = extractDolphinBrowserProfileListObjects(data);
    if (rows.length === 0) break;
    for (const row of rows) {
      const entry = rowToNotesEntry(row);
      if (!entry || seen.has(entry.id)) continue;
      seen.add(entry.id);
      out.push(entry);
    }
    if (rows.length < 100) break;
  }

  return out;
}

async function fillMissingNotesFromProfileFetch(
  rows: DolphinProfileNotesRow[],
): Promise<void> {
  const needFetch = rows.filter(
    (r) => !r.notesContent && isDolphinBuffProfileName(r.name),
  );
  for (let i = 0; i < needFetch.length; i += NOTES_FETCH_CONCURRENCY) {
    const batch = needFetch.slice(i, i + NOTES_FETCH_CONCURRENCY);
    await Promise.all(
      batch.map(async (row) => {
        try {
          const json = await fetchDolphinBrowserProfile(row.id);
          row.notesContent =
            extractDolphinProfileNotes(json)?.content?.trim() || null;
        } catch {
          // Best-effort — profile may be missing or API unavailable.
        }
      }),
    );
  }
}

/** Paginated Anty profile list with Notes when the list API includes them. */
export async function listAllDolphinProfilesWithNotes(params?: {
  maxPages?: number;
}): Promise<DolphinProfileNotesRow[]> {
  const maxPages = params?.maxPages ?? 15;

  let rows: DolphinProfileNotesRow[] = [];
  try {
    rows = await listFromLocalRaw(maxPages);
  } catch (localErr) {
    console.warn(
      "[dolphin] Local list with notes failed — trying cloud:",
      localErr instanceof Error ? localErr.message : localErr,
    );
  }

  if (rows.length === 0) {
    rows = await listFromCloudRaw(maxPages);
  }

  await fillMissingNotesFromProfileFetch(rows);

  return rows.sort((a, b) => {
    const byName = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    if (byName !== 0) return byName;
    return a.id.localeCompare(b.id, undefined, { numeric: true });
  });
}
