/**
 * Where each YouTube video was left off, so reopening a clip resumes there
 * instead of from the start.
 *
 * Kept in localStorage (newest 300 videos, instant) and mirrored to the server
 * (/api/youtube/watch-history), so the phone, Mac mini, MacBook and localhost
 * all resume at the same spot: whichever device saved last wins. The server
 * copy is also the "Recently watched" list on /videos.
 */
const KEY = "ken_yt_resume_v1";
const MAX_ENTRIES = 300;
/** Closer than this to the end counts as finished: start over next time. */
const END_MARGIN_SEC = 15;
/** Positions this early are not worth resuming. */
const MIN_RESUME_SEC = 5;
/** Send a playing video's position to the server at most this often. */
const SERVER_SAVE_EVERY_MS = 15_000;
const API = "/api/youtube/watch-history";

type Entry = { t: number; d: number; at: number };

export type WatchHistoryEntry = {
  videoId: string;
  title: string;
  thumbnail: string;
  channelTitle: string;
  /** Seconds watched (0 = finished or barely started). */
  t: number;
  d: number;
  watchedAt: string;
};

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

function resumable(t: number, d: number): boolean {
  if (!Number.isFinite(t) || t < MIN_RESUME_SEC) return false;
  return !(d > 0 && t > d - END_MARGIN_SEC);
}

/** Seconds to resume `videoId` at (this device only), or 0 to start from the beginning. */
export function readVideoResume(videoId: string): number {
  const e = readAll()[videoId];
  if (!e || !resumable(e.t, e.d)) return 0;
  return e.t;
}

// ─── server sync ───────────────────────────────────────────────────────────────

const lastServerSave = new Map<string, number>();

function postToServer(body: Record<string, unknown>, keepalive = false): void {
  if (typeof window === "undefined") return;
  void fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive,
  }).catch(() => { /* offline: the local copy still resumes on this device */ });
}

/**
 * Seconds to resume `videoId` at, newest of this device and the server
 * (another device may have watched further since). Falls back to the local
 * spot if the server is slow or unreachable.
 */
export async function fetchVideoResume(videoId: string, timeoutMs = 1500): Promise<number> {
  const local = readAll()[videoId];
  try {
    const res = await fetch(`${API}?videoId=${encodeURIComponent(videoId)}`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(String(res.status));
    const { entry } = (await res.json()) as { entry: WatchHistoryEntry | null };
    const serverAt = entry ? new Date(entry.watchedAt).getTime() : 0;
    if (entry && serverAt > (local?.at ?? 0)) {
      // Keep the local copy in step so the next open is instant.
      const map = readAll();
      if (resumable(entry.t, entry.d)) map[videoId] = { t: entry.t, d: entry.d, at: serverAt };
      else delete map[videoId];
      writeAll(map);
      return resumable(entry.t, entry.d) ? entry.t : 0;
    }
  } catch {
    /* use the local spot */
  }
  return readVideoResume(videoId);
}

/**
 * Remember the position; a finished video starts over next time.
 * `flush` sends it to the server now (closing / switching video) instead of
 * at most every 15 s.
 */
export function saveVideoResume(videoId: string, seconds: number, duration: number, flush = false): void {
  if (!videoId || !Number.isFinite(seconds)) return;
  const map = readAll();
  const d = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const now = Date.now();
  const finished = d > 0 && seconds > d - END_MARGIN_SEC;
  if (seconds < MIN_RESUME_SEC || finished) {
    // Not yet seeked / barely started: never overwrite a saved spot with ~0.
    if (!finished) return;
    if (map[videoId]) {
      delete map[videoId];
      writeAll(map);
    }
    postToServer({ videoId, t: 0, d: Math.floor(d), at: now }, flush);
    lastServerSave.set(videoId, now);
    return;
  }
  map[videoId] = { t: Math.floor(seconds), d: Math.floor(d), at: now };
  writeAll(map);
  if (flush || now - (lastServerSave.get(videoId) ?? 0) >= SERVER_SAVE_EVERY_MS) {
    lastServerSave.set(videoId, now);
    postToServer({ videoId, t: Math.floor(seconds), d: Math.floor(d), at: now }, flush);
  }
}

/** Put a video at the top of "Recently watched" with its title and thumbnail. */
export function recordVideoOpened(v: { videoId: string; title?: string; thumbnail?: string; channelTitle?: string }): void {
  if (!v.videoId) return;
  postToServer({ videoId: v.videoId, title: v.title, thumbnail: v.thumbnail, channelTitle: v.channelTitle, at: Date.now() });
}

export async function fetchWatchHistory(limit = 60): Promise<WatchHistoryEntry[]> {
  const res = await fetch(`${API}?limit=${limit}`);
  if (!res.ok) throw new Error("Failed to load watch history");
  return ((await res.json()) as { items: WatchHistoryEntry[] }).items;
}

export async function removeFromWatchHistory(videoId: string): Promise<void> {
  const res = await fetch(`${API}?videoId=${encodeURIComponent(videoId)}`, { method: "DELETE" });
  if (!res.ok) throw new Error("Failed to remove");
}
