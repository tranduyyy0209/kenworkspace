import { NextResponse } from "next/server";
import { memoGet, memoSet } from "@/lib/server-memo";

/** `t`: second the line starts, null when the words are not timed to this video. */
export type LyricLine = { t: number | null; text: string };

type Track = {
  trackName: string;
  artistName: string;
  duration: number;
  plainLyrics: string | null;
  syncedLyrics: string | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
/** Further from the video's length than this: another cut (intro, live…), the times would be off. */
const SAME_CUT_SEC = 4;

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/[^\p{L}\p{N}]+/gu, "");

async function search(params: Record<string, string>): Promise<Track[]> {
  const res = await fetch(`https://lrclib.net/api/search?${new URLSearchParams(params)}`, {
    headers: { "User-Agent": "lyrics-panel/1.0" },
    signal: AbortSignal.timeout(9000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`lrclib ${res.status}`);
  const data: unknown = await res.json();
  return Array.isArray(data) ? (data as Track[]) : [];
}

/** The same song, by the same artist when possible, as close to the video's length as possible. */
function best(tracks: Track[], artist: string, song: string, duration: number): Track | null {
  const wantSong = fold(song);
  const wantArtist = fold(artist);
  const scored = tracks.flatMap((x) => {
    if (!x.syncedLyrics && !x.plainLyrics) return [];
    const name = fold(x.trackName.replace(/\([^)]*\)|\[[^\]]*\]/g, ""));
    const by = fold(x.artistName);
    const sameSong = name === wantSong;
    const sameArtist = Boolean(wantArtist && by) && (by.includes(wantArtist) || wantArtist.includes(by));
    const off = Math.abs(x.duration - duration);
    // Many songs share a name: without the artist, the length has to match too.
    if (!sameSong && !(sameArtist && name.length > 3 && wantSong.includes(name))) return [];
    if (!sameArtist && off > SAME_CUT_SEC) return [];
    const timed = Boolean(x.syncedLyrics) && off <= SAME_CUT_SEC;
    return [{ x, score: (sameSong ? 4 : 0) + (sameArtist ? 2 : 0) + (timed ? 1 : 0), off }];
  });
  scored.sort((a, b) => b.score - a.score || a.off - b.off);
  return scored[0]?.x ?? null;
}

/** "[01:02.30] words" → lines in order; a line can carry several times. */
function parseTimed(lrc: string): LyricLine[] {
  return lrc
    .split("\n")
    .flatMap((row) => {
      const text = row.replace(/\[[^\]]*\]/g, "").trim();
      return [...row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)].map((m) => ({ t: Number(m[1]) * 60 + Number(m[2]), text }));
    })
    .sort((a, b) => a.t - b.t);
}

/** GET /api/music-lyrics?artist=&song=&duration= — words from LRCLIB (free, no key). */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const artist = (q.get("artist") ?? "").trim().slice(0, 120);
  const song = (q.get("song") ?? "").trim().slice(0, 160);
  const duration = Math.round(Number(q.get("duration")) || 0);
  if (!song || duration <= 0) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const key = `lyrics:${fold(artist)}:${fold(song)}:${duration}`;
  const hit = memoGet<LyricLine[]>(key);
  if (hit) return NextResponse.json({ lines: hit });

  const found = await Promise.allSettled([
    search({ track_name: song, ...(artist ? { artist_name: artist } : {}) }),
    search({ q: `${artist} ${song}`.trim() }),
  ]);
  const tracks = found.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  const track = best(tracks, artist, song, duration);
  // Only a full, working search may say "no lyrics".
  if (!track && found.some((r) => r.status === "rejected")) {
    return NextResponse.json({ error: "Lyrics are not available right now" }, { status: 502 });
  }
  let lines: LyricLine[] = [];
  if (track) {
    const timed = track.syncedLyrics ? parseTimed(track.syncedLyrics) : [];
    if (timed.length && Math.abs(track.duration - duration) <= SAME_CUT_SEC) lines = timed;
    else if (track.plainLyrics) lines = track.plainLyrics.split("\n").map((text) => ({ t: null, text: text.trim() }));
    else lines = timed.map(({ text }) => ({ t: null, text }));
  }
  memoSet(key, lines, track ? DAY_MS : DAY_MS / 24);
  return NextResponse.json({ lines });
}
