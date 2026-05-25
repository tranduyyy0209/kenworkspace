import type { DiaryMoodId } from "@/lib/diary-mood";
import { DIARY_MOODS } from "@/lib/diary-mood";

export type DiaryQuickModeId = "mood";

const MOOD_MARKER = 'data-diary-quick="mood"';

/** Detect mood template already in the entry body. */
export function detectUsedQuickModesFromHtml(html: string): Set<DiaryQuickModeId> {
  const used = new Set<DiaryQuickModeId>();
  if (!html.trim()) return used;

  if (html.includes(MOOD_MARKER) || /<strong>Mood:<\/strong>/i.test(html)) {
    used.add("mood");
  }
  return used;
}

export function diaryQuickModeHtml(
  mode: DiaryQuickModeId,
  moodId?: DiaryMoodId,
): string {
  if (mode !== "mood") return "";
  const emoji = DIARY_MOODS.find((m) => m.id === moodId)?.emoji ?? "🙂";
  return `<div ${MOOD_MARKER}><p><strong>Mood:</strong> ${emoji}<br><strong>Because:</strong> </p></div>`;
}
