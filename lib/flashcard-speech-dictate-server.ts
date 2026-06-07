import OpenAI from "openai";

const REFINE_MODEL =
  process.env.FLASHCARD_DICTATE_REFINE_MODEL?.trim() ||
  process.env.IELTS_SPEAK_REFINE_MODEL?.trim() ||
  process.env.OPENAI_MODEL?.trim() ||
  "gpt-4.1-mini";

export function flashcardDictateWhisperPrompt(targetWord?: string): string {
  const word = targetWord?.trim();
  if (word) {
    return `English vocabulary practice. The learner speaks one sentence using "${word}". Numbers, ages, slashes, and proper nouns should be transcribed accurately.`;
  }
  return "English vocabulary practice. The learner speaks one example sentence aloud.";
}

export async function refineFlashcardDictateTranscript(
  openai: OpenAI,
  raw: string,
  targetWord?: string,
): Promise<string> {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (process.env.FLASHCARD_DICTATE_SKIP_REFINE === "1") return trimmed;

  const wordHint = targetWord?.trim()
    ? `They are practicing the word or phrase "${targetWord.trim()}".`
    : "";

  const completion = await openai.chat.completions.create({
    model: REFINE_MODEL,
    temperature: 0.12,
    max_tokens: 800,
    messages: [
      {
        role: "system",
        content: `You fix automatic speech-to-text for an English vocabulary exercise. The learner spoke ONE sentence aloud in English.
${wordHint}

=== MUST FOLLOW ===
1) FIDELITY: Keep their ideas, order, and rough length. Do NOT add sentences, phrases, or opinions they did not say (e.g. do not append random endings).

2) FIX ASR MISTAKES: Correct clear mishearings — wrong homophones, merged/split words, garbled numbers/ages (e.g. "pupil H 75" → "people aged 75"), missing punctuation around slashes.

3) LIGHT POLISH ONLY: Remove obvious filler (um, uh) and duplicated stutters. Add light punctuation. Do not upgrade vocabulary or rewrite grammar beyond fixing clear errors.

Output: English only. One sentence or short passage as they spoke it. No quotes, no preamble.`,
      },
      {
        role: "user",
        content: `Noisy transcript:\n\n${trimmed}`,
      },
    ],
  });

  const out = completion.choices[0]?.message?.content?.trim();
  return out && out.length > 0 ? out : trimmed;
}
