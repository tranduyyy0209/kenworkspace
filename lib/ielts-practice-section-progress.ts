import type { IeltsExamKind } from "@/lib/ielts-exam-local-draft";

const STORAGE_KEYS: Record<IeltsExamKind, string> = {
  reading: "kfc_ielts_reading_practice_sections_done",
  listening: "kfc_ielts_listening_practice_sections_done",
};

function readRawKeys(kind: IeltsExamKind): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEYS[kind]);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((k): k is string => typeof k === "string" && k.length > 0);
  } catch {
    return [];
  }
}

export function readLocalPracticeSectionKeys(kind: IeltsExamKind): Set<string> {
  return new Set(readRawKeys(kind));
}

export function markLocalPracticeSectionComplete(
  kind: IeltsExamKind,
  sectionKey: string,
): void {
  if (typeof window === "undefined" || !sectionKey.trim()) return;
  const keys = readLocalPracticeSectionKeys(kind);
  if (keys.has(sectionKey)) return;
  keys.add(sectionKey);
  try {
    localStorage.setItem(STORAGE_KEYS[kind], JSON.stringify([...keys]));
  } catch {
    /* quota or private mode */
  }
}

export function buildCompletedByTestFromSectionKeys(
  keys: Iterable<string>,
): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const sectionKey of keys) {
    const [setId, testId] = sectionKey.split("|");
    if (!setId || !testId) continue;
    const testKey = `${setId}:${testId}`;
    let set = map.get(testKey);
    if (!set) {
      set = new Set<string>();
      map.set(testKey, set);
    }
    set.add(sectionKey);
  }
  return map;
}

export function mergeCompletedByTestMaps(
  remote: Map<string, Set<string>>,
  local: Map<string, Set<string>>,
): Map<string, Set<string>> {
  const merged = new Map<string, Set<string>>();
  for (const [testKey, keys] of remote) {
    merged.set(testKey, new Set(keys));
  }
  for (const [testKey, keys] of local) {
    const existing = merged.get(testKey);
    if (existing) {
      for (const key of keys) existing.add(key);
    } else {
      merged.set(testKey, new Set(keys));
    }
  }
  return merged;
}

export function rowsToCompletedByTest(
  rows: Array<{ setId: string; testId: string; completedSectionKeys?: string[] }>,
): Map<string, Set<string>> {
  const keys: string[] = [];
  for (const row of rows) {
    if (Array.isArray(row.completedSectionKeys)) {
      keys.push(...row.completedSectionKeys);
    }
  }
  return buildCompletedByTestFromSectionKeys(keys);
}
