import { getAuthHeaders } from "@/lib/auth-context";
import {
  getVocabAiSpeakGaps,
  type VocabAiEnrichment,
  type VocabAiTutorWord,
} from "@/lib/vocab-ai-tutor-context";

export async function fetchVocabAiEnrichment(
  word: VocabAiTutorWord,
  rawMeaning: string,
  signal?: AbortSignal,
): Promise<VocabAiEnrichment> {
  const gaps = getVocabAiSpeakGaps(word, rawMeaning);
  const needsAi =
    gaps.needsSynonyms ||
    gaps.needsAntonyms ||
    gaps.needsDictionaryExample ||
    gaps.needsVietnameseMeaning;
  if (!needsAi) return {};

  try {
    const res = await fetch("/api/flashcards/enrich-gaps", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
      },
      body: JSON.stringify({
        word: word.lemma,
        partOfSpeech: word.partOfSpeech ?? undefined,
        meaning: rawMeaning,
        readingExample: word.readingExample || undefined,
        needsSynonyms: gaps.needsSynonyms,
        needsAntonyms: gaps.needsAntonyms,
        needsDictionaryExample: gaps.needsDictionaryExample,
        needsVietnameseMeaning: gaps.needsVietnameseMeaning,
      }),
      signal,
    });
    if (!res.ok) return {};
    return (await res.json()) as VocabAiEnrichment;
  } catch {
    return {};
  }
}
