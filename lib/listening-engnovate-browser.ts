import { chromium, type Page } from "playwright";
import type { EngnovateReadingSubmitResponse } from "@/lib/ielts-explanation/map-submit-results";
import type { EngnovateListeningEvidenceRow } from "@/lib/engnovate-listening-generated/evidence";
import {
  buildListeningExplainBody,
  buildListeningExplainRequests,
  postListeningExplainInPage,
} from "@/lib/listening-engnovate-explain";
import { resolveListeningExplainParams } from "@/lib/listening-engnovate-mapping";
import {
  buildListeningEngnovateSubmitBody,
  type ListeningEngnovateTestMeta,
  listeningEngnovatePageUrl,
  parseListeningEngnovateMetaFromHtml,
} from "@/lib/listening-engnovate-scrape";

const CHALLENGE_TITLE = "Checking your browser";
const PAGE_TIMEOUT_MS = 120_000;

async function safePageContent(page: Page): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      await page.waitForLoadState("domcontentloaded", { timeout: 8_000 }).catch(() => undefined);
      return await page.content();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!/navigating|changing the content/i.test(message) || attempt >= 9) {
        throw err;
      }
      await page.waitForTimeout(900);
    }
  }
  throw new Error("Could not read engnovate page content.");
}

async function waitForEngnovateListeningPage(
  page: Page,
  url: string,
  setId: string,
  testId: string,
): Promise<{ html: string; meta: ListeningEngnovateTestMeta }> {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: PAGE_TIMEOUT_MS });

  const deadline = Date.now() + PAGE_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const title = await page.title();
    if (!title.includes(CHALLENGE_TITLE)) {
      try {
        await page.waitForSelector('input[name="post_id"]', {
          timeout: 8_000,
          state: "attached",
        });
      } catch {
        /* hashcash may still be resolving */
      }
      const html = await safePageContent(page);
      const meta = parseListeningEngnovateMetaFromHtml(html, setId, testId);
      if (html.includes('name="post_id"') && meta) {
        return { html, meta };
      }
    }

    const humanCheck = page.getByLabel("I am human");
    if (await humanCheck.isVisible({ timeout: 500 }).catch(() => false)) {
      await humanCheck.click().catch(() => undefined);
    }

    await page.waitForTimeout(1500);
  }

  throw new Error(`Timed out waiting for engnovate listening page: ${url}`);
}

async function postListeningSubmitInPage(
  page: Page,
  body: URLSearchParams,
): Promise<EngnovateReadingSubmitResponse> {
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
    throw new Error(`Engnovate listening submit returned HTTP ${result.status}.`);
  }

  let parsed: { success?: boolean; data?: EngnovateReadingSubmitResponse };
  try {
    parsed = JSON.parse(result.text) as typeof parsed;
  } catch {
    throw new Error("Engnovate listening submit returned non-JSON response.");
  }

  if (!parsed.success || !parsed.data?.results?.length) {
    throw new Error("Engnovate listening submit returned an invalid response.");
  }

  return parsed.data;
}

export type ImportListeningAnswersViaBrowserResult = {
  meta: ListeningEngnovateTestMeta;
  submit: EngnovateReadingSubmitResponse;
};

/** Bypass wp.com hashcash challenge for offline listening answer import. */
export async function importListeningAnswersViaBrowser(
  setId: string,
  testId: string,
  options?: {
    answers?: Record<number, string>;
    nonce?: string;
    timeTakenSeconds?: number;
  },
): Promise<ImportListeningAnswersViaBrowserResult> {
  const url = listeningEngnovatePageUrl(setId, testId);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      locale: "en-US",
    });

    const { meta: scraped } = await waitForEngnovateListeningPage(
      page,
      url,
      setId,
      testId,
    );

    const meta: ListeningEngnovateTestMeta = {
      ...scraped,
      nonce: options?.nonce ?? scraped.nonce,
    };

    const body = buildListeningEngnovateSubmitBody(meta, options?.answers ?? {}, {
      nonce: options?.nonce,
      timeTakenSeconds: options?.timeTakenSeconds ?? 0,
    });
    if (!body.get("ielts_listening_test_nonce")) {
      throw new Error(
        "Missing nonce after browser scrape (set ENGNOVATE_LISTENING_TEST_NONCE or pass --nonce).",
      );
    }

    const submit = await postListeningSubmitInPage(page, body);
    return { meta, submit };
  } finally {
    await browser.close();
  }
}

