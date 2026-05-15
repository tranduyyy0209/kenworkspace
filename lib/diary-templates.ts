import type { DiaryMoodId } from "@/lib/diary-mood";
import { DIARY_MOODS } from "@/lib/diary-mood";

export type DiaryQuickModeId = "bullets" | "oneline" | "mood";

const QUICK_MARKERS: Record<DiaryQuickModeId, string> = {
  bullets: 'data-diary-quick="bullets"',
  oneline: 'data-diary-quick="oneline"',
  mood: 'data-diary-quick="mood"',
};

/** Detect which low-effort templates are already in the entry body. */
export function detectUsedQuickModesFromHtml(html: string): Set<DiaryQuickModeId> {
  const used = new Set<DiaryQuickModeId>();
  if (!html.trim()) return used;

  if (
    html.includes(QUICK_MARKERS.bullets) ||
    /<strong>Today in 3 bullets:<\/strong>/i.test(html)
  ) {
    used.add("bullets");
  }
  if (
    html.includes(QUICK_MARKERS.oneline) ||
    /<strong>Today in one line:<\/strong>/i.test(html)
  ) {
    used.add("oneline");
  }
  if (
    html.includes(QUICK_MARKERS.mood) ||
    /<strong>Mood:<\/strong>/i.test(html)
  ) {
    used.add("mood");
  }
  return used;
}

export function diaryQuickModeHtml(
  mode: DiaryQuickModeId,
  moodId?: DiaryMoodId,
): string {
  switch (mode) {
    case "bullets":
      return `<div ${QUICK_MARKERS.bullets}><p><strong>Today in 3 bullets:</strong></p><ul><li></li><li></li><li></li></ul></div>`;
    case "oneline":
      return `<div ${QUICK_MARKERS.oneline}><p><strong>Today in one line:</strong> </p></div>`;
    case "mood": {
      const emoji =
        DIARY_MOODS.find((m) => m.id === moodId)?.emoji ?? "🙂";
      return `<div ${QUICK_MARKERS.mood}><p><strong>Mood:</strong> ${emoji}<br><strong>Because:</strong> </p></div>`;
    }
    default:
      return "";
  }
}
