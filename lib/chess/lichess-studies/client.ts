import type {
  StudyCatalogResponse,
  StudyChapterSummary,
} from "./types";
import {
  readCachedChapterPgn,
  writeCachedChapterPgn,
} from "./chapter-pgn-cache";
import {
  readStudyChapters,
  saveStudyChapters,
  type ChapterNavItem,
} from "./study-nav-cache";

export { saveStudyMeta, readStudyMeta, saveStudyChapters, readStudyChapters, toChapterNav } from "./study-nav-cache";
export type { ChapterNavItem } from "./study-nav-cache";

const LICHESS_ORIGIN = "https://lichess.org";

export async function fetchStudyCatalog(): Promise<StudyCatalogResponse> {
  const res = await fetch("/api/chess/studies/catalog");
  if (!res.ok) {
    throw new Error("Could not load study catalog");
  }
  return (await res.json()) as StudyCatalogResponse;
}

export async function fetchStudyChapters(
  studyId: string,
): Promise<{ studyName: string; chapters: StudyChapterSummary[] }> {
  const cached = readStudyChapters(studyId);
  if (cached) return cached;

  const res = await fetch(`/api/chess/studies/${encodeURIComponent(studyId)}/chapters`);
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? "Study not found or not public");
  }
  const data = (await res.json()) as { studyName: string; chapters: StudyChapterSummary[] };
  saveStudyChapters(studyId, data.studyName, data.chapters);
  return data;
}

export async function fetchChapterPgn(studyId: string, chapterId: string): Promise<string> {
  const hit = readCachedChapterPgn(studyId, chapterId);
  if (hit) return hit;

  const res = await fetch(
    `/api/chess/studies/${encodeURIComponent(studyId)}/chapters/${encodeURIComponent(chapterId)}/pgn`,
    { cache: "force-cache" },
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? "Chapter not found");
  }
  const pgn = await res.text();
  writeCachedChapterPgn(studyId, chapterId, pgn);
  return pgn;
}

/** Chapter nav only — session cache, no full study PGN when already visited. */
export async function fetchStudyChapterNav(
  studyId: string,
): Promise<ChapterNavItem[]> {
  const cached = readStudyChapters(studyId);
  if (cached) return cached.chapters.map((c) => ({ id: c.id, name: c.name }));

  const data = await fetchStudyChapters(studyId);
  return data.chapters.map((c) => ({ id: c.id, name: c.name }));
}

export function lichessStudyUrl(studyId: string, chapterId?: string): string {
  return chapterId
    ? `${LICHESS_ORIGIN}/study/${studyId}/${chapterId}`
    : `${LICHESS_ORIGIN}/study/${studyId}`;
}
