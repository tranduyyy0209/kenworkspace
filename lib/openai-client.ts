import "server-only";

import OpenAI from "openai";
import {
  assertWithinDailyBudget,
  OpenAiBudgetExceededError,
  recordOpenAiSpend,
} from "@/lib/openai-usage-budget";

/**
 * Every server-side OpenAI client comes from here. Each request is checked
 * against the daily budget first, and every chat / Responses / embeddings
 * reply is priced from the tokens it reports and added to the day's spend.
 * Before this, only voice, Whisper and translation were counted, so most of
 * the real spend (Writing feedback, Speaking scoring…) was invisible.
 *
 * Whisper and TTS are not priced here (their replies carry no token counts):
 * their routes record them by minute / character as before.
 */

/** USD per 1M tokens: [input, cached input, output]. Approximate list prices. */
const TEXT_PRICES: Record<string, [number, number, number]> = {
  "gpt-4o-mini": [0.15, 0.075, 0.6],
  "gpt-4o": [2.5, 1.25, 10],
  "gpt-4.1-nano": [0.1, 0.025, 0.4],
  "gpt-4.1-mini": [0.4, 0.1, 1.6],
  "gpt-4.1": [2, 0.5, 8],
  "gpt-audio": [2.5, 2.5, 10],
  "gpt-5-nano": [0.05, 0.005, 0.4],
  "gpt-5-mini": [0.25, 0.025, 2],
  "gpt-5": [1.25, 0.125, 10],
  "text-embedding-3-small": [0.02, 0.02, 0],
  "text-embedding-3-large": [0.13, 0.13, 0],
};
/** Audio tokens in the gpt-audio models: [input, output]. */
const AUDIO_PRICES: [number, number] = [32, 64];
/** Unknown model: price it like gpt-4o so the cap errs on the safe side. */
const FALLBACK: [number, number, number] = [2.5, 1.25, 10];

function textPrices(model: string): [number, number, number] {
  // Longest key that prefixes the model ("gpt-4o-mini-2024…" → gpt-4o-mini).
  let best: string | null = null;
  for (const k of Object.keys(TEXT_PRICES)) {
    if (model.startsWith(k) && (!best || k.length > best.length)) best = k;
  }
  return best ? TEXT_PRICES[best]! : FALLBACK;
}

type Usage = {
  prompt_tokens?: number;
  completion_tokens?: number;
  input_tokens?: number;
  output_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number; audio_tokens?: number };
  input_tokens_details?: { cached_tokens?: number };
  completion_tokens_details?: { audio_tokens?: number };
};

function priceOpenAiUsage(model: string, usage: Usage): number {
  const [inP, cachedP, outP] = textPrices(model);
  const input = usage.prompt_tokens ?? usage.input_tokens ?? 0;
  const output = usage.completion_tokens ?? usage.output_tokens ?? 0;
  const cached = usage.prompt_tokens_details?.cached_tokens ?? usage.input_tokens_details?.cached_tokens ?? 0;
  const audioIn = usage.prompt_tokens_details?.audio_tokens ?? 0;
  const audioOut = usage.completion_tokens_details?.audio_tokens ?? 0;
  const textIn = Math.max(0, input - cached - audioIn);
  const textOut = Math.max(0, output - audioOut);
  return (
    (textIn * inP + cached * cachedP + textOut * outP + audioIn * AUDIO_PRICES[0] + audioOut * AUDIO_PRICES[1]) /
    1_000_000
  );
}

/** Endpoints whose replies report token usage. */
const METERED = /\/(chat\/completions|responses|embeddings)(\?|$)/;

async function record(model: string, usage: Usage | null | undefined): Promise<void> {
  if (!usage) return;
  const usd = priceOpenAiUsage(model, usage);
  if (usd > 0) await recordOpenAiSpend(usd, model).catch(() => undefined);
}

/** Reads the usage from a streamed reply (the chunk that carries `usage`). */
async function recordFromStream(stream: ReadableStream<Uint8Array>, fallbackModel: string): Promise<void> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let model = fallbackModel;
  let usage: Usage | null = null;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith("data:")) continue;
        const json = line.slice(5).trim();
        if (!json || json === "[DONE]") continue;
        try {
          const chunk = JSON.parse(json) as { model?: string; usage?: Usage | null; response?: { usage?: Usage; model?: string } };
          if (chunk.model) model = chunk.model;
          if (chunk.usage) usage = chunk.usage;
          if (chunk.response?.usage) usage = chunk.response.usage;
        } catch {
          /* partial or non-JSON line */
        }
      }
    }
  } catch {
    /* the reader was cancelled */
  }
  await record(model, usage);
}

const meteredFetch: typeof fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const metered = METERED.test(url);
  let body = init?.body;
  let model = "?";

  if (metered || /\/audio\//.test(url)) {
    try {
      await assertWithinDailyBudget();
    } catch (err) {
      if (err instanceof OpenAiBudgetExceededError) {
        // 402 is not retried by the SDK; routes show the message as an error.
        return new Response(JSON.stringify({ error: { message: err.message, code: err.code, type: "budget" } }), {
          status: 402,
          headers: { "content-type": "application/json" },
        });
      }
      throw err;
    }
  }

  if (metered && typeof body === "string") {
    try {
      const json = JSON.parse(body) as { model?: string; stream?: boolean; stream_options?: object };
      model = json.model ?? model;
      // Ask streamed chat replies to end with a usage chunk, so they are priced too.
      if (json.stream && /chat\/completions/.test(url) && !json.stream_options) {
        body = JSON.stringify({ ...json, stream_options: { include_usage: true } });
      }
    } catch {
      /* not JSON */
    }
  }

  const res = await fetch(input, body === init?.body ? init : { ...init, body });
  if (!metered || !res.ok) return res;

  const type = res.headers.get("content-type") ?? "";
  if (type.includes("text/event-stream") && res.body) {
    const [forCaller, forMeter] = res.body.tee();
    void recordFromStream(forMeter, model);
    return new Response(forCaller, { status: res.status, statusText: res.statusText, headers: res.headers });
  }
  if (type.includes("application/json")) {
    try {
      const json = (await res.clone().json()) as { model?: string; usage?: Usage };
      await record(json.model ?? model, json.usage);
    } catch {
      /* unreadable: not priced */
    }
  }
  return res;
};

type OpenAiOptions = ConstructorParameters<typeof OpenAI>[0];

/**
 * On Netlify a request is cut off at ~30 s and the browser gets an HTML 504.
 * The SDK's own default is to wait 10 minutes and retry twice, so a slow call
 * always ended that way. There, wait at most 25 s per call (one retry, for
 * quick failures such as a 429), so the route can still answer with its own
 * error. Local dev keeps the SDK defaults. A call can pass its own values.
 */
const ON_SERVERLESS = Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY);
const SERVERLESS_DEFAULTS: OpenAiOptions = ON_SERVERLESS ? { timeout: 25_000, maxRetries: 1 } : {};

/** `new OpenAI(...)` with the daily budget check and spend recording. */
export function createOpenAI(options: OpenAiOptions = {}): OpenAI {
  return new OpenAI({ ...SERVERLESS_DEFAULTS, ...options, fetch: meteredFetch });
}
