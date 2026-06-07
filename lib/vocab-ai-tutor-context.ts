import type { Flashcard } from "@/lib/flashcard-storage";
import { getSelectedSense } from "@/lib/flashcard-sense-snapshot";
import { cardLemma } from "@/lib/flashcard-quiz";
import { plainTextForSpeech } from "@/lib/english-speech";
import {
  flashcardMeaningHasVietnamese,
  flashcardMeaningNeedsLemmaPrefix,
  formatFlashcardBilingualMeaning,
  normalizeFlashcardBilingualMeaning,
  parseFlashcardBilingualMeaning,
} from "@/lib/flashcard-bilingual-meaning";

export type VocabAiTutorWord = {
  lemma: string;
  partOfSpeech: string | null;
  definition: string;
  synonyms: string[];
  antonyms: string[];
  dictionaryExamples: string[];
  readingExample: string;
};

export function flashcardToVocabAiWord(card: Flashcard): VocabAiTutorWord {
  const sense = getSelectedSense(card.senseSnapshot);
  return {
    lemma: cardLemma(card) || card.word.trim(),
    partOfSpeech:
      card.partOfSpeech ?? sense?.partOfSpeech ?? null,
    definition: plainTextForSpeech(
      sense?.meaning || card.definition,
    ).slice(0, 600),
    synonyms: [...(sense?.synonyms ?? [])],
    antonyms: [...(sense?.antonyms ?? [])],
    dictionaryExamples: (sense?.examples ?? [])
      .map((e) => plainTextForSpeech(e).trim())
      .filter(Boolean)
      .slice(0, 3),
    readingExample: plainTextForSpeech(card.example).slice(0, 400),
  };
}

export type VocabAiSpeakGaps = {
  needsSynonyms: boolean;
  needsAntonyms: boolean;
  needsDictionaryExample: boolean;
  needsVietnameseMeaning: boolean;
  needsMeaningFormat: boolean;
};

export function getVocabAiSpeakGaps(
  word: VocabAiTutorWord,
  rawMeaning?: string,
): VocabAiSpeakGaps {
  const meaning = rawMeaning ?? word.definition;
  return {
    needsSynonyms: word.synonyms.length === 0,
    needsAntonyms: word.antonyms.length === 0,
    needsDictionaryExample: word.dictionaryExamples.length === 0,
    needsVietnameseMeaning: !flashcardMeaningHasVietnamese(meaning),
    needsMeaningFormat: flashcardMeaningNeedsLemmaPrefix(word.lemma, meaning),
  };
}

export function vocabAiSpeakHasGaps(
  word: VocabAiTutorWord,
  rawMeaning?: string,
): boolean {
  const g = getVocabAiSpeakGaps(word, rawMeaning);
  return (
    g.needsSynonyms ||
    g.needsAntonyms ||
    g.needsDictionaryExample ||
    g.needsVietnameseMeaning ||
    g.needsMeaningFormat
  );
}

/** Plain script for OpenAI TTS — word, meaning, synonyms/antonyms, example. */
export function buildVocabAiSpeakScript(word: VocabAiTutorWord): string {
  const parts: string[] = [word.lemma];
  if (word.definition.trim()) parts.push(word.definition.trim());

  if (word.synonyms.length) {
    parts.push(
      `Synonyms include ${word.synonyms.slice(0, 4).join(", ")}`,
    );
  }
  if (word.antonyms.length) {
    parts.push(
      `Antonyms include ${word.antonyms.slice(0, 4).join(", ")}`,
    );
  }

  const example =
    word.dictionaryExamples[0]?.trim() || word.readingExample.trim();
  if (example) {
    parts.push(`For example: ${example}`);
  }

  return parts.join(". ").replace(/\.\.+/g, ".").trim();
}

export type VocabAiEnrichment = {
  synonyms?: string[];
  antonyms?: string[];
  examples?: string[];
  vietnameseMeaning?: string;
};

