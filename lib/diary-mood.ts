import { localDateYmd } from "@/lib/diary-note-utils";

export type DiaryMoodId =
  | "great"
  | "good"
  | "okay"
  | "tired"
  | "stressed"
  | "low";

export const DIARY_MOODS: { id: DiaryMoodId; emoji: string }[] = [
  { id: "great", emoji: "😄" },
  { id: "good", emoji: "🙂" },
  { id: "okay", emoji: "😐" },
  { id: "tired", emoji: "😴" },
  { id: "stressed", emoji: "😣" },
  { id: "low", emoji: "😔" },
];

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
