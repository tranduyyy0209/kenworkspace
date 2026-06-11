import {
  type DolphinBrowserProfileRow,
  listDolphinBrowserProfiles,
} from "@/lib/dolphin/dolphin-cloud-list-profiles";

export {
  filterDolphinProfilesByRoleHint,
  formatDolphinProfileOptionLabel,
  isDolphinBuffProfileName,
  isDolphinFarmProfileName,
  isDolphinStudentSideProfileName,
  isDolphinTutorProfileName,
} from "@/lib/dolphin/dolphin-profile-role-hints";

function sortProfileRows(rows: DolphinBrowserProfileRow[]): DolphinBrowserProfileRow[] {
  return [...rows].sort((a, b) => {
    const byName = a.name.localeCompare(b.name, undefined, {
      sensitivity: "base",
    });
    if (byName !== 0) return byName;
    return a.id.localeCompare(b.id, undefined, { numeric: true });
  });
}

async function listAllFromCloud(params?: {
  maxPages?: number;
}): Promise<DolphinBrowserProfileRow[]> {
  const maxPages = params?.maxPages ?? 15;
  const seen = new Set<string>();
  const out: DolphinBrowserProfileRow[] = [];

  for (let page = 1; page <= maxPages; page++) {
    const rows = await listDolphinBrowserProfiles({ page, limit: 100 });
    if (rows.length === 0) break;
    for (const row of rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      out.push(row);
    }
    if (rows.length < 100) break;
  }

  return sortProfileRows(out);
}

/**
 * Paginated fetch of every Anty profile (id + name) via Dolphin **Cloud API**.
 * Local API only supports start/stop — not profile list/CRUD.
 */
export async function listAllDolphinBrowserProfiles(params?: {
  maxPages?: number;
}): Promise<DolphinBrowserProfileRow[]> {
  return listAllFromCloud(params);
}
