/** Minimum video length for feed/search (3 minutes). Shorts and shorter clips are dropped. */
const YOUTUBE_FEED_MIN_DURATION_SECONDS = 180;

/** Parse ISO 8601 duration (e.g. "PT1M30S", "PT45S") to total seconds. */
export function parseYoutubeIsoDurationSeconds(iso: string): number {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return (
    parseInt(m[1] ?? "0", 10) * 3600 +
    parseInt(m[2] ?? "0", 10) * 60 +
    parseInt(m[3] ?? "0", 10)
  );
}

const VIDEOS_LIST_MAX_IDS = 50;

/**
 * One `videos.list` batch per chunk; drops entries shorter than min duration.
 * If a video id is missing from the API response or the request fails, keeps the row (same as previous Shorts filter behaviour).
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
    if (!ids) continue;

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
      durSecById.set(id, parseYoutubeIsoDurationSeconds(row.contentDetails?.duration ?? ""));
    }

    for (const v of chunk) {
      const secs = durSecById.get(v.videoId);
      if (secs === undefined) {
        out.push(v);
        continue;
      }
      if (secs >= YOUTUBE_FEED_MIN_DURATION_SECONDS) out.push(v);
    }
  }

  return out;
}
