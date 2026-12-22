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

function readLocalPracticeSectionKeys(kind: IeltsExamKind): Set<string> {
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
