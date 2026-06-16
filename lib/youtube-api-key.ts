/**
 * Read YouTube API key at request time.
 * Use string concat for the env name so Next.js does not inline `undefined` during
 * `next build` when the var is Functions-scoped only (not Builds) on Netlify.
 */
const YT_KEY_ENV = "YOUTUBE" + "_API_KEY";

function sanitizeApiKey(raw: string | undefined): string | undefined {
  if (typeof raw !== "string") return undefined;
  let trimmed = raw.trim();
  // Common paste mistakes in Netlify / .env UI
  trimmed = trimmed.replace(/^["']|["']$/g, "");
  const prefixed = trimmed.match(/^(?:YOUTUBE_API_KEY|GOOGLE_API_KEY)\s*=\s*(.+)$/i);
  if (prefixed?.[1]) trimmed = prefixed[1].trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function getYoutubeApiKey(): string | undefined {
  const key =
    sanitizeApiKey(process.env[YT_KEY_ENV]) ??
    sanitizeApiKey(process.env.GOOGLE_YOUTUBE_API_KEY);
  return key;
}

export const YOUTUBE_KEY_MISSING_MESSAGE =
  "YOUTUBE_API_KEY not configured on server. Netlify: Environment variables → scope must include Functions (and Builds), then redeploy.";

/** Parse Google YouTube Data API error JSON for clearer deploy/debug messages. */
export function parseYoutubeGoogleApiError(text: string, httpStatus: number): string {
  let detail = `YouTube API error (${httpStatus})`;
  try {
    const j = JSON.parse(text) as {
      error?: {
        message?: string;
        errors?: Array<{ reason?: string }>;
      };
    };
    const reason = j.error?.errors?.[0]?.reason ?? "";
    const message = j.error?.message ?? "";
    if (reason === "keyInvalid") {
      return message || "YouTube API key is invalid.";
    }
    if (
      reason === "ipRefererBlocked" ||
      /referer|referrer/i.test(message)
    ) {
      return "YouTube API key has HTTP referrer restriction — create a server key with no referrer limit for Netlify Functions.";
    }
    if (reason === "accessNotConfigured" || /has not been used|is disabled/i.test(message)) {
      return "YouTube Data API v3 is not enabled for this API key — enable it in Google Cloud Console → APIs & Services.";
    }
    if (reason === "quotaExceeded") {
      return message || "YouTube API daily quota exceeded.";
    }
    if (message) detail = message;
  } catch {
    if (text) detail = `${detail}: ${text.slice(0, 240)}`;
  }
  return detail;
}

/** Lightweight probe for /api/youtube/status — search.list (1 result). */
export async function probeYoutubeApiKey(
  apiKey: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const params = new URLSearchParams({
    part: "snippet",
    q: "english",
    type: "video",
    maxResults: "1",
    key: apiKey,
  });
  const res = await fetch(
    `https://www.googleapis.com/youtube/v3/search?${params}`,
    { signal: AbortSignal.timeout(12_000) },
  );
  const text = await res.text();
  if (!res.ok) {
    return { ok: false, error: parseYoutubeGoogleApiError(text, res.status) };
  }
  return { ok: true };
}
