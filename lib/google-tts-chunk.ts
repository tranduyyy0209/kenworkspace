const GOOGLE_TTS_MAX_CHARS = 200;

export function googleTtsChunkText(text: string, maxLen = GOOGLE_TTS_MAX_CHARS): string[] {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxLen) return [trimmed];

  const chunks: string[] = [];
  let remaining = trimmed;
  while (remaining.length > 0) {
    if (remaining.length <= maxLen) {
      chunks.push(remaining);
      break;
    }
    let cut = remaining.lastIndexOf(". ", maxLen);
    if (cut < maxLen * 0.35) cut = remaining.lastIndexOf(", ", maxLen);
    if (cut < maxLen * 0.25) cut = remaining.lastIndexOf(" ", maxLen);
    if (cut < 1) cut = maxLen;
    const piece = remaining.slice(0, cut).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(cut).trim();
  }
  return chunks;
}

export const GOOGLE_TTS_CHUNK_MAX = GOOGLE_TTS_MAX_CHARS;
