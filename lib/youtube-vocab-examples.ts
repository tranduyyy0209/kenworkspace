import {
  filterYoutubeVideosEmbeddable,
  filterYoutubeVideosForVocabExamples,
} from "@/lib/youtube-duration-filter";
import {
  findTranscriptMatchesWithFallbacks,
  findTargetParagraphIndex,
  formatTranscriptContextParagraphs,
  resolveVocabYoutubeSearchPlan,
  youtubeWatchUrl,
  type VocabYoutubeSearchPlan,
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
  /** True when video is shown first; caption match may still be loading. */
  contextPending?: boolean;
};

export type VocabYoutubeCaptionsPatch = Pick<
  VocabYoutubeExample,
  | "start"
  | "target"
  | "context"
  | "contextParagraphs"
  | "targetParagraphIndex"
  | "usageNote"
  | "watchUrl"
  | "contextPending"
>;

export type VocabYoutubeExamplesResult = {
  examples: VocabYoutubeExample[];
};

type SearchVideo = {
  videoId: string;
  title: string;
  thumbnail: string;
  channelTitle: string;
};

const MAX_EXAMPLES_LOCAL = 3;
const MAX_EXAMPLES_SERVERLESS = 1;
const MATCHES_PER_VIDEO = 1;
const CONTEXT_WINDOW = 2;

/** Netlify/Vercel default Lambda limit is ~10s — stay under it. */
export const VOCAB_YOUTUBE_SERVERLESS_DEADLINE_MS = 8500;
const VOCAB_YOUTUBE_LOCAL_DEADLINE_MS = 45_000;

/** In-memory transcript cache — captions rarely change. */
const TRANSCRIPT_CACHE_TTL_MS = 60 * 60 * 1000;
const TRANSCRIPT_CACHE_MAX = 160;
type TranscriptCacheEntry = {
  exp: number;
  segments: ReturnType<typeof mergeTranscriptSegments>;
};
const transcriptCache = new Map<string, TranscriptCacheEntry>();

function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.NETLIFY ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.VERCEL,
  );
}

function maxExamplesForRuntime(): number {
  return isServerlessRuntime() ? MAX_EXAMPLES_SERVERLESS : MAX_EXAMPLES_LOCAL;
}

type TranscriptFetchOptions = {
  timeoutMs?: number;
  maxClientAttempts?: number;
};

