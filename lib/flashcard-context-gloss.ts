import type { Flashcard } from "@/lib/flashcard-storage";
import { sanitizeMcOptionLabel } from "@/lib/flashcard-display";
import {
  sanitizeQuizDisplayText,
  trimDanglingQuizFragment,
  quizTextHasIpa,
  quizTextHasVietnamese,
  keepEnglishWordsOnly,
  isEnglishOnlyQuizLabel,
} from "@/lib/flashcard-quiz-text-sanitize";
import { flashcardEnglishMeaningOnly } from "@/lib/flashcard-bilingual-meaning";

/** Context MC options: full readable gloss (UI wraps); never mid-word ellipsis. */
export const CONTEXT_OPTION_MAX_CHARS = 280;
export const CONTEXT_OPTION_MAX_WORDS = 22;

function plainText(html: string): string {
  return sanitizeQuizDisplayText(html.replace(/<[^>]+>/g, " "));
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
export const CONTEXT_QUIZ_OPTION_MAX_WORDS = 22;

export function formatContextQuizOptionLabel(raw: string): string {
  const plain = plainText(flashcardEnglishMeaningOnly(raw));
  const english =
    plain
      .split(/[.;!?]/)
      .find(
        (part) =>
          part.trim().length > 8 &&
          !quizTextHasVietnamese(part) &&
          isEnglishOnlyQuizLabel(part.trim()),
      )
      ?.trim() ?? plain;

  let cleaned = trimDanglingQuizFragment(
    sanitizeMcOptionLabel(
      trimContextOptionLabel(
        english,
        CONTEXT_OPTION_MAX_CHARS,
        CONTEXT_QUIZ_OPTION_MAX_WORDS,
      ),
    ),
  );
  cleaned = keepEnglishWordsOnly(cleaned);
  cleaned = cleaned.replace(
    /^[\p{L}]+(?:\s+\([^)]*\))?\s+(?=a\s+(?:type|kind|category|statement|person|place)\b)/iu,
    "",
  );
  if (
    !cleaned ||
    !isEnglishOnlyQuizLabel(cleaned) ||
    quizTextHasVietnamese(cleaned) ||
    quizTextHasIpa(cleaned)
  ) {
    return "";
  }
  return cleaned;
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
  if (!isEnglishOnlyQuizLabel(s)) return false;
  if (quizTextHasVietnamese(s)) return false;
  if (quizTextHasIpa(s)) return false;
  if (/…/.test(s)) return false;
  if (/\.\.\.\s*$/.test(s)) return false;
  if (/\b(?:that|which|who)\s+(?:has|have|had|is|are|was|were)\s*$/i.test(s)) {
    return false;
  }
  const words = s.split(/\s+/).filter(Boolean).length;
  return words >= 2 && words <= CONTEXT_OPTION_MAX_WORDS + 4;
}
