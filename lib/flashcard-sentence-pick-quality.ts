import {
  optionContainsTargetPhrase,
  quizTargetPhrases,
} from "@/lib/flashcard-sentence-distractors";

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** e.g. "anniversary anniversary" */
export function hasConsecutiveDuplicateWord(sentence: string): boolean {
  return /\b([a-z][a-z'-]*)\s+\1\b/i.test(sentence);
}

/** e.g. "turned over turned over" */
export function hasDuplicateTargetPhrase(
  sentence: string,
  phrases: string[],
): boolean {
  for (const p of phrases) {
    const needle = p.trim();
    if (needle.length < 2) continue;
    const re = new RegExp(`\\b${escapeRegex(needle)}\\b`, "gi");
    const hits = sentence.match(re);
    if ((hits?.length ?? 0) > 1) return true;
  }
  return false;
}

/** e.g. "She to turned over the page" — not "tried to get rid of". */
export function hasStrayInfinitiveBeforeTarget(
  sentence: string,
  phrases: string[],
): boolean {
  for (const p of phrases) {
    const head = p.trim().split(/\s+/)[0];
    if (!head) continue;
    if (
      new RegExp(
        `\\b(?:She|He|They|I|We|It)\\s+to\\s+${escapeRegex(head)}\\b`,
        "i",
      ).test(sentence)
    ) {
      return true;
    }
  }
  return false;
}

/** e.g. "on our to anniversary" */
export function hasBrokenPrepositionBeforeTarget(
  sentence: string,
  phrases: string[],
): boolean {
  for (const p of phrases) {
    const needle = escapeRegex(p.trim());
    if (!needle) continue;
    if (
      new RegExp(
        `\\b(?:on|in|at|for|with|by)\\s+(?:our|my|your|the|a|an)\\s+to\\s+${needle}\\b`,
        "i",
      ).test(sentence)
    ) {
      return true;
    }
  }
  return false;
}

/** Passive misuse: "documents were anniversary" */
export function hasTargetAsBarePredicate(
  sentence: string,
  phrases: string[],
): boolean {
  for (const p of phrases) {
    const needle = escapeRegex(p.trim());
    if (!needle) continue;
    if (
      new RegExp(
        `\\b(?:was|were|is|are|been|being)\\s+${needle}\\b`,
        "i",
      ).test(sentence)
    ) {
      return true;
    }
  }
  return false;
}

/** Generic boilerplate unrelated to the learner example. */
export function hasUnrelatedSentencePickBoilerplate(
  sentence: string,
  referenceCorrect?: string,
): boolean {
  if (/^The documents were\b/i.test(sentence)) {
    if (!referenceCorrect || !/^The documents were\b/i.test(referenceCorrect)) {
      return true;
    }
  }
  return false;
}

export function isPlausibleSentencePickOption(
  label: string,
  phrases: string[],
  referenceCorrect?: string,
): boolean {
  const s = label.replace(/\s+/g, " ").trim();
  if (s.length < 14 || s.length > 240) return false;
  if (!optionContainsTargetPhrase(s, phrases)) return false;
  if (hasConsecutiveDuplicateWord(s)) return false;
  if (hasDuplicateTargetPhrase(s, phrases)) return false;
  if (hasStrayInfinitiveBeforeTarget(s, phrases)) return false;
  if (hasBrokenPrepositionBeforeTarget(s, phrases)) return false;
  if (hasTargetAsBarePredicate(s, phrases)) return false;
  if (hasUnrelatedSentencePickBoilerplate(s, referenceCorrect)) return false;
  return true;
}

export function sentencePickPhrases(
  targetWord: string,
  partOfSpeech?: string,
): string[] {
  return quizTargetPhrases(targetWord, partOfSpeech);
}
