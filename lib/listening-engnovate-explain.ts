import type { ListeningEngnovateTestMeta } from "./listening-engnovate-scrape";
import { resolveListeningExplainParams } from "./listening-engnovate-mapping";

export type ListeningExplainRequest = {
  sectionId: string;
  questionNumberInSection: number;
  partNumber: 1 | 2 | 3 | 4;
  testId: string;
  globalQuestionNumber: number;
};

export function buildListeningExplainRequests(
  meta: ListeningEngnovateTestMeta,
  globalQuestionNumbers: number[],
): ListeningExplainRequest[] {
  const out: ListeningExplainRequest[] = [];
  for (const globalQuestionNumber of globalQuestionNumbers) {
    const params = resolveListeningExplainParams(
      globalQuestionNumber,
      meta.questions,
    );
    if (!params) continue;
    out.push({
      ...params,
      testId: meta.postId,
      globalQuestionNumber,
    });
  }
  return out;
}

export function buildListeningExplainBody(
  meta: ListeningEngnovateTestMeta,
  request: ListeningExplainRequest,
  nonceOverride?: string,
): URLSearchParams {
  const nonce =
    nonceOverride?.trim() ||
    meta.nonce?.trim() ||
    process.env.ENGNOVATE_LISTENING_TEST_NONCE?.trim() ||
    "";

  return new URLSearchParams({
    action: "explain_ielts_listening_answer",
    ielts_listening_test_nonce: nonce,
    section_id: request.sectionId,
    question_number_in_section: String(request.questionNumberInSection),
    test_id: request.testId,
    part_number: String(request.partNumber),
  });
}

export async function postListeningExplainInPage(
  page: import("playwright").Page,
  body: URLSearchParams,
): Promise<string> {
  const bodyStr = body.toString();
  const result = await page.evaluate(async (payload) => {
    const res = await fetch("/wp-admin/admin-ajax.php", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json, text/plain, */*",
      },
      body: payload,
    });
    return { ok: res.ok, status: res.status, text: await res.text() };
  }, bodyStr);

  if (!result.ok) {
    throw new Error(`Engnovate listening explain returned HTTP ${result.status}.`);
  }

  let parsed: { success?: boolean; data?: string };
  try {
    parsed = JSON.parse(result.text) as typeof parsed;
  } catch {
    throw new Error("Engnovate listening explain returned non-JSON response.");
  }

  if (!parsed.success || typeof parsed.data !== "string" || !parsed.data.trim()) {
    throw new Error("Engnovate listening explain returned an invalid response.");
  }

  return parsed.data.trim();
}
