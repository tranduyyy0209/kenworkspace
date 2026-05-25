import { localDateYmd } from "@/lib/diary-note-utils";
import type { TranslationKey } from "@/lib/i18n";

export type DiaryMoodId =
  | "great"
  | "good"
  | "okay"
  | "tired"
  | "stressed"
  | "low";

/** Richer glyphs that match macOS Apple Color Emoji (less flat than 🙂😐). */
export const DIARY_MOODS: {
  id: DiaryMoodId;
  emoji: string;
  labelKey: TranslationKey;
}[] = [
  { id: "great", emoji: "😁", labelKey: "notesDiaryMoodGreat" },
  { id: "good", emoji: "😊", labelKey: "notesDiaryMoodGood" },
  { id: "okay", emoji: "🫤", labelKey: "notesDiaryMoodOkay" },
  { id: "tired", emoji: "🥱", labelKey: "notesDiaryMoodTired" },
  { id: "stressed", emoji: "😩", labelKey: "notesDiaryMoodStressed" },
  { id: "low", emoji: "😢", labelKey: "notesDiaryMoodLow" },
];

export const DIARY_MOOD_EMOJI: Record<DiaryMoodId, string> = Object.fromEntries(
  DIARY_MOODS.map((m) => [m.id, m.emoji]),
) as Record<DiaryMoodId, string>;

const DIARY_MOOD_EMOJI_FONT =
  '[font-family:"Apple_Color_Emoji","Segoe_UI_Emoji","Noto_Color_Emoji",sans-serif]';

/** Native color emoji — keep small so toolbar/header stay balanced. */
export function diaryMoodEmojiClass(
  size: "toolbar" | "picker" | "sm" = "picker",
): string {
  const sizeClass =
    size === "toolbar"
      ? "text-[15px] leading-none"
      : size === "sm"
        ? "text-[12px] leading-none"
        : "text-[1.125rem] leading-none";
  return `${sizeClass} ${DIARY_MOOD_EMOJI_FONT}`;
}

const STORAGE_KEY = "diary-moods-v1";

type MoodMap = Record<string, DiaryMoodId>;

function readMap(): MoodMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as MoodMap;
  } catch {
    return {};
  }
}

function writeMap(map: MoodMap): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
}

export function setDiaryMood(ymd: string, mood: DiaryMoodId): void {
  const map = readMap();
  map[ymd] = mood;
  writeMap(map);
}

export function getDiaryMood(ymd: string): DiaryMoodId | null {
  return readMap()[ymd] ?? null;
}

export function getDiaryMoodsLastDays(
  days: number,
  anchor = new Date(),
): { ymd: string; mood: DiaryMoodId | null }[] {
  const map = readMap();
  const out: { ymd: string; mood: DiaryMoodId | null }[] = [];
  const d = new Date(anchor);
  for (let i = days - 1; i >= 0; i--) {
    const cur = new Date(d);
    cur.setDate(cur.getDate() - i);
    const ymd = localDateYmd(cur);
    out.push({ ymd, mood: map[ymd] ?? null });
  }
  return out;
}
