/** Pure helpers — safe to import from client components (no server/env deps). */

export function isDolphinTutorProfileName(profileName: string): boolean {
  return /^tutor\b/i.test(profileName.trim());
}

/** Farm-side Anty profile (referral / signup source). */
export function isDolphinFarmProfileName(profileName: string): boolean {
  return /^farm/i.test(profileName.trim());
}

/** Student-side Anty profile (Buff or explicit Student prefix). */
export function isDolphinBuffProfileName(profileName: string): boolean {
  const n = profileName.trim();
  return /^buff\b/i.test(n) || /^student\b/i.test(n);
}

export function isDolphinStudentSideProfileName(profileName: string): boolean {
  const n = profileName.trim();
  return isDolphinFarmProfileName(n) || isDolphinBuffProfileName(n);
}

export type DolphinProfileRoleRow = {
  id: string;
  name: string;
};

export function filterDolphinProfilesByRoleHint(
  rows: readonly DolphinProfileRoleRow[],
  hint: "tutor" | "student",
): DolphinProfileRoleRow[] {
  if (hint === "tutor") {
    const tutors = rows.filter((r) => isDolphinTutorProfileName(r.name));
    return tutors.length > 0 ? tutors : [...rows];
  }

  // Student: Farm + Buff only — never Tutor or anything else.
  return rows.filter((r) => isDolphinStudentSideProfileName(r.name));
}

export function formatDolphinProfileOptionLabel(row: {
  id: string;
  name: string;
}): string {
  const name = row.name.trim();
  return name ? `${name} (${row.id})` : row.id;
}
