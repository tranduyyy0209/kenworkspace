/** Words saved to flashcards while watching (localStorage, per media). */

export type WatchPartySavedWord = {
  word: string;
  example: string;
  savedAt: string;
};

const PREFIX = "ken_watch_words_v1_";

export function watchPartyMediaStorageKey(
  youtubeId: string | null,
  stableUrl: string | null,
  roomDisplayName: string,
): string {
  const yt = youtubeId?.trim();
  if (yt) return `yt:${yt}`;
  const url = stableUrl?.trim();
  if (url && !url.startsWith("blob:")) return `url:${url}`;
  const room = roomDisplayName.trim() || "default";
  return `room:${room}`;
}

function storageKey(mediaKey: string): string {
  return `${PREFIX}${mediaKey}`;
}

export function formatWatchMediaTimestamp(sec: number): string {
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h > 0) {
    return `${h}:${String(m % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

export function exampleWithWatchTimestamp(sec: number, sentence: string): string {
  return `[${formatWatchMediaTimestamp(sec)}] ${sentence.trim()}`;
}

export function loadWatchPartyWords(mediaKey: string): WatchPartySavedWord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(storageKey(mediaKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WatchPartySavedWord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendWatchPartyWord(
  mediaKey: string,
  word: string,
  example: string,
): WatchPartySavedWord[] {
  if (typeof window === "undefined") return [];
  const trimmed = word.trim();
  if (!trimmed) return loadWatchPartyWords(mediaKey);

  const prev = loadWatchPartyWords(mediaKey);
  const norm = trimmed.toLowerCase();
  if (prev.some((w) => w.word.toLowerCase() === norm)) return prev;

  const next: WatchPartySavedWord[] = [
    {
      word: trimmed,
      example: example.trim(),
      savedAt: new Date().toISOString(),
    },
    ...prev,
  ].slice(0, 200);

  try {
    localStorage.setItem(storageKey(mediaKey), JSON.stringify(next));
  } catch {
    /* ignore quota */
  }
  return next;
}
