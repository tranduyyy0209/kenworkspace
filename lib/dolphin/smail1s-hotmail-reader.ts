import type { Page } from "playwright-core";
import { approachClickLocator } from "@/lib/dolphin/playwright-human-macro";
import { DOLPHIN_HOTMAIL_READER_URL } from "@/lib/dolphin/constants";

export function isSmail1sReaderUrl(url: string): boolean {
  try {
    return new URL(url).hostname.replace(/^www\./i, "") === "smail1s.com";
  } catch {
    return /smail1s\.com/i.test(url);
  }
}

/** Paste OAuth/Graph account line into smail1s.com and click “Kiểm tra hộp thư”. */
export async function submitSmail1sMailboxCheck(
  page: Page,
  accountLine: string,
  log: (...args: unknown[]) => void,
): Promise<void> {
  const line = accountLine.trim();
  if (!line) {
    throw new Error("smail1s: empty account line");
  }

  page.setDefaultTimeout(30_000);
  log("smail1s: filling account textarea", line.slice(0, 48) + (line.length > 48 ? "…" : ""));

  const textarea = page.locator("#data").first();
  await textarea.waitFor({ state: "visible", timeout: 18_000 });
  await textarea.click({ timeout: 8_000 }).catch(() => {});
  await textarea.fill(line);

  const checkBtn = page
    .getByRole("button", { name: /kiểm tra hộp thư/i })
    .or(page.locator("button").filter({ hasText: /kiểm tra hộp thư/i }))
    .first();

  await checkBtn.waitFor({ state: "visible", timeout: 12_000 });
  await approachClickLocator(page, checkBtn, { timeout: 14_000 });
  log("smail1s: clicked Kiểm tra hộp thư");
}

export async function runSmail1sMailboxCheckInContext(
  context: import("playwright-core").BrowserContext,
  accountLine: string,
  log: (...args: unknown[]) => void,
): Promise<void> {
  const existing = context.pages().find(
    (p) => !p.isClosed() && isSmail1sReaderUrl(p.url()),
  );
  const page = existing ?? (await context.newPage());
  if (!existing) {
    page.setDefaultTimeout(30_000);
    log("smail1s: opening reader", DOLPHIN_HOTMAIL_READER_URL);
    await page.goto(DOLPHIN_HOTMAIL_READER_URL, {
      waitUntil: "domcontentloaded",
      timeout: 22_000,
    });
  }
  await submitSmail1sMailboxCheck(page, accountLine, log);
}
