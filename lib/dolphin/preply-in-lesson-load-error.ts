/** Map API / client errors for Preply in-lesson chat generation. */
export function formatPreplyInLessonLoadError(
  raw: string | null | undefined,
  fallback: string,
): string {
  const msg = raw?.trim();
  if (!msg) return fallback;
  const lower = msg.toLowerCase();
  if (lower.includes("sign in required") || lower.includes("unauthorized")) {
    return "Sign in required — reload the page after logging in as duykfc.";
  }
  if (lower.includes("openai features are limited") || lower.includes("openai_access_denied")) {
    return "This account is not on the OpenAI allowlist (duykfc).";
  }
  if (lower.includes("missing openai_api_key")) {
    return "Server missing OPENAI_API_KEY — check Netlify env vars.";
  }
  if (lower.includes("insufficient_quota") || lower.includes("quota exceeded")) {
    return msg;
  }
  if (lower.includes("timed out") || lower.includes("abort")) {
    return "Timed out — lesson chat can take 1–2 minutes. Try again or pick another subject.";
  }
  if (msg === "Invalid response" || msg === "Network error" || msg === "Request failed") {
    return fallback;
  }
  return msg;
}
