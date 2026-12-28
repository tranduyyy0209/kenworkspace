/** Drop Shorts and clips under 3 minutes. Uses videos.list (~1 quota unit per 50 ids). */
const FEED_MIN_DURATION_SECONDS = 180;
/** Vocab clip search: allow shorter explainers (still skip 10s Shorts). */
const VOCAB_MIN_DURATION_SECONDS = 45;

/** Parse ISO 8601 duration from YouTube `contentDetails.duration` to seconds. */
function parseYoutubeIsoDurationSeconds(iso: string): number | null {
  const s = iso?.trim();
  if (!s) return null;
  const upper = s.toUpperCase();
  // Accept `PT15M33S`, `P1DT2H3M4S`, etc. — take the time segment after the last "T".
  const tPos = upper.lastIndexOf("T");
  if (tPos === -1) return null;
  const tail = upper.slice(tPos + 1);
  if (!tail) return null;
  const m = tail.match(/^(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return null;
  return (
    parseInt(m[1] ?? "0", 10) * 3600 +
    parseInt(m[2] ?? "0", 10) * 60 +
    parseInt(m[3] ?? "0", 10)
  );
}

const VIDEOS_LIST_MAX_IDS = 50;

/**
 * Filter out Shorts / very short clips via videos.list (quota-heavy when enabled).
 * Unknown durations are kept; if every known duration is below min, returns [].
 */
export async function filterYoutubeVideosByMinDuration<T extends { videoId: string }>(
  items: T[],
  apiKey: string,
): Promise<T[]> {
  if (!items.length) return items;

  const out: T[] = [];

  for (let i = 0; i < items.length; i += VIDEOS_LIST_MAX_IDS) {
    const chunk = items.slice(i, i + VIDEOS_LIST_MAX_IDS);
    const ids = chunk.map((v) => v.videoId).filter(Boolean).join(",");
    if (!ids) {
      out.push(...chunk);
      continue;
    }

    const params = new URLSearchParams({
      part: "contentDetails",
      id: ids,
      key: apiKey,
    });
    const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`);
    if (!res.ok) {
      out.push(...chunk);
      continue;
    }

    const json = (await res.json()) as {
      items?: Array<{ id?: string; contentDetails?: { duration?: string } }>;
    };
    const durSecById = new Map<string, number>();
    for (const row of json.items ?? []) {
      const id = row.id;
      if (!id) continue;
      const parsed = parseYoutubeIsoDurationSeconds(row.contentDetails?.duration ?? "");
      if (parsed !== null) durSecById.set(id, parsed);
    }

    for (const v of chunk) {
      const secs = durSecById.get(v.videoId);
      if (secs === undefined) {
        out.push(v);
        continue;
      }
      if (secs >= FEED_MIN_DURATION_SECONDS) out.push(v);
    }
  }

  return out;
}

/** Like `filterYoutubeVideosByMinDuration` but keeps originals when the filter would hide everything. */
export async function filterYoutubeVideosByMinDurationWithFallback<
  T extends { videoId: string },
>(items: T[], apiKey: string): Promise<T[]> {
  const filtered = await filterYoutubeVideosByMinDuration(items, apiKey);
  return filtered.length > 0 ? filtered : items;
}

/** Drop videos where the owner disabled embedding (iframe playback). */
export async function filterYoutubeVideosEmbeddable<T extends { videoId: string }>(
  items: T[],
  apiKey: string,
): Promise<T[]> {
  if (!items.length) return items;

  const embeddableIds = new Set<string>();

  for (let i = 0; i < items.length; i += VIDEOS_LIST_MAX_IDS) {
    const chunk = items.slice(i, i + VIDEOS_LIST_MAX_IDS);
    const ids = chunk.map((v) => v.videoId).filter(Boolean).join(",");
    if (!ids) {
      for (const v of chunk) embeddableIds.add(v.videoId);
      continue;
    }

    const params = new URLSearchParams({
      part: "status",
      id: ids,
      key: apiKey,
    });
    const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`);
    if (!res.ok) {
      for (const v of chunk) embeddableIds.add(v.videoId);
      continue;
    }

    const json = (await res.json()) as {
      items?: Array<{ id?: string; status?: { embeddable?: boolean } }>;
    };
    for (const row of json.items ?? []) {
      const id = row.id;
      if (!id) continue;
      if (row.status?.embeddable !== false) embeddableIds.add(id);
    }
  }

  return items.filter((v) => embeddableIds.has(v.videoId));
}

/** Min duration + embeddable in one videos.list round-trip. */
export async function filterYoutubeVideosForVocabExamples<
  T extends { videoId: string },
>(items: T[], apiKey: string): Promise<T[]> {
  if (!items.length) return items;

  const allowed = new Set<string>();

  for (let i = 0; i < items.length; i += VIDEOS_LIST_MAX_IDS) {
    const chunk = items.slice(i, i + VIDEOS_LIST_MAX_IDS);
    const ids = chunk.map((v) => v.videoId).filter(Boolean).join(",");
    if (!ids) {
      for (const v of chunk) allowed.add(v.videoId);
      continue;
    }

    const params = new URLSearchParams({
      part: "contentDetails,status",
      id: ids,
      key: apiKey,
    });
    const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`);
    if (!res.ok) {
      for (const v of chunk) allowed.add(v.videoId);
      continue;
    }

    const json = (await res.json()) as {
      items?: Array<{
        id?: string;
        contentDetails?: { duration?: string };
        status?: { embeddable?: boolean };
      }>;
    };
    for (const row of json.items ?? []) {
      const id = row.id;
      if (!id) continue;
      if (row.status?.embeddable === false) continue;
      const secs = parseYoutubeIsoDurationSeconds(row.contentDetails?.duration ?? "");
      if (secs !== null && secs < VOCAB_MIN_DURATION_SECONDS) continue;
      allowed.add(id);
    }
  }

  return items.filter((v) => allowed.has(v.videoId));
}

const SONG_MIN_SECONDS = 60;
const SONG_MAX_SECONDS = 12 * 60;
/** The search itself asks for something long (a mix, a live set…): no upper limit. */
const LONG_MUSIC_QUERY =
  /\b(mix|mixtape|lo-?fi|playlist|album|live|concert|radio|nonstop|non-stop|hours?|compilation|relax(ing)?|sleep|study|liên khúc|tuyển tập)\b/i;
/** Videos about music rather than a song; kept when the search has the same word. */
const NOT_A_SONG =
  /\b(reactions?|reacts?|reacting|tutorial|lessons?|how to (play|sing)|interview|trailer|teaser|behind the scenes|making of|podcast|vlog|review|explained|#?shorts)\b/i;

/** Music search: song-length videos only, without reactions, lessons, teasers… */
export async function filterYoutubeSongs<T extends { videoId: string; title: string }>(
  items: T[],
  query: string,
  apiKey: string,
): Promise<T[]> {
  if (!items.length) return items;
  const songs = items.filter((v) => {
    const word = v.title.match(NOT_A_SONG)?.[0];
    return !word || query.toLowerCase().includes(word.toLowerCase());
  });
  const pool = songs.length > 0 ? songs : items;

  const params = new URLSearchParams({
    part: "contentDetails",
    id: pool.map((v) => v.videoId).join(","),
    key: apiKey,
  });
  const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`).catch(() => null);
  if (!res?.ok) return pool;
  const json = (await res.json()) as {
    items?: Array<{ id?: string; contentDetails?: { duration?: string } }>;
  };
  const seconds = new Map<string, number | null>();
  for (const row of json.items ?? []) {
    if (row.id) seconds.set(row.id, parseYoutubeIsoDurationSeconds(row.contentDetails?.duration ?? ""));
  }
  const max = LONG_MUSIC_QUERY.test(query) ? Infinity : SONG_MAX_SECONDS;
  const kept = pool.filter((v) => {
    const s = seconds.get(v.videoId);
    // Unknown, or a live stream (no length): only when something long was asked for.
    if (s == null || s === 0) return max === Infinity;
    return s >= SONG_MIN_SECONDS && s <= max;
  });
  return kept.length > 0 ? kept : pool;
}
