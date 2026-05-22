import { flashcardSurfaceLemma } from "@/lib/flashcard-display";
import { isPlausibleSentencePickOption } from "@/lib/flashcard-sentence-pick-quality";

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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

/**
 * Wrong sentences that still include the target phrase (misuse / wrong grammar),
 * so the quiz cannot be solved by spotting the only matching word.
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
  const inSentence = surface.toLowerCase();

  const correct = correctEx.trim();
  const wrongs: string[] = [];
  const reLemma = new RegExp(
    `\\b(${phrases.map(escapeRegex).join("|")})\\b`,
    "i",
  );

  if (/\bget\s+rid\s+of\b/i.test(surface)) {
    wrongs.push(
      `The documents were get rid of in the archive for several years.`,
    );
    wrongs.push(`She tried getting rid for the meeting notes before the manager arrived.`);
    wrongs.push(
      correct.replace(/\bget\s+rid\s+of\b/gi, "get rid"),
    );
  } else if (/\bmissing out on\b/i.test(correct)) {
    wrongs.push(correct.replace(/\bmissing out on\b/gi, "missing out"));
    wrongs.push(
      correct.replace(/\bmissing out on\b/gi, "missing out on the"),
    );
  } else {
    wrongs.push(correct.replace(reLemma, `to ${inSentence}`));
    wrongs.push(
      `The documents were ${inSentence} in the archive for several years.`,
    );
    wrongs.push(
      correct.replace(reLemma, `${inSentence} ${inSentence}`),
    );
  }

  const unique = [...new Set(wrongs.map((s) => s.replace(/\s+/g, " ").trim()))];
  return unique
    .filter(
      (s) =>
        s.length >= 12 &&
        s.toLowerCase() !== correct.toLowerCase() &&
        optionContainsTargetPhrase(s, phrases) &&
        isPlausibleSentencePickOption(s, phrases),
    )
    .slice(0, count);
}
