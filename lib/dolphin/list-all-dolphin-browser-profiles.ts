import {
  type DolphinBrowserProfileRow,
  listDolphinBrowserProfiles,
} from "@/lib/dolphin/dolphin-cloud-list-profiles";

/** Paginated fetch of every Anty profile (id + name) from Dolphin Cloud API. */
export async function listAllDolphinBrowserProfiles(params?: {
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

  out.sort((a, b) => {
    const byName = a.name.localeCompare(b.name, undefined, {
      sensitivity: "base",
    });
    if (byName !== 0) return byName;
    return a.id.localeCompare(b.id, undefined, { numeric: true });
  });

  return out;
}

export function filterDolphinProfilesByRoleHint(
  rows: readonly DolphinBrowserProfileRow[],
  hint: "tutor" | "student",
): DolphinBrowserProfileRow[] {
  const name = (r: DolphinBrowserProfileRow) => r.name.trim();
  const isTutor = (r: DolphinBrowserProfileRow) => /^tutor\b/i.test(name(r));
  const isStudent = (r: DolphinBrowserProfileRow) => /^student\b/i.test(name(r));

  if (hint === "tutor") {
    const tutors = rows.filter((r) => isTutor(r));
    return tutors.length > 0 ? tutors : [...rows];
  }

  // Student picker should never show Tutor profiles (even if no Student prefix exists).
  const students = rows.filter((r) => isStudent(r));
  if (students.length > 0) return students;

  const nonTutors = rows.filter((r) => !isTutor(r));
  return nonTutors.length > 0 ? nonTutors : [...rows];
}

export function formatDolphinProfileOptionLabel(row: {
  id: string;
  name: string;
}): string {
  const name = row.name.trim();
  return name ? `${name} (${row.id})` : row.id;
}
