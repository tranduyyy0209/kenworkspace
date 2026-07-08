import { composeDiaryBody, splitDiaryPromptBlock } from "@/lib/diary-body-block";
import type { DiaryCheckHighlight } from "@/lib/diary-check-feedback";

const TEMPLATE_LABEL_PATTERNS = [
  /Today in 3 bullets:\s*/gi,
  /Today in one line:\s*/gi,
  /Mood:\s*/gi,
  /Because:\s*/gi,
];

function htmlToPlainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function countWords(text: string): number {
  if (!text.trim()) return 0;
  return text.split(/\s+/).filter(Boolean).length;
}

/** Plain diary body for spell/grammar check (no prompt line or template labels). */
export function diaryHtmlToCheckText(html: string): string {
  const { restHtml } = splitDiaryPromptBlock(html);
  let text = htmlToPlainText(restHtml);
  for (const pattern of TEMPLATE_LABEL_PATTERNS) {
    text = text.replace(pattern, " ");
  }
  return text.replace(/\s+/g, " ").trim();
}

export function diaryCheckWordCount(html: string): number {
  return countWords(diaryHtmlToCheckText(html));
}

/** Minimum words before running AI check. */
export const DIARY_CHECK_MIN_WORDS = 8;

/**
 * Apply quick-fix highlights to the diary body (not the prompt block).
 * Longest snippets first to avoid partial overlaps.
 */
export function applyDiaryCheckHighlights(
  html: string,
  highlights: readonly DiaryCheckHighlight[],
): { html: string; appliedCount: number } {
  const { promptHtml, restHtml } = splitDiaryPromptBlock(html);
  let next = restHtml;
  let appliedCount = 0;
  const sorted = [...highlights].sort(
    (a, b) => b.snippet.length - a.snippet.length,
  );
  for (const { snippet, fix } of sorted) {
    const from = snippet.trim();
    const to = fix.trim();
    if (!from || !to || from === to) continue;
    if (!next.includes(from)) continue;
    next = next.split(from).join(to);
    appliedCount += 1;
  }
  return {
    html: composeDiaryBody({ promptHtml, restHtml: next }),
    appliedCount,
  };
}
