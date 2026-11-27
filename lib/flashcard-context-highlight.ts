import { sanitizeQuizDisplayText } from "@/lib/flashcard-quiz-text-sanitize";

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Strip markdown emphasis markers — UI highlights with [brackets], not **. */
export function stripMarkdownEmphasis(s: string): string {
  return s
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1");
}

/** Clean AI / HTML example text for quiz display. */
export function normalizeQuizSentence(s: string): string {
  return sanitizeQuizDisplayText(stripMarkdownEmphasis(s))
    .replace(/\[|\]/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([(\[])\s+/g, "$1")
    .replace(/\s+([)\]])/g, "$1")
    .replace(/^-\s*/, "")
    .trim();
}

function expandToWordToken(
  plain: string,
  idx: number,
  matchLen: number,
): { start: number; end: number; text: string } {
  let start = idx;
  let end = idx + matchLen;
  while (start > 0 && /[\p{L}\p{N}'-]/u.test(plain[start - 1]!)) start -= 1;
  while (end < plain.length && /[\p{L}\p{N}'-]/u.test(plain[end]!)) end += 1;
  const text = plain.slice(start, end);
  if (!text) return { start: idx, end: idx + matchLen, text: plain.slice(idx, idx + matchLen) };
  return { start, end, text };
}

/**
 * Find the span in `sentence` to highlight — prefers whole words and inflected
 * forms (e.g. highlight "conserve" → "conserved" in the sentence).
 */
export function resolveHighlightSpan(
  sentence: string,
  highlight: string,
  lemmaHint?: string,
): { start: number; end: number; text: string } | null {
  const plain = normalizeQuizSentence(sentence);
  const h = highlight.trim();
  if (!plain || !h) return null;

  const wordRe = new RegExp(`\\b(${escapeRegex(h)})\\b`, "iu");
  const exact = wordRe.exec(plain);
  if (exact) {
    return finalizeHighlightSpan(
      plain,
      {
        start: exact.index,
        end: exact.index + exact[0].length,
        text: exact[0],
      },
      lemmaHint,
    );
  }

  const idx = plain.toLowerCase().indexOf(h.toLowerCase());
  if (idx >= 0) {
    return finalizeHighlightSpan(
      plain,
      expandToWordToken(plain, idx, h.length),
      lemmaHint,
    );
  }

  const stem = (lemmaHint ?? h)
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .trim()
    .split(/\s+/)[0];
  if (stem && stem.length >= 3) {
    // Cover spelling changes before suffixes: dropped silent "e" (conserve ->
    // conserving) and y -> i (worry -> worried). Tried alongside the raw stem.
    const stemVariants = new Set([stem]);
    if (/[a-z]e$/i.test(stem)) stemVariants.add(stem.slice(0, -1));
    if (/[^aeiou]y$/i.test(stem)) stemVariants.add(`${stem.slice(0, -1)}i`);
    const stemRe = new RegExp(
      `\\b(${[...stemVariants].map(escapeRegex).join("|")}[a-z']*)\\b`,
      "iu",
    );
    const stemMatch = stemRe.exec(plain);
    if (stemMatch) {
      return finalizeHighlightSpan(
        plain,
        {
          start: stemMatch.index,
          end: stemMatch.index + stemMatch[0].length,
          text: stemMatch[0],
        },
        lemmaHint,
      );
    }
  }

  return null;
}

/** AI sometimes splits inflections: "conserve d" → "conserved". */
const DETACHED_INFLECTION_SUFFIX =
  /^(d|s|ed|es|ing|ly|er|est|en|ment|tion|ness)$/i;

function mergeDetachedInflectionSuffix(
  plain: string,
  span: { start: number; end: number; text: string },
  lemmaHint?: string,
): { start: number; end: number; text: string } {
  const after = plain.slice(span.end);
  const m = after.match(/^(\s+)([a-z]{1,4})(?=[\s,.;:!?]|$)/i);
  if (!m || !DETACHED_INFLECTION_SUFFIX.test(m[2]!)) return span;

  const merged = span.text + m[2];
  const stem = (lemmaHint ?? span.text)
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .trim()
    .split(/\s+/)[0]
    ?.toLowerCase();
  if (
    stem &&
    stem.length >= 3 &&
    merged.toLowerCase().startsWith(stem) &&
    merged.length > span.text.length
  ) {
    return {
      start: span.start,
      end: span.end + m[0]!.length,
      text: merged,
    };
  }
  return span;
}

function finalizeHighlightSpan(
  plain: string,
  span: { start: number; end: number; text: string },
  lemmaHint?: string,
): { start: number; end: number; text: string } {
  return mergeDetachedInflectionSuffix(plain, span, lemmaHint);
}

/** Canonical highlight string that appears verbatim in the normalized sentence. */
export function alignHighlightToSentence(
  sentence: string,
  highlight: string,
  lemmaHint?: string,
): string {
  const span = resolveHighlightSpan(sentence, highlight, lemmaHint);
  return span?.text ?? highlight.trim();
}

export function bracketHighlightInSentence(
  sentence: string,
  highlight: string,
  lemmaHint?: string,
): string {
  const plain = normalizeQuizSentence(sentence);
  const span = resolveHighlightSpan(plain, highlight, lemmaHint);
  if (!span) return plain;
  return (
    plain.slice(0, span.start) +
    `[${span.text}]` +
    plain.slice(span.end)
  );
}