async function getMergedTranscript(
  videoId: string,
  options: TranscriptFetchOptions = {},
) {
  const cached = transcriptCache.get(videoId);
  if (cached && cached.exp > Date.now()) return cached.segments;

  const raw = await fetchYoutubeTranscript(videoId, options);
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

type SearchOptions = {
  maxPool?: number;
  maxResultsPerQuery?: number;
  maxQueries?: number;
  requireCaptions?: boolean;
  searchTimeoutMs?: number;
};

async function searchVideosForQueries(
  queries: string[],
  options: SearchOptions = {},
): Promise<SearchVideo[]> {
  const YT_KEY = getYoutubeApiKey();
  if (!YT_KEY) return [];

  const maxPool = options.maxPool ?? 36;
  const maxResultsPerQuery = options.maxResultsPerQuery ?? 25;
  const searchTimeoutMs = options.searchTimeoutMs ?? 12_000;
  const queryList =
    options.maxQueries != null
      ? queries.slice(0, options.maxQueries)
      : queries;
  const seen = new Set<string>();
  const out: SearchVideo[] = [];

  for (const q of queryList) {
    if (out.length >= maxPool) break;

    const params = new URLSearchParams({
      part: "snippet",
      q,
      type: "video",
      maxResults: String(maxResultsPerQuery),
      relevanceLanguage: "en",
      key: YT_KEY,
    });
    if (options.requireCaptions !== false) {
      params.set("videoCaption", "closedCaption");
    }

    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/search?${params}`,
      { signal: AbortSignal.timeout(searchTimeoutMs) },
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

  return out;
}

type RawMatch = {
  video: SearchVideo;
  start: number;
  target: string;
  context: string[];
};

function buildSearchOnlyFallback(
  video: SearchVideo,
  query: string,
  contextPending = true,
): VocabYoutubeExample {
  return {
    videoId: video.videoId,
    title: video.title,
    channelTitle: video.channelTitle,
    thumbnail: video.thumbnail,
    start: 0,
    target: query,
    context: [],
    contextParagraphs: [],
    targetParagraphIndex: 0,
    usageNote: "",
    watchUrl: youtubeWatchUrl(video.videoId, 0),
    contextPending,
  };
}

async function buildExample(
  query: string,
  raw: RawMatch,
  options: { skipUsageNote?: boolean } = {},
): Promise<VocabYoutubeExample> {
  const contextParagraphs = formatTranscriptContextParagraphs(raw.context);
  const targetParagraphIndex = findTargetParagraphIndex(
    contextParagraphs,
    raw.target,
    query,
  );
  const usageNote = options.skipUsageNote
    ? ""
    : await explainVocabInVideoContext(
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
    contextPending: false,
  };
}

type ScanOptions = {
  maxExamples: number;
  maxVideosToScan: number;
  transcriptOptions?: TranscriptFetchOptions;
  deadlineMs: number;
  startedAt: number;
};

/** Scan one video at a time and stop as soon as we have enough matches. */
async function scanVideosForMatches(
  videos: SearchVideo[],
  plan: VocabYoutubeSearchPlan,
  options: ScanOptions,
): Promise<RawMatch[]> {
  const rawMatches: RawMatch[] = [];

  for (const video of videos.slice(0, options.maxVideosToScan)) {
    if (rawMatches.length >= options.maxExamples) break;
    if (Date.now() - options.startedAt >= options.deadlineMs) break;

    const segments = await getMergedTranscript(
      video.videoId,
      options.transcriptOptions,
    );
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
      if (rawMatches.length >= options.maxExamples) break;
    }
  }

  return rawMatches;
}

type CollectOptions = {
  maxExamples?: number;
  maxVideosToScan?: number;
  strictDuration?: boolean;
  requireCaptions?: boolean;
  skipVideoFilter?: boolean;
  maxPool?: number;
  maxResultsPerQuery?: number;
  maxQueries?: number;
  skipUsageNote?: boolean;
  deadlineMs?: number;
  startedAt?: number;
  searchTimeoutMs?: number;
};

async function collectExamplesFromPlan(
  plan: VocabYoutubeSearchPlan,
  options: CollectOptions = {},
): Promise<VocabYoutubeExample[]> {
  const YT_KEY = getYoutubeApiKey();
  const serverless = isServerlessRuntime();
  const startedAt = options.startedAt ?? Date.now();
  const deadlineMs =
    options.deadlineMs ??
    (serverless
      ? VOCAB_YOUTUBE_SERVERLESS_DEADLINE_MS
      : VOCAB_YOUTUBE_LOCAL_DEADLINE_MS);
  const maxExamples = options.maxExamples ?? maxExamplesForRuntime();
  const maxVideosToScan = options.maxVideosToScan ?? (serverless ? 5 : 24);
  const strictDuration = options.strictDuration !== false;
  const skipVideoFilter = options.skipVideoFilter ?? serverless;

  let videos = await searchVideosForQueries(plan.youtubeQueries, {
    requireCaptions: options.requireCaptions,
    maxPool: options.maxPool ?? (serverless ? 10 : 36),
    maxResultsPerQuery: options.maxResultsPerQuery ?? (serverless ? 8 : 25),
    maxQueries: options.maxQueries ?? (serverless ? 2 : undefined),
    searchTimeoutMs: options.searchTimeoutMs ?? (serverless ? 8000 : 12_000),
  });

  if (!skipVideoFilter && YT_KEY && Date.now() - startedAt < deadlineMs) {
    const filtered = strictDuration
      ? await filterYoutubeVideosForVocabExamples(videos, YT_KEY)
      : await filterYoutubeVideosEmbeddable(videos, YT_KEY);
    if (filtered.length > 0) {
      videos = filtered;
    }
  }

  const rawMatches = await scanVideosForMatches(videos, plan, {
    maxExamples,
    maxVideosToScan,
    transcriptOptions: serverless
      ? { timeoutMs: 3500, maxClientAttempts: 1 }
      : { timeoutMs: 12_000, maxClientAttempts: 2 },
    deadlineMs,
    startedAt,
  });

  if (rawMatches.length > 0) {
    return Promise.all(
      rawMatches.map((raw) =>
        buildExample(plan.display, raw, {
          skipUsageNote: options.skipUsageNote ?? serverless,
        }),
      ),
    );
  }

  if (serverless && videos.length > 0) {
    return [buildSearchOnlyFallback(videos[0]!, plan.display)];
  }

  return [];
}

function fallbackSearchPlan(plan: VocabYoutubeSearchPlan): VocabYoutubeSearchPlan {
  const display = plan.display;
  const extraQueries = [
    display,
    `${display} interview`,
    `${display} speech`,
    `"${display}"`,
  ];
  const youtubeQueries = [...plan.youtubeQueries];
  for (const q of extraQueries) {
    if (!youtubeQueries.some((x) => x.toLowerCase() === q.toLowerCase())) {
      youtubeQueries.push(q);
    }
  }
  return { ...plan, youtubeQueries };
}

/** Fast path: YouTube search only — video at 0:00, no transcript wait. */
export async function resolveVocabYoutubePreview(
  word: string,
): Promise<VocabYoutubeExamplesResult> {
  const plan = resolveVocabYoutubeSearchPlan(word);
  if (plan.display.length < 2) return { examples: [] };

  const videos = await searchVideosForQueries(plan.youtubeQueries, {
    requireCaptions: false,
    maxPool: 8,
    maxResultsPerQuery: 6,
    maxQueries: 2,
    searchTimeoutMs: 8000,
  });

  if (!videos.length) return { examples: [] };
  return { examples: [buildSearchOnlyFallback(videos[0]!, plan.display)] };
}

/** Match captions for one video — called after preview is shown. */
export async function resolveVocabYoutubeCaptions(
  word: string,
  videoId: string,
  videoMeta?: Pick<SearchVideo, "title" | "thumbnail" | "channelTitle">,
): Promise<{ patch: VocabYoutubeCaptionsPatch | null }> {
  const plan = resolveVocabYoutubeSearchPlan(word);
  if (plan.display.length < 2) return { patch: null };

  const video: SearchVideo = {
    videoId,
    title: videoMeta?.title ?? "",
    thumbnail:
      videoMeta?.thumbnail ?? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
    channelTitle: videoMeta?.channelTitle ?? "",
  };

  const serverless = isServerlessRuntime();
  const segments = await getMergedTranscript(videoId, {
    timeoutMs: serverless ? 10_000 : 15_000,
    maxClientAttempts: serverless ? 2 : 3,
  });
  if (!segments?.length) return { patch: null };

  const matches = findTranscriptMatchesWithFallbacks(
    segments,
    plan.transcriptQueries,
    CONTEXT_WINDOW,
    MATCHES_PER_VIDEO,
  );
  if (!matches.length) return { patch: null };

  const match = matches[0]!;
  const example = await buildExample(
    plan.display,
    {
      video,
      start: Math.floor(match.start),
      target: match.target.text,
      context: match.context.map((s) => s.text),
    },
    { skipUsageNote: serverless },
  );

  return {
    patch: {
      start: example.start,
      target: example.target,
      context: example.context,
      contextParagraphs: example.contextParagraphs,
      targetParagraphIndex: example.targetParagraphIndex,
      usageNote: example.usageNote,
      watchUrl: example.watchUrl,
      contextPending: false,
    },
  };
}

export async function resolveVocabYoutubeExamples(
  word: string,
): Promise<VocabYoutubeExamplesResult> {
  const serverless = isServerlessRuntime();
  const startedAt = Date.now();
  const deadlineMs = serverless
    ? VOCAB_YOUTUBE_SERVERLESS_DEADLINE_MS
    : VOCAB_YOUTUBE_LOCAL_DEADLINE_MS;
  const plan = resolveVocabYoutubeSearchPlan(word);
  if (plan.display.length < 2) return { examples: [] };

  if (serverless) {
    const examples = await collectExamplesFromPlan(plan, {
      maxExamples: MAX_EXAMPLES_SERVERLESS,
      maxVideosToScan: 5,
      strictDuration: false,
      requireCaptions: false,
      skipVideoFilter: true,
      skipUsageNote: true,
      deadlineMs,
      startedAt,
    });
    return { examples };
  }

  let examples = await collectExamplesFromPlan(plan, {
    maxExamples: MAX_EXAMPLES_LOCAL,
    maxVideosToScan: 24,
    strictDuration: true,
    requireCaptions: true,
    deadlineMs,
    startedAt,
  });

  if (
    examples.length === 0 &&
    Date.now() - startedAt < deadlineMs - 1500
  ) {
    examples = await collectExamplesFromPlan(fallbackSearchPlan(plan), {
      maxExamples: MAX_EXAMPLES_LOCAL,
      maxVideosToScan: 32,
      strictDuration: false,
      requireCaptions: false,
      deadlineMs,
      startedAt,
    });
  }

  return { examples };
}
