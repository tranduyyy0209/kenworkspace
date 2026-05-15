/** Single focus area for contextual diary prompts (local only). */

export type DiaryContextTag =
  | "ielts"
  | "chess"
  | "coding"
  | "career"
  | "relationship";

export const DIARY_CONTEXT_TAGS: DiaryContextTag[] = [
  "ielts",
  "chess",
  "coding",
  "career",
  "relationship",
];

export const DIARY_CONTEXT_TAG_LABELS: Record<DiaryContextTag, string> = {
  ielts: "IELTS",
  chess: "Chess",
  coding: "Coding",
  career: "Career path",
  relationship: "Relationship",
};

const STORAGE_KEY = "diary-context-tag-v1";
const LEGACY_STORAGE_KEY = "diary-context-tags-v1";

function normalizeTag(raw: unknown): DiaryContextTag | null {
  if (raw === "gym") return "career";
  if (typeof raw !== "string") return null;
  return DIARY_CONTEXT_TAGS.includes(raw as DiaryContextTag)
    ? (raw as DiaryContextTag)
    : null;
}

export function getDiaryContextTag(): DiaryContextTag | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const t = normalizeTag(JSON.parse(raw));
      if (t) return t;
    }
    const legacy = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        const t = normalizeTag(parsed[0]);
        if (t) {
          setDiaryContextTag(t);
          return t;
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function setDiaryContextTag(tag: DiaryContextTag | null): void {
  if (typeof window === "undefined") return;
  if (tag == null) {
    window.localStorage.removeItem(STORAGE_KEY);
    return;
  }
  if (!DIARY_CONTEXT_TAGS.includes(tag)) return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tag));
}

/** Select one topic; tap again to clear. Returns the new selection. */
export function selectDiaryContextTag(tag: DiaryContextTag): DiaryContextTag | null {
  const cur = getDiaryContextTag();
  const next = cur === tag ? null : tag;
  setDiaryContextTag(next);
  return next;
}

/** @deprecated Use getDiaryContextTag — kept for prompt picker API */
export function getDiaryContextTags(): DiaryContextTag[] {
  const t = getDiaryContextTag();
  return t ? [t] : [];
}

/** Suggest one tag from recent navigation (session bootstrap). */
export function suggestContextTagFromPath(
  pathname: string,
): DiaryContextTag | null {
  const p = pathname.toLowerCase();
  if (/\/ielts|\/vocab|\/flashcard|\/engoo/.test(p)) return "ielts";
  if (/\/chess/.test(p)) return "chess";
  if (
    /\/study-kit|\/preply|\/portfolio|\/watch|\/livekit|\/meets|\/notes(?!\/diary)/.test(
      p,
    )
  ) {
    return "coding";
  }
  return null;
}
