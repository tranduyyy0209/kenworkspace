import type { EngnovateReadingSubmitResponse } from "@/lib/ielts-explanation/map-submit-results";

const ENGNOVATE_AJAX_URL = "https://engnovate.com/wp-admin/admin-ajax.php";

const ENGNOVATE_FETCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};

export type ListeningEngnovateQuestionField = {
  questionNumber: number;
  sectionId: string;
  questionNumberInSection: number;
  fieldName: string;
};

export type ListeningEngnovateTestMeta = {
  postId: string;
  nonce?: string;
  categoryType: string;
  refererPath: string;
  action: string;
  questions: ListeningEngnovateQuestionField[];
};

const LISTENING_SUBMIT_ACTIONS = [
  "process_ielts_listening_test",
  "save_learner_ielts_listening_test_progress",
] as const;

/** e.g. cambridge-10 + test-1 → cambridge-ielts-10-academic-listening-test-1 */
export function listeningEngnovatePageSlug(setId: string, testId: string): string {
  const book = setId.match(/^cambridge-(\d+)$/)?.[1];
  const test = testId.match(/^test-(\d+)$/)?.[1];
  if (!book || !test) {
    throw new Error(`Invalid listening test ids: ${setId}/${testId}`);
  }
  return `cambridge-ielts-${book}-academic-listening-test-${test}`;
}

export function listeningEngnovatePageUrl(setId: string, testId: string): string {
  return `https://engnovate.com/ielts-listening-tests/${listeningEngnovatePageSlug(setId, testId)}/`;
}

function parseListeningAnswerFieldName(
  fieldName: string,
): { sectionId: string; questionNumberInSection: number } | null {
  const match = fieldName.match(/^ielts_listening_answer_(\d+)_(\d+)$/);
  if (!match) return null;
  return {
    sectionId: match[1],
    questionNumberInSection: Number(match[2]) || 0,
  };
}

function collectListeningFieldsInOrder(html: string): string[] {
  const seen = new Set<string>();
  const fields: string[] = [];
  const re = /name="(ielts_listening_answer_\d+_\d+)"/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const fieldName = match[1];
    if (seen.has(fieldName)) continue;
    seen.add(fieldName);
    fields.push(fieldName);
  }
  return fields;
}

export function parseListeningEngnovateMetaFromHtml(
  html: string,
  setId: string,
  testId: string,
): ListeningEngnovateTestMeta | null {
  const postId = html.match(/name="post_id"\s+value="(\d+)"/)?.[1];
  const nonce = html.match(/name="ielts_listening_test_nonce"\s+value="([^"]+)"/)?.[1];
  const categoryType =
    html.match(/name="category_type"\s+value="([^"]+)"/)?.[1] ?? "cambridge-academic";
  const action =
    html.match(/name="action"\s+value="([^"]+)"/)?.[1] ??
    LISTENING_SUBMIT_ACTIONS[0];

  const paired: Array<{ qNum: number; fieldName: string }> = [];
  const seen = new Set<string>();
  const pairedRes = [
    /ielts-listening-question-number">\s*(\d+)\s*<\/strong>[\s\S]*?name="(ielts_listening_answer_\d+_\d+)"/gi,
    /ielts_listening_question_number[^>]*>\s*(\d+)\s*<[\s\S]*?name="(ielts_listening_answer_\d+_\d+)"/gi,
  ];
  for (const re of pairedRes) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const fieldName = m[2];
      if (seen.has(fieldName)) continue;
      seen.add(fieldName);
      paired.push({ qNum: Number(m[1]), fieldName });
    }
  }

  const fieldNames =
    paired.length > 0
      ? paired
          .sort((a, b) => a.qNum - b.qNum)
          .map((row) => row.fieldName)
      : collectListeningFieldsInOrder(html);

  if (!postId || fieldNames.length === 0) return null;

  const questions: ListeningEngnovateQuestionField[] = fieldNames.map(
    (fieldName, index) => {
      const parsed = parseListeningAnswerFieldName(fieldName);
      const pairedRow = paired.find((row) => row.fieldName === fieldName);
      return {
        questionNumber: pairedRow?.qNum ?? index + 1,
        sectionId: parsed?.sectionId ?? "",
        questionNumberInSection: parsed?.questionNumberInSection ?? index + 1,
        fieldName,
      };
    },
  );

  questions.sort((a, b) => a.questionNumber - b.questionNumber);

  return {
    postId,
    ...(nonce ? { nonce } : {}),
    categoryType,
    refererPath: `/ielts-listening-tests/${listeningEngnovatePageSlug(setId, testId)}/`,
    action,
    questions,
  };
}

export function buildListeningEngnovateSubmitBody(
  meta: ListeningEngnovateTestMeta,
  answers: Record<number, string> = {},
  options?: { nonce?: string; timeTakenSeconds?: number; action?: string },
): URLSearchParams {
  const nonce =
    options?.nonce?.trim() ||
    meta.nonce?.trim() ||
    process.env.ENGNOVATE_LISTENING_TEST_NONCE?.trim() ||
    "";

  const body = new URLSearchParams({
    action: options?.action ?? meta.action ?? LISTENING_SUBMIT_ACTIONS[0],
    ielts_listening_test_nonce: nonce,
    _wp_http_referer: meta.refererPath,
    post_id: meta.postId,
    category_type: meta.categoryType,
    time_taken_seconds: String(Math.max(0, Math.floor(options?.timeTakenSeconds ?? 0))),
  });

  for (const q of meta.questions) {
    body.set(q.fieldName, answers[q.questionNumber]?.trim() ?? "");
  }

  return body;
}

export async function postListeningEngnovateSubmit(
  body: URLSearchParams,
  options?: { timeoutMs?: number },
): Promise<EngnovateReadingSubmitResponse> {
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
    throw new Error(`Engnovate listening submit returned HTTP ${res.status}.`);
  }

  const payload = (await res.json()) as {
    success?: boolean;
    data?: EngnovateReadingSubmitResponse;
  };

  if (!payload.success || !payload.data?.results?.length) {
    throw new Error("Engnovate listening submit returned an invalid response.");
  }

  return payload.data;
}
