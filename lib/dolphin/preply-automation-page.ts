import type { BrowserContext, Page } from "playwright-core";
import {
  findPreplyClassroomPage,
  isPreplyClassroomUrl,
  isPreplyMessagesUrl,
} from "@/lib/dolphin/preply-classroom-chat";

function openPreplyPages(context: BrowserContext): Page[] {
  return context.pages().filter((p) => !p.isClosed());
}

/** Open Preply Messages tab if present. */
export function findPreplyMessagesPage(context: BrowserContext): Page | null {
  for (const page of openPreplyPages(context)) {
    if (isPreplyMessagesUrl(page.url())) return page;
  }
  return null;
}

/** Any Preply tab except Messages (home / lesson / classroom). */
export function findPreplyLessonShellPage(context: BrowserContext): Page | null {
  for (const page of openPreplyPages(context)) {
    if (isPreplyMessagesUrl(page.url())) continue;
    if (/preply\.com/i.test(page.url())) return page;
  }
  return null;
}

/**
 * One lesson/classroom tab per profile — reuse across retries and API calls
 * instead of opening a new tab on every failure.
 */
export async function acquirePreplyLessonPage(
  context: BrowserContext,
  startUrl: string,
  existing?: Page | null,
): Promise<Page> {
  if (existing && !existing.isClosed()) {
    return existing;
  }

  const classroom = await findPreplyClassroomPage(context);
  if (classroom) return classroom;

  const shell = findPreplyLessonShellPage(context);
  if (shell) {
    if (!isPreplyClassroomUrl(shell.url()) || shell.url() !== startUrl) {
      await shell.goto(startUrl, {
        waitUntil: "domcontentloaded",
        timeout: 92_000,
      });
    }
    return shell;
  }

  const page = await context.newPage();
  page.setDefaultTimeout(120_000);
  await page.goto(startUrl, {
    waitUntil: "domcontentloaded",
    timeout: 92_000,
  });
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
