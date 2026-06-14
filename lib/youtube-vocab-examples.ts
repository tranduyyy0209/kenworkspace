import { filterYoutubeVideosForVocabExamples } from "@/lib/youtube-duration-filter";
import {
  findTranscriptMatchesWithFallbacks,
  findTargetParagraphIndex,
  formatTranscriptContextParagraphs,
  resolveVocabYoutubeSearchPlan,
  youtubeWatchUrl,
} from "@/lib/youtube-transcript-search";
import { decodeHtmlEntities } from "@/lib/decode-html-entities";
import {
  fetchYoutubeTranscript,
  mergeTranscriptSegments,
} from "@/lib/youtube-transcript";
import { explainVocabInVideoContext } from "@/lib/youtube-vocab-usage-note";
import { getYoutubeApiKey } from "@/lib/youtube-api-key";

export type VocabYoutubeExample = {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnail: string;
  start: number;
  target: string;
  /** Legacy raw caption lines. */
  context: string[];
  /** Readable paragraph blocks for display. */
  contextParagraphs: string[];
  targetParagraphIndex: number;
  usageNote: string;
  watchUrl: string;
};

export type VocabYoutubeExamplesResult = {
  examples: VocabYoutubeExample[];
};

type SearchVideo = {
  videoId: string;
  title: string;
  thumbnail: string;
  channelTitle: string;
};

const MAX_VIDEOS_TO_SCAN = 14;
const MAX_EXAMPLES = 3;
const MATCHES_PER_VIDEO = 1;
const CONTEXT_WINDOW = 2;

/** In-memory transcript cache — captions rarely change. */
const TRANSCRIPT_CACHE_TTL_MS = 60 * 60 * 1000;
const TRANSCRIPT_CACHE_MAX = 120;
type TranscriptCacheEntry = {
  exp: number;
  segments: ReturnType<typeof mergeTranscriptSegments>;
};
const transcriptCache = new Map<string, TranscriptCacheEntry>();

async function getMergedTranscript(videoId: string) {
  const cached = transcriptCache.get(videoId);
  if (cached && cached.exp > Date.now()) return cached.segments;

  const raw = await fetchYoutubeTranscript(videoId);
  if (!raw) return null;

  const segments = mergeTranscriptSegments(raw.segments);
  if (transcriptCache.size >= TRANSCRIPT_CACHE_MAX) {
    const oldest = transcriptCache.keys().next().value;
    if (oldest !== undefined) transcriptCache.delete(oldest);
  }
  transcriptCache.set(videoId, {
    exp: Date.now() + TRANSCRIPT_CACHE_TTL_MS,
    segments,
  });
  return segments;
}

async function searchVideosForQueries(queries: string[]): Promise<SearchVideo[]> {
  const YT_KEY = getYoutubeApiKey();
  if (!YT_KEY) return [];

  const seen = new Set<string>();
  const out: SearchVideo[] = [];

  for (const q of queries) {
    if (out.length >= 16) break;

    const params = new URLSearchParams({
      part: "snippet",
      q,
      type: "video",
      maxResults: "20",
      relevanceLanguage: "en",
      key: YT_KEY,
    });

    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/search?${params}`,
      { signal: AbortSignal.timeout(12_000) },
    );
    if (!res.ok) continue;

    const json = await res.json();
    const items = (json?.items ?? [])
      .map((item: Record<string, unknown>) => {
        const id = item.id as Record<string, string>;
        const snippet = item.snippet as Record<string, unknown>;
        const thumbnails = snippet.thumbnails as Record<
          string,
          { url: string }
        >;
        const videoId = id.videoId;
        if (!videoId || seen.has(videoId)) return null;
        seen.add(videoId);
        return {
          videoId,
          title: decodeHtmlEntities((snippet.title as string) ?? ""),
          thumbnail:
            thumbnails?.medium?.url ??
            thumbnails?.default?.url ??
            `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
          channelTitle: decodeHtmlEntities((snippet.channelTitle as string) ?? ""),
        };
      })
      .filter(Boolean) as SearchVideo[];

    out.push(...items);
  }

  return filterYoutubeVideosForVocabExamples(out, YT_KEY);
}

type RawMatch = {
  video: SearchVideo;
  start: number;
  target: string;
  context: string[];
};

async function buildExample(
  query: string,
  raw: RawMatch,
): Promise<VocabYoutubeExample> {
  const contextParagraphs = formatTranscriptContextParagraphs(raw.context);
  const targetParagraphIndex = findTargetParagraphIndex(
    contextParagraphs,
    raw.target,
    query,
  );
  const usageNote = await explainVocabInVideoContext(
    query,
    raw.target,
    contextParagraphs,
  );

  return {
    videoId: raw.video.videoId,
    title: raw.video.title,
    channelTitle: raw.video.channelTitle,
    thumbnail: raw.video.thumbnail,
    start: raw.start,
    target: raw.target,
    context: raw.context,
    contextParagraphs,
    targetParagraphIndex,
    usageNote,
    watchUrl: youtubeWatchUrl(raw.video.videoId, raw.start),
  };
}

export async function resolveVocabYoutubeExamples(
  word: string,
): Promise<VocabYoutubeExamplesResult> {
  const plan = resolveVocabYoutubeSearchPlan(word);
  if (plan.display.length < 2) return { examples: [] };

  const videos = await searchVideosForQueries(plan.youtubeQueries);
  const rawMatches: RawMatch[] = [];

  const scanTargets = videos.slice(0, MAX_VIDEOS_TO_SCAN);
  const transcriptResults = await Promise.all(
    scanTargets.map(async (video) => ({
      video,
      segments: await getMergedTranscript(video.videoId),
    })),
  );

  for (const { video, segments } of transcriptResults) {
    if (rawMatches.length >= MAX_EXAMPLES) break;
    if (!segments?.length) continue;

    const matches = findTranscriptMatchesWithFallbacks(
      segments,
      plan.transcriptQueries,
      CONTEXT_WINDOW,
      MATCHES_PER_VIDEO,
    );
    for (const match of matches) {
      rawMatches.push({
        video,
        start: Math.floor(match.start),
        target: match.target.text,
        context: match.context.map((s) => s.text),
      });
      if (rawMatches.length >= MAX_EXAMPLES) break;
    }
  }

  const examples = await Promise.all(
    rawMatches.map((raw) => buildExample(plan.display, raw)),
  );

  return { examples };
}
