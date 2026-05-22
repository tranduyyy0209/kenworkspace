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

/** First clause/sentence gloss for context MC (correct answer + pool distractors). */
export function cardContextGloss(card: Flashcard): string {
  const def = plainText(card.definition ?? "");
  const first =
    def.split(/[.;!?]/).find((part) => part.trim().length > 8)?.trim() ?? def;
  return sanitizeMcOptionLabel(trimContextOptionLabel(first));
}

export function formatContextOptionLabel(raw: string): string {
  const plain = plainText(raw);
  const first =
    plain.split(/[.;!?]/).find((part) => part.trim().length > 8)?.trim() ??
    plain;
  return sanitizeMcOptionLabel(trimContextOptionLabel(first));
}

export function isValidContextOptionLabel(label: string): boolean {
  const s = label.trim();
  if (s.length < 6 || s.length > CONTEXT_OPTION_MAX_CHARS + 20) return false;
  if (/…/.test(s)) return false;
  if (/\.\.\.\s*$/.test(s)) return false;
  const words = s.split(/\s+/).filter(Boolean).length;
  return words >= 2 && words <= CONTEXT_OPTION_MAX_WORDS + 4;
}
