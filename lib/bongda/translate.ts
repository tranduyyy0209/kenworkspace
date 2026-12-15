/**
 * Free Vietnamese → English translation through Google's public web
 * translator endpoint (the one Chrome's "Translate page" uses). No API key
 * and no cost, but unofficial: it can rate-limit, so callers cache results.
 */

const ENDPOINT = "https://translate.googleapis.com/translate_a/single?client=gtx&dt=t";
/** Characters per request (the endpoint accepts more; this stays safe). */
const MAX_CHARS = 4500;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Pause between requests, so a long story does not look like a burst. */
const GAP_MS = 300;
/** Waits before retrying a refused request (Google answers 429 to bursts). */
const RETRY_MS = [1500, 4000];

async function translateChunk(text: string, sl: string, tl: string): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    let status = 0;
    try {
      const res = await fetch(`${ENDPOINT}&sl=${sl}&tl=${tl}`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body: new URLSearchParams({ q: text }),
        // A stalled request must not hold the whole list up.
        signal: AbortSignal.timeout(10_000),
      });
      status = res.status;
      if (res.ok) {
        const j = (await res.json()) as [Array<[string | null]> | null];
        return (j[0] ?? []).map((s) => s?.[0] ?? "").join("");
      }
    } catch {
      status = -1; // network error
    }
    const retryable = status === -1 || status === 429 || status >= 500;
    if (!retryable || attempt >= RETRY_MS.length) {
      throw new Error(status === -1 ? "network error" : `Translate HTTP ${status}`);
    }
    await sleep(RETRY_MS[attempt]!);
  }
}

/**
 * Translate segments, keeping their order. Segments are sent many per
 * request, one per line; if the line count comes back different, that
 * batch is retried one segment at a time.
 */
export async function translateSegments(segments: string[], sl = "vi", tl = "en"): Promise<string[]> {
  const clean = segments.map((s) => s.replace(/\s*\n+\s*/g, " ").trim());
  const out: string[] = new Array(clean.length).fill("");
  let batch: number[] = [];
  let requests = 0;
  let size = 0;

  const flush = async () => {
    if (batch.length === 0) return;
    const idx = batch;
    batch = [];
    size = 0;
    const text = idx.map((i) => clean[i]).join("\n");
    if (requests++ > 0) await sleep(GAP_MS);
    const lines = (await translateChunk(text, sl, tl)).split("\n");
    if (lines.length === idx.length) {
      idx.forEach((i, k) => (out[i] = lines[k]!.trim()));
      return;
    }
    for (const i of idx) {
      await sleep(GAP_MS);
      out[i] = (await translateChunk(clean[i]!, sl, tl)).trim();
    }
  };

  for (let i = 0; i < clean.length; i++) {
    if (!clean[i]) continue;
    if (size + clean[i]!.length + 1 > MAX_CHARS) await flush();
    batch.push(i);
    size += clean[i]!.length + 1;
  }
  await flush();
  return out;
}

/** After Google refuses (429 "Sorry" page), skip it for a while instead of waiting on retries. */
const GOOGLE_COOLDOWN_MS = 15 * 60_000;
let googleBlockedUntil = 0;

/**
 * Translate list titles: Google's free translator first; when it refuses,
 * OpenAI (titles are short, so a whole list costs about a cent).
 */
export async function translateTitles(titles: string[]): Promise<string[]> {
  if (Date.now() >= googleBlockedUntil) {
    try {
      return await translateSegments(titles);
    } catch (e) {
      googleBlockedUntil = Date.now() + GOOGLE_COOLDOWN_MS;
      console.warn("[translate] Google refused, using OpenAI:", e instanceof Error ? e.message : e);
    }
  }
  const { aiTranslateSegments } = await import("@/lib/bongda/ai-translate");
  const { recordOpenAiSpend } = await import("@/lib/openai-usage-budget");
  const ai = await aiTranslateSegments(titles, "news");
  await recordOpenAiSpend(ai.usd).catch(() => undefined);
  return ai.segments;
}
