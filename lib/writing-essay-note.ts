import type { Highlight } from "@/components/ielts";

export const WRITING_NOTE_SEGMENT_IDS = {
  task1: "writing-task1-note",
  task2: "writing-task2-note",
} as const;

export function appendWritingNoteFromSelection(
  prevText: string,
  selectedWord: string,
  comment: string,
): { text: string; highlightStart: number; highlightEnd: number } | null {
  const word = selectedWord.trim();
  if (!word) return null;
  const prefix = prevText.trim() ? `${prevText}\n` : "";
  const body = comment.trim() ? `${comment.trim()} ` : "";
  const highlightStart = prefix.length + body.length;
  const highlightEnd = highlightStart + word.length;
  return {
    text: prefix + body + word,
    highlightStart,
    highlightEnd,
  };
}

/** Keep violet marks aligned when the user edits free-form note text. */
export function remapNoteHighlights(
  highlights: Highlight[],
  segmentId: string,
  prevText: string,
  nextText: string,
): Highlight[] {
  if (prevText === nextText) return highlights;
  const out: Highlight[] = [];
  for (const h of highlights) {
    if (h.segmentId !== segmentId) {
      out.push(h);
      continue;
    }
    const snippet = prevText.slice(h.start, h.end);
    if (!snippet) continue;
    const near = Math.max(0, h.start - 24);
    let idx = nextText.indexOf(snippet, near);
    if (idx < 0) idx = nextText.indexOf(snippet);
    if (idx < 0) continue;
    out.push({ ...h, start: idx, end: idx + snippet.length });
  }
  return out;
}
