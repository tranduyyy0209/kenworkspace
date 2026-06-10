/** Words saved to flashcards from a YouTube video (this browser, per video). */

export type YoutubeSavedWord = {
  word: string;
  example: string;
  savedAt: string;
};

const PREFIX = "ken_yt_words_v1_";

function key(videoId: string): string {
  return `${PREFIX}${videoId.trim()}`;
}

export function loadYoutubeVideoWords(videoId: string): YoutubeSavedWord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(key(videoId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as YoutubeSavedWord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendYoutubeVideoWord(
  videoId: string,
  word: string,
  example: string,
): YoutubeSavedWord[] {
  if (typeof window === "undefined") return [];
  const trimmed = word.trim();
  if (!trimmed) return loadYoutubeVideoWords(videoId);

  const prev = loadYoutubeVideoWords(videoId);
  const norm = trimmed.toLowerCase();
  if (prev.some((w) => w.word.toLowerCase() === norm)) return prev;

  const next: YoutubeSavedWord[] = [
    {
      word: trimmed,
      example: example.trim(),
      savedAt: new Date().toISOString(),
    },
    ...prev,
  ].slice(0, 200);

  try {
    localStorage.setItem(key(videoId), JSON.stringify(next));
  } catch {
    /* ignore quota */
  }
  return next;
}
