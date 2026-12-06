/**
 * Where each YouTube video was left off, so reopening a clip resumes there
 * instead of from the start. Kept in localStorage, newest 300 videos.
 */
const KEY = "ken_yt_resume_v1";
const MAX_ENTRIES = 300;
/** Closer than this to the end counts as finished: start over next time. */
const END_MARGIN_SEC = 15;
/** Positions this early are not worth resuming. */
const MIN_RESUME_SEC = 5;

type Entry = { t: number; d: number; at: number };

function readAll(): Record<string, Entry> {
  try {
    const raw = localStorage.getItem(KEY);
    const p = raw ? (JSON.parse(raw) as unknown) : null;
    return p && typeof p === "object" ? (p as Record<string, Entry>) : {};
  } catch {
    return {};
  }
}

function writeAll(map: Record<string, Entry>): void {
  try {
    const ids = Object.keys(map);
    if (ids.length > MAX_ENTRIES) {
      ids
        .sort((a, b) => (map[a]!.at ?? 0) - (map[b]!.at ?? 0))
        .slice(0, ids.length - MAX_ENTRIES)
        .forEach((id) => delete map[id]);
    }
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    /* quota or private mode */
  }
}

/** Seconds to resume `videoId` at, or 0 to start from the beginning. */
export function readVideoResume(videoId: string): number {
  const e = readAll()[videoId];
  if (!e || !Number.isFinite(e.t) || e.t < MIN_RESUME_SEC) return 0;
  if (e.d > 0 && e.t > e.d - END_MARGIN_SEC) return 0;
  return e.t;
}

/** Remember the position; a finished video is forgotten. */
export function saveVideoResume(videoId: string, seconds: number, duration: number): void {
  if (!videoId || !Number.isFinite(seconds)) return;
  const map = readAll();
  const d = Number.isFinite(duration) && duration > 0 ? duration : 0;
  if (seconds < MIN_RESUME_SEC || (d > 0 && seconds > d - END_MARGIN_SEC)) {
    if (!map[videoId]) return;
    delete map[videoId];
  } else {
    map[videoId] = { t: Math.floor(seconds), d: Math.floor(d), at: Date.now() };
  }
  writeAll(map);
}