export function attachListeningQuestionMeta(
  imported: Record<number, EngnovateListeningEvidenceRow>,
  meta: ListeningEngnovateTestMeta,
): Record<number, EngnovateListeningEvidenceRow> {
  const out: Record<number, EngnovateListeningEvidenceRow> = { ...imported };

  for (let globalQuestionNumber = 1; globalQuestionNumber <= 40; globalQuestionNumber += 1) {
    const row = out[globalQuestionNumber];
    if (!row) continue;
    const params = resolveListeningExplainParams(
      globalQuestionNumber,
      meta.questions,
    );
    if (!params) continue;
    out[globalQuestionNumber] = {
      ...row,
      sectionId: params.sectionId,
      questionNumberInSection: params.questionNumberInSection,
      partNumber: params.partNumber,
    };
  }

  return out;
}

/** Optional offline enrich: fetch explain_ielts_listening_answer for each question. */
export async function enrichListeningEvidenceWithDetailsViaBrowser(
  setId: string,
  testId: string,
  imported: Record<number, EngnovateListeningEvidenceRow>,
  options?: {
    nonce?: string;
    delayMs?: number;
    onlyQuestions?: number[];
    maxRetries?: number;
  },
): Promise<Record<number, EngnovateListeningEvidenceRow>> {
  const url = listeningEngnovatePageUrl(setId, testId);
  const browser = await chromium.launch({ headless: true });
  const delayMs = Math.max(0, options?.delayMs ?? 2500);
  const maxRetries = Math.max(1, options?.maxRetries ?? 4);

  async function fetchDetailWithRetry(
    page: Page,
    body: URLSearchParams,
    qNum: number,
  ): Promise<string> {
    let lastErr: unknown;
    for (let attempt = 0; attempt < maxRetries; attempt += 1) {
      try {
        return await postListeningExplainInPage(page, body);
      } catch (err) {
        lastErr = err;
        const message = err instanceof Error ? err.message : String(err);
        const is429 = /\b429\b/.test(message);
        if (!is429 || attempt >= maxRetries - 1) throw err;
        const backoffMs = delayMs * (attempt + 2) + 4000;
        console.warn(
          `  Q${qNum} rate-limited (429), retry ${attempt + 2}/${maxRetries} in ${(backoffMs / 1000).toFixed(0)}s…`,
        );
        await page.waitForTimeout(backoffMs);
      }
    }
    throw lastErr;
  }

  try {
    const page = await browser.newPage({
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      locale: "en-US",
    });

    const { meta: scraped } = await waitForEngnovateListeningPage(
      page,
      url,
      setId,
      testId,
    );
    const meta: ListeningEngnovateTestMeta = {
      ...scraped,
      nonce: options?.nonce ?? scraped.nonce,
    };
    if (!meta.nonce) {
      throw new Error(
        "Missing nonce for explain import (set ENGNOVATE_LISTENING_TEST_NONCE or pass --nonce).",
      );
    }

    const rows = attachListeningQuestionMeta(imported, meta);
    let questionNumbers = Object.keys(rows)
      .map(Number)
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    if (options?.onlyQuestions?.length) {
      const allow = new Set(options.onlyQuestions);
      questionNumbers = questionNumbers.filter((q) => allow.has(q));
    }
    const requests = buildListeningExplainRequests(meta, questionNumbers);

    for (let i = 0; i < requests.length; i += 1) {
      const request = requests[i];
      const qNum = request.globalQuestionNumber;
      if (rows[qNum]?.detailedExplanation?.trim()) {
        console.log(`  [${i + 1}/${requests.length}] Q${qNum} detail skip (already have)`);
        continue;
      }
      try {
        const body = buildListeningExplainBody(meta, request, options?.nonce);
        const detailedExplanation = await fetchDetailWithRetry(page, body, qNum);
        rows[qNum] = {
          ...rows[qNum],
          sectionId: request.sectionId,
          questionNumberInSection: request.questionNumberInSection,
          partNumber: request.partNumber,
          detailedExplanation,
        };
        console.log(`  [${i + 1}/${requests.length}] Q${qNum} detail OK`);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`  [${i + 1}/${requests.length}] Q${qNum} detail FAIL: ${message}`);
      }
      if (i < requests.length - 1 && delayMs > 0) {
        await page.waitForTimeout(delayMs);
      }
    }

    return rows;
  } finally {
    await browser.close();
  }
}
