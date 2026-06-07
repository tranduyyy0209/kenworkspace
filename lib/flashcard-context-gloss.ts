import type { Flashcard } from "@/lib/flashcard-storage";
import { sanitizeMcOptionLabel } from "@/lib/flashcard-display";

/** Context MC options: full readable gloss (UI wraps); never mid-word ellipsis. */
export const CONTEXT_OPTION_MAX_CHARS = 280;
export const CONTEXT_OPTION_MAX_WORDS = 18;

function plainText(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/** Trim at word boundary — no trailing "…". */
export function trimContextOptionLabel(
  text: string,
  maxChars = CONTEXT_OPTION_MAX_CHARS,
  maxWords = CONTEXT_OPTION_MAX_WORDS,
): string {
  let s = text
    .replace(/…/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return s;

  const words = s.split(/\s+/).filter(Boolean);
  if (words.length > maxWords) {
    s = words.slice(0, maxWords).join(" ");
  }
  if (s.length > maxChars) {
    s = s.slice(0, maxChars).replace(/\s+\S*$/, "").trim();
  }
  return s;
}

/** Context MC: short English paraphrase only (no card definition dump). */
export const CONTEXT_QUIZ_OPTION_MAX_WORDS = 14;

export function formatContextQuizOptionLabel(raw: string): string {
  const plain = plainText(raw);
  const english = plain
    .split(/[.;!?]/)
    .find((part) => part.trim().length > 8 && !/[\u0100-\u1EF9]/i.test(part))
    ?.trim() ?? plain;
  return sanitizeMcOptionLabel(
    trimContextOptionLabel(
      english,
      CONTEXT_OPTION_MAX_CHARS,
      CONTEXT_QUIZ_OPTION_MAX_WORDS,
    ),
  );
}

/** First clause/sentence gloss for context MC (correct answer + pool distractors). */
export function cardContextGloss(card: Flashcard): string {
  return formatContextQuizOptionLabel(card.definition ?? "");
}

export function formatContextOptionLabel(raw: string): string {
  return formatContextQuizOptionLabel(raw);
}

export function isValidContextOptionLabel(label: string): boolean {
  const s = label.trim();
  if (s.length < 6 || s.length > CONTEXT_OPTION_MAX_CHARS + 20) return false;
  if (/[\u0100-\u1EF9]/i.test(s)) return false;
  if (/…/.test(s)) return false;
  if (/\.\.\.\s*$/.test(s)) return false;
  const words = s.split(/\s+/).filter(Boolean).length;
  return words >= 2 && words <= CONTEXT_OPTION_MAX_WORDS + 4;
}
