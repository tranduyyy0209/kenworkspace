import { NextResponse } from "next/server";
import { z } from "zod";
import {
  indexReadingQuestionResults,
  mapEngnovateSubmitResults,
  type EngnovateReadingSubmitResponse,
} from "@/lib/ielts-explanation/map-submit-results";
import type { ParsedExplanation } from "@/lib/ielts-explanation/types";
import {
  buildEngnovateSubmitBody,
  getReadingEngnovateMeta,
} from "@/lib/reading-engnovate-explanation-ids";
import {
  buildLocalReadingSubmitPayload,
  getReadingEvidenceForTest,
  hasFullReadingEvidence,
} from "@/lib/reading-evidence-store";
import { READING_TOTAL_QUESTIONS } from "@/lib/reading-progress";
import { getSupabaseServiceClient } from "@/lib/supabase-server";

const ENGNOVATE_AJAX_URL = "https://engnovate.com/wp-admin/admin-ajax.php";
const FETCH_TIMEOUT_MS = 20_000;

const requestSchema = z.object({
  setId: z.string().min(1),
  testId: z.string().min(1),
  answers: z.record(z.string(), z.string()),
  timeTakenSeconds: z.number().int().min(0).optional(),
  nonce: z.string().min(1).optional(),
});

type ApiSuccess = {
  success: true;
  correctAnswerCount: number;
  totalCount: number;
  results: ReturnType<typeof mapEngnovateSubmitResults>;
  explanationsByQuestion: Record<number, ParsedExplanation>;
  cached?: boolean;
  source?: "bundled" | "database" | "engnovate";
};

type ApiError = {
  success: false;
  error: string;
  retryable?: boolean;
};

function jsonError(error: string, status: number, retryable = false) {
  return NextResponse.json(
    { success: false, error, retryable } satisfies ApiError,
    { status },
  );
}

async function readLegacySubmitCache(cacheKey: string) {
  const db = getSupabaseServiceClient();
  if (!db) return null;
  const { data } = await db
    .from("ielts_explanation_cache")
    .select("parsed")
    .eq("cache_key", cacheKey)
    .maybeSingle();
  if (!data?.parsed || typeof data.parsed !== "object") return null;
  return data.parsed as ApiSuccess;
}

async function writeLegacySubmitCache(
  cacheKey: string,
  payload: ApiSuccess,
  meta: { postId: string },
) {
  const db = getSupabaseServiceClient();
  if (!db) return;
  await db.from("ielts_explanation_cache").upsert(
    {
      cache_key: cacheKey,
      test_id: meta.postId,
      section_id: "submit",
      part_number: 0,
      question_number_in_section: 0,
      parsed: payload,
      raw_text: JSON.stringify(payload.results),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "cache_key" },
  );
}

function answersCacheKey(
  setId: string,
  testId: string,
  answers: Record<number, string>,
): string {
  const normalized = Object.keys(answers)
    .map(Number)
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b)
    .map((q) => `${q}:${(answers[q] ?? "").trim().toLowerCase()}`)
    .join("|");
  return `reading-submit:${setId}:${testId}:${normalized}`;
}

export async function POST(req: Request) {
  try {
    const json = await req.json();
    const parsed = requestSchema.safeParse(json);
    if (!parsed.success) {
      return jsonError("Invalid request payload.", 400, false);
    }

    const { setId, testId, timeTakenSeconds, nonce } = parsed.data;
    const answers = Object.fromEntries(
      Object.entries(parsed.data.answers).map(([k, v]) => [Number(k), v]),
    ) as Record<number, string>;

    const cacheKey = answersCacheKey(setId, testId, answers);
    const legacyCached = await readLegacySubmitCache(cacheKey);
    if (legacyCached) {
      return NextResponse.json({ ...legacyCached, cached: true } satisfies ApiSuccess);
    }

    const evidenceBundle = await getReadingEvidenceForTest(setId, testId);
    if (
      evidenceBundle &&
      hasFullReadingEvidence(evidenceBundle.entries, READING_TOTAL_QUESTIONS)
    ) {
      const local = buildLocalReadingSubmitPayload(
        setId,
        testId,
        answers,
        evidenceBundle.entries,
        evidenceBundle.source,
      );
      if (local) {
        const { source, ...payload } = local;
        return NextResponse.json({ ...payload, source } satisfies ApiSuccess);
      }
    }

    const meta = getReadingEngnovateMeta(setId, testId);
    if (!meta) {
      return jsonError(
        "No imported evidence or engnovate mapping for this reading test yet.",
        404,
        false,
      );
    }

    const body = buildEngnovateSubmitBody(meta, answers, timeTakenSeconds ?? 0, nonce);
    if (!body.get("ielts_reading_test_nonce")) {
      return jsonError(
        "Missing nonce (set ENGNOVATE_READING_EXPLAIN_NONCE or pass nonce).",
        400,
        false,
      );
    }

    let payload: { success?: boolean; data?: EngnovateReadingSubmitResponse };
    try {
      const res = await fetch(ENGNOVATE_AJAX_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json, text/plain, */*",
        },
        body,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      if (!res.ok) {
        return jsonError(
          `Engnovate submit returned HTTP ${res.status}.`,
          502,
          res.status >= 500,
        );
      }

      payload = (await res.json()) as typeof payload;
    } catch (err) {
      const message =
        err instanceof Error && err.name === "TimeoutError"
          ? "Engnovate submit timed out."
          : "Could not reach Engnovate.";
      return jsonError(message, 502, true);
    }

    if (!payload.success || !payload.data?.results?.length) {
      return jsonError("Engnovate submit returned an invalid response.", 502, true);
    }

    const results = mapEngnovateSubmitResults(payload.data);
    const response: ApiSuccess = {
      success: true,
      correctAnswerCount: payload.data.correct_answer_count ?? 0,
      totalCount: results.length,
      results,
      explanationsByQuestion: indexReadingQuestionResults(results),
      source: "engnovate",
    };

    void writeLegacySubmitCache(cacheKey, response, { postId: meta.postId });

    return NextResponse.json(response);
  } catch {
    return jsonError("Unexpected server error.", 500, true);
  }
}
