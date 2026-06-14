/**
 * Read YouTube API key at request time.
 * Module-level `process.env.YOUTUBE_API_KEY` can be inlined as undefined during
 * `next build` on Netlify when the var is Functions-scoped only (not Builds).
 */
export function getYoutubeApiKey(): string | undefined {
  const key = process.env["YOUTUBE_API_KEY"];
  if (typeof key !== "string") return undefined;
  const trimmed = key.trim();
  return trimmed.length > 0 ? trimmed : undefined;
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
    if (reason === "quotaExceeded") {
      return message || "YouTube API daily quota exceeded.";
    }
    if (message) detail = message;
  } catch {
    if (text) detail = `${detail}: ${text.slice(0, 240)}`;
  }
  return detail;
}
