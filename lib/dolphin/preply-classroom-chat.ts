import type { Browser, Locator, Page } from "playwright-core";
import { randInt, randomPauseMs } from "@/lib/dolphin/human-random";
import { resolvePreplyAutomationContext } from "@/lib/dolphin/preply-automation-context";

async function humanWait(minMs: number, maxMs: number): Promise<void> {
  await new Promise<void>((r) => setTimeout(r, randomPauseMs(minMs, maxMs)));
}

/** In-lesson chat composer (`placeholder="Your message"`). */
export const PREPLY_CLASSROOM_MESSAGE_FIELD_QA_ID = "message_field";

/** After Dolphin opens, user joins lesson and opens chat manually before automation types. */
const DEFAULT_MANUAL_CHAT_PREP_SEC = 90;

function parseManualChatPrepSec(): number {
  const raw =
    (typeof process !== "undefined" &&
      process.env.NEXT_PUBLIC_PREPLY_MANUAL_CHAT_PREP_SEC?.trim()) ||
    "";
  const sec = raw ? Number.parseInt(raw, 10) : DEFAULT_MANUAL_CHAT_PREP_SEC;
  if (!Number.isFinite(sec)) return DEFAULT_MANUAL_CHAT_PREP_SEC;
  return Math.min(300, Math.max(30, sec));
}

/** Wall-clock time for tutor/student to Join lesson + open in-classroom chat (default 90s). */
export const PREPLY_MANUAL_CHAT_PREP_MS = parseManualChatPrepSec() * 1000;

export function preplyManualChatPrepSec(): number {
  return Math.round(PREPLY_MANUAL_CHAT_PREP_MS / 1000);
}

export const PREPLY_CLASSROOM_CHAT_NOT_OPEN_ERROR =
  "Open in-classroom chat first (message field visible) on this Dolphin profile, then start again.";

export function isPreplyMessagesUrl(url: string): boolean {
  return /\/messages/i.test(url);
}

/** URL path includes classroom-v2 (lobby or live lesson). */
export function isPreplyClassroomV2Url(url: string): boolean {
  try {
    return /\/classroom-v2\//i.test(new URL(url).pathname);
  } catch {
    return /\/classroom-v2\//i.test(url);
  }
}

export function preplyClassroomChatComposer(page: Page): Locator {
  const qa = PREPLY_CLASSROOM_MESSAGE_FIELD_QA_ID;
  return page
    .locator(`textarea[data-qa-id="${qa}"]`)
    .or(page.locator(`[data-qa-id="${qa}"]`))
    .or(page.getByPlaceholder(/^your message$/i))
    .or(page.locator('[data-qa-id*="chat-input" i]'))
    .or(page.locator('[data-qa-id*="message-input" i]'))
    .or(
      page.getByPlaceholder(
        /type a message|write a message|send a message|message\.\.\./i,
      ),
    )
    .or(page.locator("textarea"))
    .or(page.getByRole("textbox", { name: /message|chat/i }))
    .first();
}

export async function isPreplyClassroomComposerVisible(
  page: Page,
  opts?: { timeoutMs?: number },
): Promise<boolean> {
  const timeoutMs = opts?.timeoutMs ?? 1_500;
  return preplyClassroomChatComposer(page)
    .isVisible({ timeout: timeoutMs })
    .catch(() => false);
}

/** Chat composer is visible and ready on this tab (no join / open-chat automation). */
export async function isPreplyClassroomChatReady(page: Page): Promise<boolean> {
  return isPreplyClassroomComposerVisible(page);
}

function listPreplyTabs(context: { pages: () => Page[] }): Page[] {
  return context.pages().filter((p) => {
    if (p.isClosed()) return false;
    if (!/preply\.com/i.test(p.url())) return false;
    if (isPreplyMessagesUrl(p.url())) return false;
    return true;
  });
}

/** First Preply tab (any lesson shell) with the in-classroom chat input visible. */
export async function findPreplyClassroomPageWithOpenChat(context: {
  pages: () => Page[];
}): Promise<Page | null> {
  for (const page of listPreplyTabs(context)) {
    if (await isPreplyClassroomComposerVisible(page, { timeoutMs: 900 })) {
      return page;
    }
  }
  return null;
}

/** @deprecated Prefer {@link findPreplyClassroomPageWithOpenChat}. */
export async function findPreplyClassroomPage(context: {
  pages: () => Page[];
}): Promise<Page | null> {
  return findPreplyClassroomPageWithOpenChat(context);
}

function formatOpenPreplyTabUrls(context: { pages: () => Page[] }): string {
  const urls = listPreplyTabs(context).map((p) => p.url());
  return urls.length > 0 ? urls.join(", ") : "(no Preply lesson tabs)";
}

/**
 * Wait for the in-classroom chat composer on this tab.
 * Does not join lesson, enter classroom, or click the chat icon.
 */
export async function ensurePreplyClassroomChatOpen(
  page: Page,
  opts?: { composerTimeoutMs?: number },
): Promise<Locator> {
  const composerTimeoutMs = opts?.composerTimeoutMs ?? 22_000;
  page.setDefaultTimeout(Math.min(60_000, composerTimeoutMs + 8_000));
  const composer = preplyClassroomChatComposer(page);
  try {
    await composer.waitFor({ state: "visible", timeout: composerTimeoutMs });
    return composer;
  } catch {
    throw new Error(
      `${PREPLY_CLASSROOM_CHAT_NOT_OPEN_ERROR} (tab: ${page.url()}, [data-qa-id="${PREPLY_CLASSROOM_MESSAGE_FIELD_QA_ID}"] not visible).`,
    );
  }
}

/** Find a tab with chat already open; does not navigate or join lesson. */
export async function acquirePreplyClassroomChatPage(
  browser: Browser,
  opts?: { composerTimeoutMs?: number },
): Promise<Page> {
  const context = await resolvePreplyAutomationContext(browser);
  const page = await findPreplyClassroomPageWithOpenChat(context);
  if (!page) {
    throw new Error(
      `${PREPLY_CLASSROOM_CHAT_NOT_OPEN_ERROR} Open tabs: ${formatOpenPreplyTabUrls(context)}`,
    );
  }
  page.setDefaultTimeout(60_000);
  await ensurePreplyClassroomChatOpen(page, opts);
  return page;
}

/**
 * Paired lesson chat: user opens in-classroom chat manually on each profile first.
 * `startUrl` is ignored (kept for API compatibility).
 */
export async function preparePreplyClassroomChatSurface(
  browser: Browser,
  _startUrl?: string,
  opts?: { composerTimeoutMs?: number },
): Promise<Page> {
  void _startUrl;
  await humanWait(randInt(300, 800), randInt(600, 1_200));
  return acquirePreplyClassroomChatPage(browser, opts);
}

/** @deprecated Join flow removed — only verifies composer on the given tab. */
export async function ensurePreplyClassroomJoined(
  lessonPage: Page,
  opts?: { composerTimeoutMs?: number },
): Promise<Page> {
  lessonPage.setDefaultTimeout(60_000);
  await ensurePreplyClassroomChatOpen(lessonPage, {
    composerTimeoutMs: opts?.composerTimeoutMs ?? 22_000,
  });
  return lessonPage;
}

/** @deprecated Use {@link acquirePreplyClassroomChatPage}. */
export async function enterPreplyClassroomWithChat(
  lessonPage: Page,
  opts?: { composerTimeoutMs?: number },
): Promise<Page> {
  return ensurePreplyClassroomJoined(lessonPage, opts);
}
