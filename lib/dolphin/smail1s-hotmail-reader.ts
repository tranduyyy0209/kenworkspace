import type { Page } from "playwright-core";
import { randomPauseMs } from "@/lib/dolphin/human-random";
import { approachClickLocator } from "@/lib/dolphin/playwright-human-macro";
import { DOLPHIN_HOTMAIL_READER_URL } from "@/lib/dolphin/constants";
import {
  typeCredentialLineHuman,
} from "@/lib/dolphin/playwright-human-typing";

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
  log("smail1s: typing account line", line.slice(0, 48) + (line.length > 48 ? "…" : ""));

  const textarea = page.locator("#data").first();
  await textarea.waitFor({ state: "visible", timeout: 18_000 });
  await typeCredentialLineHuman(textarea, line, page);
  log("smail1s: account line complete in #data");
  await new Promise((r) =>
    setTimeout(r, randomPauseMs(450, 1_400)),
  );

  const checkBtn = page
    .getByRole("button", { name: /kiểm tra hộp thư/i })
    .or(page.locator("button").filter({ hasText: /kiểm tra hộp thư/i }))
    .first();

  await checkBtn.waitFor({ state: "visible", timeout: 12_000 });
  await approachClickLocator(page, checkBtn, { timeout: 14_000 });
  log("smail1s: clicked Kiểm tra hộp thư");
}

/**
 * Opens smail1s.com in its own tab (never shares a tab with Preply).
 * The tab is left open for manual inbox review — do not close or navigate away.
 */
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
    log("smail1s: opening dedicated reader tab", DOLPHIN_HOTMAIL_READER_URL);
    await page.goto(DOLPHIN_HOTMAIL_READER_URL, {
      waitUntil: "domcontentloaded",
      timeout: 22_000,
    });
  }
  await submitSmail1sMailboxCheck(page, accountLine, log);
  log("smail1s: tab left open (do not close)");
}
