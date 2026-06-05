import type { BrowserContext, Page } from "playwright-core";
import { isPreplyTutorPublicProfileUrl } from "@/lib/dolphin/preply-catalog-save-tutors";
import { isPreplyMessagesUrl } from "@/lib/dolphin/preply-classroom-chat";

function openPreplyPages(context: BrowserContext): Page[] {
  return context.pages().filter((p) => !p.isClosed());
}

/** Any open Preply tab (tutor profile, catalog, home, classroom, …). */
export function findAnyPreplyPage(context: BrowserContext): Page | null {
  for (const page of openPreplyPages(context)) {
    if (/preply\.com/i.test(page.url())) return page;
  }
  return null;
}

/** Open Preply Messages tab if present. */
export function findPreplyMessagesPage(context: BrowserContext): Page | null {
  for (const page of openPreplyPages(context)) {
    if (isPreplyMessagesUrl(page.url())) return page;
  }
  return null;
}

function isPreplyLessonShellUrl(url: string): boolean {
  if (isPreplyMessagesUrl(url)) return false;
  if (!/preply\.com/i.test(url)) return false;
  if (isPreplyTutorPublicProfileUrl(url)) return false;
  if (/\/online\/[^/?#]+-tutors/i.test(url)) return false;
  return true;
}

/** Preply home / lesson / classroom tab — not Messages, tutor profile, or catalog. */
export function findPreplyLessonShellPage(context: BrowserContext): Page | null {
  for (const page of openPreplyPages(context)) {
    if (isPreplyLessonShellUrl(page.url())) return page;
  }
  return null;
}

async function gotoPreplyHome(page: Page, homeUrl: string): Promise<void> {
  page.setDefaultTimeout(120_000);
  await page.goto(homeUrl, {
    waitUntil: "domcontentloaded",
    timeout: 92_000,
  });
  await page.bringToFront().catch(() => {});
}

export type AcquirePreplyLessonPageOpts = {
  /** Fresh tab on `…/{locale}/home` so Join lesson is always visible. */
  preferNewTab?: boolean;
};

/**
 * Preply lesson chats: land on `…/{locale}/home` first.
 * Default `preferNewTab` opens a new tab (Join lesson button on home).
 */
export async function acquirePreplyLessonPage(
  context: BrowserContext,
  startUrl: string,
  existing?: Page | null,
  opts?: AcquirePreplyLessonPageOpts,
): Promise<Page> {
  if (opts?.preferNewTab) {
    const page = await context.newPage();
    await gotoPreplyHome(page, startUrl);
    return page;
  }

  let page: Page | null =
    existing && !existing.isClosed()
      ? existing
      : findAnyPreplyPage(context) ??
        openPreplyPages(context)[0] ??
        null;

  if (!page) {
    page = await context.newPage();
  }

  await gotoPreplyHome(page, startUrl);
  return page;
}

/** One Messages tab per profile for pretrial hello flows. */
export async function acquirePreplyMessagesPage(
  context: BrowserContext,
  messagesUrl: string,
  existing?: Page | null,
): Promise<Page> {
  if (existing && !existing.isClosed()) {
    if (!isPreplyMessagesUrl(existing.url())) {
      await existing.goto(messagesUrl, {
        waitUntil: "domcontentloaded",
        timeout: 92_000,
      });
    }
    return existing;
  }

  const messages = findPreplyMessagesPage(context);
  if (messages) {
    if (messages.url() !== messagesUrl) {
      await messages.goto(messagesUrl, {
        waitUntil: "domcontentloaded",
        timeout: 92_000,
      });
    }
    return messages;
  }

  const shell = findPreplyLessonShellPage(context);
  if (shell) {
    await shell.goto(messagesUrl, {
      waitUntil: "domcontentloaded",
      timeout: 92_000,
    });
    return shell;
  }

  const page = await context.newPage();
  page.setDefaultTimeout(120_000);
  await page.goto(messagesUrl, {
    waitUntil: "domcontentloaded",
    timeout: 92_000,
  });
  return page;
}
