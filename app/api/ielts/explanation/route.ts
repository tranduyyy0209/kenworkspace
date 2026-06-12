import { NextResponse } from "next/server";
import { z } from "zod";
import {
  explanationCacheKey,
  parseExplanation,
} from "@/lib/ielts-explanation/parse-explanation";
import type {
  ExplanationApiError,
  ExplanationApiResponse,
} from "@/lib/ielts-explanation/types";
import { getSupabaseServiceClient } from "@/lib/supabase-server";

const ENGNOVATE_EXPLAIN_URL =
  "https://engnovate.com/wp-admin/admin-ajax.php";
const FETCH_TIMEOUT_MS = 12_000;

const memoryCache = new Map<
  string,
  { at: number; data: ExplanationApiResponse["data"] }
>();
const MEMORY_CACHE_TTL_MS = 1000 * 60 * 60 * 24;

const requestSchema = z.object({
  testId: z.string().min(1),
  sectionId: z.string().min(1),
  partNumber: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  questionNumberInSection: z.number().int().min(1),
  questionNumber: z.number().int().min(1).optional(),
  nonce: z.string().min(1).optional(),
});

type EngnovateExplainResponse = {
  success?: boolean;
  data?: string;
};

function jsonError(
  error: string,
  status: number,
  retryable = false,
): NextResponse<ExplanationApiError> {
  return NextResponse.json(
    { success: false, error, retryable },
    { status },
  );
}

function readMemoryCache(key: string) {
  const hit = memoryCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > MEMORY_CACHE_TTL_MS) {
    memoryCache.delete(key);
    return null;
  }
  return hit.data;
}

function writeMemoryCache(key: string, data: ExplanationApiResponse["data"]) {
  memoryCache.set(key, { at: Date.now(), data });
  if (memoryCache.size > 400) {
    const first = memoryCache.keys().next().value;
    if (first) memoryCache.delete(first);
  }
}

async function readDbCache(key: string) {
  const db = getSupabaseServiceClient();
  if (!db) return null;
  const { data, error } = await db
    .from("ielts_explanation_cache")
    .select("parsed")
    .eq("cache_key", key)
    .maybeSingle();
  if (error || !data?.parsed) return null;
  return data.parsed as ExplanationApiResponse["data"];
}

async function writeDbCache(
  key: string,
  params: z.infer<typeof requestSchema>,
  parsed: ExplanationApiResponse["data"],
  rawText: string,
) {
  const db = getSupabaseServiceClient();
  if (!db) return;
  await db.from("ielts_explanation_cache").upsert(
    {
      cache_key: key,
      test_id: params.testId,
      section_id: params.sectionId,
      part_number: params.partNumber,
      question_number_in_section: params.questionNumberInSection,
      parsed,
      raw_text: rawText,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "cache_key" },
  );
}

async function fetchEngnovateExplanation(
  params: z.infer<typeof requestSchema>,
): Promise<{ raw: string } | { error: string; retryable: boolean }> {
  const nonce =
    params.nonce?.trim() ||
    process.env.ENGNOVATE_READING_EXPLAIN_NONCE?.trim() ||
    "";

  if (!nonce) {
    return {
      error: "Missing explanation nonce (pass nonce or set ENGNOVATE_READING_EXPLAIN_NONCE).",
      retryable: false,
    };
  }

  const body = new URLSearchParams({
    action: "explain_ielts_reading_answer",
    ielts_reading_test_nonce: nonce,
    section_id: params.sectionId,
    question_number_in_section: String(params.questionNumberInSection),
    test_id: params.testId,
    part_number: String(params.partNumber),
  });

  try {
    const res = await fetch(ENGNOVATE_EXPLAIN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json, text/plain, */*",
      },
      body,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (!res.ok) {
      return {
        error: `Explanation provider returned HTTP ${res.status}.`,
        retryable: res.status >= 500 || res.status === 429,
      };
    }

    const payload = (await res.json()) as EngnovateExplainResponse;
    if (!payload.success || typeof payload.data !== "string") {
      return {
        error: "Explanation provider returned an empty or invalid response.",
        retryable: true,
      };
    }

    return { raw: payload.data };
  } catch (err) {
    const message =
      err instanceof Error && err.name === "TimeoutError"
        ? "Explanation request timed out."
        : "Could not reach explanation provider.";
    return { error: message, retryable: true };
  }
}

export async function POST(req: Request) {
  try {
    const json = await req.json();
    const parsedBody = requestSchema.safeParse(json);
    if (!parsedBody.success) {
      return jsonError("Invalid request payload.", 400, false);
    }

    const params = parsedBody.data;
    const cacheKey = explanationCacheKey(params);

    const memHit = readMemoryCache(cacheKey);
    if (memHit) {
      const response: ExplanationApiResponse = {
        success: true,
        data: memHit,
        cached: true,
      };
      return NextResponse.json(response);
    }

    const dbHit = await readDbCache(cacheKey);
    if (dbHit) {
      writeMemoryCache(cacheKey, dbHit);
      const response: ExplanationApiResponse = {
        success: true,
        data: dbHit,
        cached: true,
      };
      return NextResponse.json(response);
    }

    const fetched = await fetchEngnovateExplanation(params);
    if ("error" in fetched) {
      return jsonError(fetched.error, fetched.retryable ? 502 : 400, fetched.retryable);
    }

    const structured = parseExplanation(
      fetched.raw,
      params.questionNumber ?? params.questionNumberInSection,
    );

    writeMemoryCache(cacheKey, structured);
    void writeDbCache(cacheKey, params, structured, fetched.raw);

    const response: ExplanationApiResponse = {
      success: true,
      data: structured,
      cached: false,
    };
    return NextResponse.json(response);
  } catch {
    return jsonError("Unexpected server error.", 500, true);
  }
}
