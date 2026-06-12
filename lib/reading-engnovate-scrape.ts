import type { EngnovateReadingSubmitResponse } from "@/lib/ielts-explanation/map-submit-results";
import type { ReadingEngnovateTestMeta } from "@/lib/reading-engnovate-explanation-ids";

const ENGNOVATE_AJAX_URL = "https://engnovate.com/wp-admin/admin-ajax.php";

const ENGNOVATE_FETCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};

/** e.g. cambridge-20 + test-4 → cambridge-ielts-20-academic-reading-test-4 */
export function readingEngnovatePageSlug(setId: string, testId: string): string {
  const book = setId.match(/^cambridge-(\d+)$/)?.[1];
  const test = testId.match(/^test-(\d+)$/)?.[1];
  if (!book || !test) {
    throw new Error(`Invalid reading test ids: ${setId}/${testId}`);
  }
  return `cambridge-ielts-${book}-academic-reading-test-${test}`;
}

export function readingEngnovatePageUrl(setId: string, testId: string): string {
  return `https://engnovate.com/ielts-reading-tests/${readingEngnovatePageSlug(setId, testId)}/`;
}

export function parseReadingEngnovateMetaFromHtml(html: string): ReadingEngnovateTestMeta | null {
  const postId = html.match(/name="post_id"\s+value="(\d+)"/)?.[1];
  const nonce = html.match(/name="ielts_reading_test_nonce"\s+value="([^"]+)"/)?.[1];

  const pairs: Array<{ qNum: number; fieldName: string }> = [];
  const seen = new Set<string>();
  const re =
    /ielts-reading-question-number">(\d+)<\/strong>[\s\S]*?name="(ielts_reading_answer_\d+_\d+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const fieldName = m[2];
    if (seen.has(fieldName)) continue;
    seen.add(fieldName);
    pairs.push({ qNum: Number(m[1]), fieldName });
  }

  if (!postId || pairs.length === 0) return null;

  const questions = pairs.map(({ qNum, fieldName }) => {
    const [, sectionId, sectionQ] =
      fieldName.match(/ielts_reading_answer_(\d+)_(\d+)/) ?? [];
    return {
      questionNumber: qNum,
      sectionId: sectionId ?? "",
      questionNumberInSection: Number(sectionQ) || 0,
      fieldName,
    };
  });

  return {
    postId,
    ...(nonce ? { nonce } : {}),
    questions,
  };
}

export async function fetchReadingEngnovateMetaFromWeb(
  setId: string,
  testId: string,
  timeoutMs = 20_000,
): Promise<ReadingEngnovateTestMeta> {
  const url = readingEngnovatePageUrl(setId, testId);
  const res = await fetch(url, {
    headers: ENGNOVATE_FETCH_HEADERS,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (res.status === 403) {
    const { fetchReadingEngnovateMetaViaBrowser } = await import(
      "./reading-engnovate-browser"
    );
    return fetchReadingEngnovateMetaViaBrowser(setId, testId);
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  const html = await res.text();
  const meta = parseReadingEngnovateMetaFromHtml(html);
  if (!meta) {
    throw new Error(`Could not parse engnovate meta from ${url}`);
  }
  return meta;
}

export function buildEngnovateSubmitBodyFromMeta(
  meta: ReadingEngnovateTestMeta,
  answers: Record<number, string>,
  timeTakenSeconds = 0,
  nonceOverride?: string,
): URLSearchParams {
  const nonce =
    nonceOverride?.trim() ||
    meta.nonce?.trim() ||
    process.env.ENGNOVATE_READING_EXPLAIN_NONCE?.trim() ||
    "";

  const body = new URLSearchParams({
    action: "process_ielts_reading_test",
    ielts_reading_test_nonce: nonce,
    post_id: meta.postId,
    time_taken_seconds: String(Math.max(0, Math.floor(timeTakenSeconds))),
  });

  for (const q of meta.questions) {
    body.set(q.fieldName, answers[q.questionNumber]?.trim() ?? "");
  }

  return body;
}

export async function fetchEngnovateReadingSubmitResults(
  meta: ReadingEngnovateTestMeta,
  answers: Record<number, string> = {},
  options?: { nonce?: string; timeoutMs?: number },
): Promise<EngnovateReadingSubmitResponse> {
  const body = buildEngnovateSubmitBodyFromMeta(
    meta,
    answers,
    0,
    options?.nonce,
  );
  if (!body.get("ielts_reading_test_nonce")) {
    throw new Error(
      "Missing nonce (set ENGNOVATE_READING_EXPLAIN_NONCE or pass --nonce).",
    );
  }

  const res = await fetch(ENGNOVATE_AJAX_URL, {
    method: "POST",
    headers: {
      ...ENGNOVATE_FETCH_HEADERS,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json, text/plain, */*",
      Origin: "https://engnovate.com",
      Referer: "https://engnovate.com/",
    },
    body,
    signal: AbortSignal.timeout(options?.timeoutMs ?? 20_000),
  });

  if (!res.ok) {
    throw new Error(`Engnovate submit returned HTTP ${res.status}.`);
  }

  const payload = (await res.json()) as {
    success?: boolean;
    data?: EngnovateReadingSubmitResponse;
  };

  if (!payload.success || !payload.data?.results?.length) {
    throw new Error("Engnovate submit returned an invalid response.");
  }

  return payload.data;
}
