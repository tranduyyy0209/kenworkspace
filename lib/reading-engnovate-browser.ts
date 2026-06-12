import { chromium, type Page } from "playwright";
import type { EngnovateReadingSubmitResponse } from "@/lib/ielts-explanation/map-submit-results";
import type { ReadingEngnovateTestMeta } from "@/lib/reading-engnovate-explanation-ids";
import {
  buildEngnovateSubmitBodyFromMeta,
  parseReadingEngnovateMetaFromHtml,
  readingEngnovatePageUrl,
} from "@/lib/reading-engnovate-scrape";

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

async function waitForEngnovateReadingPage(page: Page, url: string): Promise<string> {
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
      if (
        html.includes('name="post_id"') &&
        html.includes("ielts_reading_answer_")
      ) {
        return html;
      }
    }

    const humanCheck = page.getByLabel("I am human");
    if (await humanCheck.isVisible({ timeout: 500 }).catch(() => false)) {
      await humanCheck.click().catch(() => undefined);
    }

    await page.waitForTimeout(1500);
  }

  throw new Error(`Timed out waiting for engnovate reading page: ${url}`);
}

async function postEngnovateSubmitInPage(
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
    throw new Error(`Engnovate submit returned HTTP ${result.status}.`);
  }

  let parsed: { success?: boolean; data?: EngnovateReadingSubmitResponse };
  try {
    parsed = JSON.parse(result.text) as typeof parsed;
  } catch {
    throw new Error("Engnovate submit returned non-JSON response.");
  }

  if (!parsed.success || !parsed.data?.results?.length) {
    throw new Error("Engnovate submit returned an invalid response.");
  }

  return parsed.data;
}

export type ImportReadingEvidenceViaBrowserResult = {
  meta: ReadingEngnovateTestMeta;
  submit: EngnovateReadingSubmitResponse;
};

/** Bypass wp.com hashcash challenge for offline import scripts. */
export async function importReadingEvidenceViaBrowser(
  setId: string,
  testId: string,
  options?: {
    meta?: ReadingEngnovateTestMeta | null;
    answers?: Record<number, string>;
    nonce?: string;
  },
): Promise<ImportReadingEvidenceViaBrowserResult> {
  const url = readingEngnovatePageUrl(setId, testId);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      locale: "en-US",
    });

    const html = await waitForEngnovateReadingPage(page, url);
    const scraped = parseReadingEngnovateMetaFromHtml(html);
    if (!scraped) {
      throw new Error(`Could not parse engnovate meta from ${url}`);
    }

    const meta: ReadingEngnovateTestMeta = options?.meta
      ? {
          ...options.meta,
          postId: options.meta.postId || scraped.postId,
          nonce: options.nonce ?? scraped.nonce ?? options.meta.nonce,
          questions:
            options.meta.questions.length > 0
              ? options.meta.questions
              : scraped.questions,
        }
      : scraped;

    const body = buildEngnovateSubmitBodyFromMeta(
      meta,
      options?.answers ?? {},
      0,
      options?.nonce,
    );
    if (!body.get("ielts_reading_test_nonce")) {
      throw new Error(
        "Missing nonce after browser scrape (set ENGNOVATE_READING_EXPLAIN_NONCE or pass --nonce).",
      );
    }

    const submit = await postEngnovateSubmitInPage(page, body);
    return { meta, submit };
  } finally {
    await browser.close();
  }
}

export async function fetchReadingEngnovateMetaViaBrowser(
  setId: string,
  testId: string,
): Promise<ReadingEngnovateTestMeta> {
  const { meta } = await importReadingEvidenceViaBrowser(setId, testId);
  return meta;
}
