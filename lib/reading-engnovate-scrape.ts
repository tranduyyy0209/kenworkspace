import type { ReadingEngnovateTestMeta } from "@/lib/reading-engnovate-explanation-ids";

/** e.g. cambridge-20 + test-4 → cambridge-ielts-20-academic-reading-test-4 */
function readingEngnovatePageSlug(setId: string, testId: string): string {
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
