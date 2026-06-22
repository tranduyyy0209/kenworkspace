import type { StudyChapterSummary } from "./types";

const CHAPTERS_KEY = "ken_chess_study_chapters_v1";
const META_KEY = "ken_chess_study_meta_v1";
const TTL_MS = 60 * 60 * 1000;

type ChaptersEntry = {
  at: number;
  studyId: string;
  studyName: string;
  chapters: StudyChapterSummary[];
};

type MetaEntry = { at: number; studyId: string; name: string; author?: string };

function readJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // quota — ignore
  }
}

export function saveStudyMeta(studyId: string, name: string, author?: string): void {
  const all = readJson<Record<string, MetaEntry>>(META_KEY) ?? {};
  all[studyId] = { at: Date.now(), studyId, name, author };
  writeJson(META_KEY, all);
}

export function readStudyMeta(studyId: string): { name: string; author?: string } | null {
  const all = readJson<Record<string, MetaEntry>>(META_KEY);
  const entry = all?.[studyId];
  if (!entry || Date.now() - entry.at > TTL_MS) return null;
  return { name: entry.name, author: entry.author };
}

export function saveStudyChapters(
  studyId: string,
  studyName: string,
  chapters: StudyChapterSummary[],
): void {
  const all = readJson<Record<string, ChaptersEntry>>(CHAPTERS_KEY) ?? {};
  all[studyId] = { at: Date.now(), studyId, studyName, chapters };
  writeJson(CHAPTERS_KEY, all);
}

export function readStudyChapters(
  studyId: string,
): { studyName: string; chapters: StudyChapterSummary[] } | null {
  const all = readJson<Record<string, ChaptersEntry>>(CHAPTERS_KEY);
  const entry = all?.[studyId];
  if (!entry || Date.now() - entry.at > TTL_MS) return null;
  return { studyName: entry.studyName, chapters: entry.chapters };
}

export type ChapterNavItem = { id: string; name: string };

export function toChapterNav(chapters: StudyChapterSummary[]): ChapterNavItem[] {
  return chapters.map((c) => ({ id: c.id, name: c.name }));
}
