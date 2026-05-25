/** Refuse LLM/ASR boilerplate when the mic clip had little or no real speech. */
export function isBadDiaryDictationResult(
  text: string,
  rawTranscript?: string,
): boolean {
  const t = text.trim();
  if (!t || t.length < 2) return true;

  const lower = t.toLowerCase();
  const boilerplate = [
    "no diary entry",
    "no speech detected",
    "need more context",
    "could you specify",
    "please provide more",
    "as an ai",
    "as a language model",
    "i cannot help",
    "i can't help",
    "i'm sorry, but",
    "i am sorry, but",
  ];
  const looksLikeRefusal = boilerplate.some((p) => lower.includes(p));
  if (!looksLikeRefusal) return false;

  const rawLen = rawTranscript?.trim().length ?? 0;
  return rawLen < 16;
}
