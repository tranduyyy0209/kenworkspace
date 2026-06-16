import {
  getYoutubeApiKey,
  parseYoutubeGoogleApiError,
} from "@/lib/youtube-api-key";

export type YoutubeChannelInfo = {
  channelId: string;
  title: string;
  thumbnail: string;
  handle: string;
};

type ResolveResult =
  | { ok: true; info: YoutubeChannelInfo }
  | { ok: false; error: string; status: number };

/** Normalize pasted channel URL / @handle / UC… id into lookup hints. */
export function normalizeYoutubeChannelQuery(input: string): {
  channelId?: string;
  handle?: string;
  searchFallback?: string;
} {
  let lookup = input.trim();
  if (!lookup) return {};

  try {
    const withProto =
      lookup.startsWith("http://") || lookup.startsWith("https://")
        ? lookup
        : lookup.includes("youtube.com") || lookup.includes("youtu.be")
          ? `https://${lookup}`
          : null;
    if (withProto) {
      const u = new URL(withProto);
      const host = u.hostname.replace(/^www\./, "");
      if (host === "youtube.com" || host === "m.youtube.com") {
        const channelId = u.pathname.match(/^\/channel\/(UC[\w-]{22})/)?.[1];
        if (channelId) return { channelId };

        const handle =
          u.pathname.match(/^\/@([^/]+)/)?.[1] ??
          u.pathname.match(/^\/c\/([^/]+)/)?.[1] ??
          u.pathname.match(/^\/user\/([^/]+)/)?.[1];
        if (handle) {
          return { handle: decodeURIComponent(handle) };
        }
      }
    }
  } catch {
    /* not a URL */
  }

  const urlMatch = lookup.match(/youtube\.com\/(?:@|channel\/|c\/|user\/)([^/?&#]+)/i);
  if (urlMatch) {
    const segment = decodeURIComponent(urlMatch[1]!);
    if (/^UC[\w-]{22}$/.test(segment)) return { channelId: segment };
    return { handle: segment.replace(/^@/, "") };
  }

  if (lookup.startsWith("@")) lookup = lookup.slice(1);
  if (/^UC[\w-]{22}$/.test(lookup)) return { channelId: lookup };
  return { handle: lookup, searchFallback: lookup };
}

async function channelsList(
  apiKey: string,
  q: Record<string, string>,
): Promise<
  | { ok: true; item: { id: string; snippet: Record<string, unknown> } }
  | { ok: false; error: string; status: number }
> {
  const params = new URLSearchParams({
    part: "snippet,contentDetails",
    key: apiKey,
    ...q,
  });
  const res = await fetch(`https://www.googleapis.com/youtube/v3/channels?${params}`);
  const text = await res.text();
  if (!res.ok) {
    return {
      ok: false,
      error: parseYoutubeGoogleApiError(text, res.status),
      status: 502,
    };
  }

  let json: {
    items?: Array<{ id: string; snippet: Record<string, unknown> }>;
  };
  try {
    json = JSON.parse(text) as typeof json;
  } catch {
    return { ok: false, error: "Invalid JSON from YouTube API", status: 502 };
  }

  const item = json.items?.[0];
  if (!item) return { ok: false, error: "Channel not found", status: 404 };
  return { ok: true, item };
}

async function searchChannelByName(
  apiKey: string,
  term: string,
): Promise<
  | { ok: true; item: { id: string; snippet: Record<string, unknown> } }
  | { ok: false; error: string; status: number }
> {
  const params = new URLSearchParams({
    part: "snippet",
    q: term,
    type: "channel",
    maxResults: "5",
    key: apiKey,
  });
  const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
  const text = await res.text();
  if (!res.ok) {
    return {
      ok: false,
      error: parseYoutubeGoogleApiError(text, res.status),
      status: 502,
    };
  }

  let json: {
    items?: Array<{
      id?: { channelId?: string };
      snippet?: Record<string, unknown>;
    }>;
  };
  try {
    json = JSON.parse(text) as typeof json;
  } catch {
    return { ok: false, error: "Invalid JSON from YouTube API", status: 502 };
  }

  const hit = json.items?.find((row) => row.id?.channelId);
  const channelId = hit?.id?.channelId;
  if (!channelId || !hit?.snippet) {
    return { ok: false, error: "Channel not found", status: 404 };
  }

  return {
    ok: true,
    item: { id: channelId, snippet: hit.snippet },
  };
}

function toChannelInfo(item: {
  id: string;
  snippet: Record<string, unknown>;
}): YoutubeChannelInfo {
  const thumbnails = item.snippet.thumbnails as
    | Record<string, { url?: string }>
    | undefined;
  const customUrl = item.snippet.customUrl as string | undefined;
  return {
    channelId: item.id,
    title: (item.snippet.title as string) ?? "",
    thumbnail:
      thumbnails?.medium?.url ?? thumbnails?.default?.url ?? "",
    handle: customUrl?.replace(/^@/, "") ?? "",
  };
}

export async function resolveYoutubeChannel(
  query: string,
  apiKey?: string,
): Promise<ResolveResult> {
  const YT_KEY = apiKey ?? getYoutubeApiKey();
  if (!YT_KEY) {
    return {
      ok: false,
      error:
        "YOUTUBE_API_KEY not configured on server. Netlify: Environment variables → scope must include Functions (and Builds), then redeploy.",
      status: 503,
    };
  }

  const hints = normalizeYoutubeChannelQuery(query);

  if (hints.channelId) {
    const byId = await channelsList(YT_KEY, { id: hints.channelId });
    if (byId.ok) return { ok: true, info: toChannelInfo(byId.item) };
    if (byId.status !== 404) return byId;
  }

  const handleCandidates = new Set<string>();
  if (hints.handle) handleCandidates.add(hints.handle.replace(/^@/, ""));
  if (hints.searchFallback) handleCandidates.add(hints.searchFallback.replace(/^@/, ""));

  for (const h of handleCandidates) {
    if (!h) continue;
    const byHandle = await channelsList(YT_KEY, { forHandle: h });
    if (byHandle.ok) return { ok: true, info: toChannelInfo(byHandle.item) };
    if (byHandle.status !== 404) return byHandle;
  }

  const searchTerm = hints.searchFallback ?? hints.handle;
  if (searchTerm) {
    const bySearch = await searchChannelByName(YT_KEY, searchTerm);
    if (bySearch.ok) return { ok: true, info: toChannelInfo(bySearch.item) };
    return bySearch;
  }

  return { ok: false, error: "Channel not found", status: 404 };
}