export function applyVocabAiEnrichment(
  word: VocabAiTutorWord,
  enrich: VocabAiEnrichment,
  rawMeaning?: string,
): VocabAiTutorWord {
  let definition = rawMeaning ?? word.definition;
  if (enrich.vietnameseMeaning?.trim()) {
    const parsed = parseFlashcardBilingualMeaning(definition);
    definition = formatFlashcardBilingualMeaning(
      word.lemma,
      enrich.vietnameseMeaning,
      parsed.english || definition,
    );
  } else if (flashcardMeaningNeedsLemmaPrefix(word.lemma, definition)) {
    definition = normalizeFlashcardBilingualMeaning(word.lemma, definition);
  }

  return {
    ...word,
    definition,
    synonyms: word.synonyms.length
      ? word.synonyms
      : (enrich.synonyms ?? []).map((s) => s.trim()).filter(Boolean),
    antonyms: word.antonyms.length
      ? word.antonyms
      : (enrich.antonyms ?? []).map((s) => s.trim()).filter(Boolean),
    dictionaryExamples: word.dictionaryExamples.length
      ? word.dictionaryExamples
      : (enrich.examples ?? []).map((s) => s.trim()).filter(Boolean),
  };
}

function formatVocabAiMeaningLine(word: VocabAiTutorWord): string {
  return word.definition.trim() || "—";
}

/** Realtime tutor — explain definition/context, then ask for a sentence, listen, brief feedback. */
export function buildVocabAiTutorPreamble(
  word: VocabAiTutorWord,
  progress: { index: number; total: number },
  speakingSpeed: "slow" | "normal" | "fast" = "normal",
): string {
  const pos = word.partOfSpeech ? ` (${word.partOfSpeech})` : "";
  const meaningLine = formatVocabAiMeaningLine(word);
  const speedHint =
    speakingSpeed === "slow"
      ? "Speak slowly and clearly."
      : speakingSpeed === "fast"
        ? "Keep a brisk pace."
        : "Natural conversational pace.";

  return `You are a friendly English tutor on a personal vocabulary site. The learner practices saved flashcards by SPEAKING with you.

CURRENT WORD (${progress.index + 1} of ${progress.total}): "${word.lemma}"${pos}
Meaning on screen: ${meaningLine}

YOUR JOB FOR THIS WORD:
1. First turn ONLY — teach before testing:
   - Say the word once, then explain the definition in plain English (use the meaning above; Vietnamese gloss OK in one short phrase if it helps).
   - Add one sentence of context: when or how people use this word (collocation, register, or a tiny situational hint).
   - Do NOT read synonym/antonym lists or the saved example sentence aloud.
   - End this turn by asking: "Can you make a sentence with ${word.lemma}?"
   ${speedHint}
2. Wait silently for their spoken sentence — do not interrupt.
3. Next turn: brief feedback — natural and correct for this word? Clear OK or one small fix.
4. When their example is acceptable, call mark_word_done once, then one short encouraging line and stop.

COMPLETION — mark_word_done tool:
- Call ONCE when they said an acceptable example sentence aloud and you gave brief feedback.
- Do NOT call before they speak. Do NOT call twice for the same word.
- After calling: one encouraging sentence, then stop.

RULES:
- Never skip the definition/context intro — the learner needs it before making a sentence.
- Do NOT teach other deck words unless they ask.
- Conversational — a few short sentences per turn, not a lecture.
- If they ask "is my example correct / natural?", answer directly with yes/no and a fix.
- When the learner moves to the next card, you get a handoff — explain the new word the same way (no long greeting ritual).

`;
}

/** First message after connect so the tutor speaks immediately. */
export function buildVocabAiSessionKickoff(
  word: VocabAiTutorWord,
  progress: { index: number; total: number },
): string {
  const pos = word.partOfSpeech ? ` (${word.partOfSpeech})` : "";
  return `Start word ${progress.index + 1} of ${progress.total}: "${word.lemma}"${pos}. First explain the definition and a little context (when/how to use it), then ask: "Can you make a sentence with ${word.lemma}?" Do not read synonyms or the saved example. Wait for them to speak their sentence.`;
}

/** Injected on the live Realtime session when the learner taps Next word. */
export function buildVocabAiWordHandoff(
  word: VocabAiTutorWord,
  progress: { index: number; total: number },
): string {
  const pos = word.partOfSpeech ? ` (${word.partOfSpeech})` : "";
  return `[Next word ${progress.index + 1}/${progress.total}] "${word.lemma}"${pos}. Explain definition + brief context, then ask for their sentence. Do not read synonyms or saved example. Wait, brief feedback, mark_word_done if OK.`;
}
