import { splitDiaryPromptBlock } from "@/lib/diary-body-block";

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
