import { flashcardSurfaceLemma } from "@/lib/flashcard-display";
import { isPlausibleSentencePickOption } from "@/lib/flashcard-sentence-pick-quality";

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeSentence(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/** Surface forms that count as “using the target” in a sentence option. */
export function quizTargetPhrases(word: string, partOfSpeech?: string): string[] {
  const surface = flashcardSurfaceLemma(word, partOfSpeech).trim();
  if (!surface) return [];
  const lower = surface.toLowerCase();
  if (lower === surface) return [surface];
  return [surface, lower];
}

export function optionContainsTargetPhrase(
  label: string,
  phrases: string[],
): boolean {
  const lower = label.toLowerCase();
  return phrases.some((p) => {
    const needle = p.toLowerCase();
    return needle.length >= 2 && lower.includes(needle);
  });
}

function dropObjectAfterPhrase(correct: string, phrase: string): string | null {
  const re = new RegExp(
    `(\\b${escapeRegex(phrase)}\\b)\\s+(?:the|a|an|this|that|her|his|my|your|their|its)\\s+[\\w'-]+\\b`,
    "i",
  );
  if (!re.test(correct)) return null;
  return normalizeSentence(correct.replace(re, "$1"));
}

function wrongPrepositionAfterPhrase(
  correct: string,
  phrase: string,
  prep: "on" | "in" | "at",
): string | null {
  if (!phrase.includes(" ")) return null;
  const re = new RegExp(`(\\b${escapeRegex(phrase)}\\b)(\\s+)`, "i");
  if (!re.test(correct)) return null;
  return normalizeSentence(
    correct.replace(re, (_, matched, space) => `${matched} ${prep}${space}`),
  );
}

function postpositiveAdjectiveError(
  correct: string,
  phrase: string,
): string | null {
  if (phrase.includes(" ")) return null;
  const re = new RegExp(`\\b(${escapeRegex(phrase)})\\s+(\\w+)\\b`, "i");
  if (!re.test(correct)) return null;
  return normalizeSentence(correct.replace(re, "$2 $1"));
}

function numberAgreementOnBe(correct: string, phrase: string): string | null {
  void phrase;
  if (
    /\b(?:countries|people|students|teams)\b[^.!?]{0,40}\bremained\b/i.test(
      correct,
    )
  ) {
    return normalizeSentence(correct.replace(/\bremained\b/i, "was"));
  }
  return null;
}

function wrongTrailingParticle(
  correct: string,
  phrase: string,
): string | null {
  if (!/\sof\b/i.test(phrase)) return null;
  const re = new RegExp(`\\b${escapeRegex(phrase)}\\b`, "i");
  if (!re.test(correct)) return null;
  return normalizeSentence(
    correct.replace(re, phrase.replace(/\sof\b/i, " from")),
  );
}

function subjectVerbAgreementError(correct: string, phrase: string): string | null {
  void phrase;
  if (/^She\b/i.test(correct)) {
    return normalizeSentence(correct.replace(/^She\b/i, "They was"));
  }
  if (/^He\b/i.test(correct)) {
    return normalizeSentence(correct.replace(/^He\b/i, "They was"));
  }
  if (/^It\b/i.test(correct)) {
    return normalizeSentence(correct.replace(/^It\b/i, "They were"));
  }
  return null;
}

function progressiveWithPastParticiple(
  correct: string,
  phrase: string,
): string | null {
  const re = new RegExp(
    `\\b((?:She|He|It|They|I|We)\\s+)(${escapeRegex(phrase)}\\b)`,
    "i",
  );
  if (!re.test(correct)) return null;
  return normalizeSentence(
    correct.replace(re, (_, subj, target) => `${subj.trim()} is ${target}`),
  );
}

function breakInfinitiveTail(correct: string, phrase: string): string | null {
  const re = new RegExp(
    `(\\b${escapeRegex(phrase)}\\b[^.!?]{0,96}?\\bto\\s+)([a-z]+)\\b`,
    "i",
  );
  if (!re.test(correct)) return null;
  return normalizeSentence(
    correct.replace(re, (_, before, verb) => `${before}${verb}ed`),
  );
}

function dropRequiredPreposition(
  correct: string,
  phrase: string,
): string | null {
  if (!/\b(?:out|off|up|down|on|over|away|back)\s+of\b/i.test(phrase)) {
    return null;
  }
  return wrongTrailingParticle(correct, phrase);
}

function addExtraPrepositionInPhrase(
  correct: string,
  phrase: string,
): string | null {
  if (!/\b(?:missing out on|get rid of)\b/i.test(phrase)) return null;
  const bloated = phrase.replace(/\bon\b/i, "on the").replace(/\bof\b/i, "of the");
  if (bloated === phrase) return null;
  const re = new RegExp(`\\b${escapeRegex(phrase)}\\b`, "i");
  if (!re.test(correct)) return null;
  return normalizeSentence(correct.replace(re, bloated));
}

function buildPhraseMisuseVariants(
  correct: string,
  phrase: string,
): string[] {
  const re = new RegExp(`\\b${escapeRegex(phrase)}\\b`, "i");
  if (!re.test(correct)) return [];

  const transforms: Array<(correct: string, phrase: string) => string | null> =
    [
      dropObjectAfterPhrase,
      (c, p) => wrongPrepositionAfterPhrase(c, p, "on"),
      (c, p) => wrongPrepositionAfterPhrase(c, p, "in"),
      postpositiveAdjectiveError,
      numberAgreementOnBe,
      subjectVerbAgreementError,
      progressiveWithPastParticiple,
      breakInfinitiveTail,
      wrongTrailingParticle,
      addExtraPrepositionInPhrase,
    ];

  const out: string[] = [];
  for (const transform of transforms) {
    const variant = transform(correct, phrase);
    if (variant) out.push(variant);
  }
  return out;
}

function acceptWrong(
  candidate: string,
  correct: string,
  phrases: string[],
): boolean {
  const s = normalizeSentence(candidate);
  return (
    s.length >= 12 &&
    s.toLowerCase() !== correct.toLowerCase() &&
    optionContainsTargetPhrase(s, phrases) &&
    isPlausibleSentencePickOption(s, phrases, correct)
  );
}

/**
 * Wrong sentences that still include the target phrase (misuse / wrong grammar),
 * derived from the learner example — not generic boilerplate.
 */
export function buildWrongUsageSentences(
  word: string,
  correctEx: string,
  partOfSpeech?: string,
  count = 3,
): string[] {
  const phrases = quizTargetPhrases(word, partOfSpeech);
  const surface = phrases[0];
  if (!surface) return [];

  const correct = normalizeSentence(correctEx);
  const wrongs: string[] = [];

  for (const phrase of phrases) {
    wrongs.push(...buildPhraseMisuseVariants(correct, phrase));
  }

  if (/\bget\s+rid\s+of\b/i.test(surface)) {
    wrongs.push(
      normalizeSentence(
        correct.replace(/\bget\s+rid\s+of\b/gi, "get rid from"),
      ),
    );
    wrongs.push(
      normalizeSentence(
        correct.replace(/\bget\s+rid\s+of\b/gi, "get rid off"),
      ),
    );
  }

  const unique = [...new Set(wrongs.map(normalizeSentence))];
  return unique.filter((s) => acceptWrong(s, correct, phrases)).slice(0, count);
}
