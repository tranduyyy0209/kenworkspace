/** Drop Shorts and clips under 3 minutes. Uses videos.list (~1 quota unit per 50 ids). */
export const FEED_MIN_DURATION_SECONDS = 180;

/** Parse ISO 8601 duration from YouTube `contentDetails.duration` to seconds. */
export function parseYoutubeIsoDurationSeconds(iso: string): number | null {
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
