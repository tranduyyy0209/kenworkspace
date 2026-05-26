import type { Browser, Locator, Page } from "playwright-core";
import { randInt, randomPauseMs } from "@/lib/dolphin/human-random";
import {
  approachClickLocator,
  dwellReadPage,
} from "@/lib/dolphin/playwright-human-macro";
import { wiggleMouseHuman } from "@/lib/dolphin/playwright-human-typing";
import { resolvePreplyAutomationContext } from "@/lib/dolphin/preply-automation-context";

async function humanWait(minMs: number, maxMs: number): Promise<void> {
  await new Promise<void>((r) => setTimeout(r, randomPauseMs(minMs, maxMs)));
}

/** Sidebar control that opens the in-classroom chat panel (Preply DS IconButton). */
export const PREPLY_CLASSROOM_CHAT_TOGGLE_QA_ID = "chat-in-classroom";

/** In-lesson chat composer (`placeholder="Your message"`). */
export const PREPLY_CLASSROOM_MESSAGE_FIELD_QA_ID = "message_field";

export function isPreplyMessagesUrl(url: string): boolean {
  return /\/messages/i.test(url);
}

/** Live lesson UI (not the separate Messages product area). */
export function isPreplyClassroomUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./i, "");
    if (!/(^|\.)preply\.com$/i.test(host)) return false;
    if (isPreplyMessagesUrl(url)) return false;
    return (
      /\/lesson/i.test(u.pathname) ||
      /\/classroom/i.test(u.pathname) ||
      /\/learn\//i.test(u.pathname) ||
      /\/video/i.test(u.pathname) ||
      /\/home/i.test(u.pathname)
    );
  } catch {
    return /preply\.com/i.test(url) && !/\/messages/i.test(url);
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
    .or(page.locator("textarea:visible"))
    .or(page.getByRole("textbox", { name: /message|chat/i }))
    .first();
}

export function preplyClassroomChatToggle(page: Page): Locator {
  return page
    .locator(`[data-qa-id="${PREPLY_CLASSROOM_CHAT_TOGGLE_QA_ID}"]`)
    .or(page.locator(`#${PREPLY_CLASSROOM_CHAT_TOGGLE_QA_ID}`))
    .or(
      page
        .getByRole("button", { name: /^chat$/i })
        .filter({ has: page.locator("svg") }),
    )
    .or(page.getByRole("button", { name: /^(open )?chat|messages|lesson chat/i }))
    .first();
}

async function clickPreplyClassroomChatToggle(page: Page): Promise<boolean> {
  const toggle = preplyClassroomChatToggle(page);
  if (await toggle.isVisible({ timeout: 12_000 }).catch(() => false)) {
    await approachClickLocator(page, toggle, { timeout: 14_000 });
    return true;
  }

  return page.evaluate((qaId) => {
    const el = document.querySelector(
      `[data-qa-id="${qaId}"]`,
    ) as HTMLElement | null;
    if (!el) return false;
    el.click();
    return true;
  }, PREPLY_CLASSROOM_CHAT_TOGGLE_QA_ID);
}

/** Open the in-classroom chat drawer/panel if the composer is not visible yet. */
export async function ensurePreplyClassroomChatOpen(page: Page): Promise<Locator> {
  page.setDefaultTimeout(60_000);
  let composer = preplyClassroomChatComposer(page);
  if (await composer.isVisible({ timeout: 4_000 }).catch(() => false)) {
    return composer;
  }

  const opened = await clickPreplyClassroomChatToggle(page);
  if (!opened) {
    throw new Error(
      `Classroom chat icon not found ([data-qa-id="${PREPLY_CLASSROOM_CHAT_TOGGLE_QA_ID}"]).`,
    );
  }
  await humanWait(600, 2_200);

  composer = preplyClassroomChatComposer(page);
  await composer.waitFor({ state: "visible", timeout: 55_000 });
  return composer;
}

export async function findPreplyClassroomPage(context: {
  pages: () => Page[];
}): Promise<Page | null> {
  const pages = context.pages().filter((p) => !p.isClosed());
  for (const page of pages) {
    if (isPreplyMessagesUrl(page.url())) continue;
    if (!/preply\.com/i.test(page.url())) continue;
    const messageField = page.locator(
      `textarea[data-qa-id="${PREPLY_CLASSROOM_MESSAGE_FIELD_QA_ID}"]`,
    );
    if (await messageField.isVisible({ timeout: 2_000 }).catch(() => false)) {
      return page;
    }
  }
  for (const page of pages) {
    if (isPreplyMessagesUrl(page.url())) continue;
    if (!/preply\.com/i.test(page.url())) continue;
    const chatIcon = page.locator(
      `[data-qa-id="${PREPLY_CLASSROOM_CHAT_TOGGLE_QA_ID}"]`,
    );
    if (await chatIcon.isVisible({ timeout: 1_500 }).catch(() => false)) {
      return page;
    }
  }
  for (const page of pages) {
    if (isPreplyMessagesUrl(page.url())) continue;
    if (isPreplyClassroomUrl(page.url())) return page;
  }
  return null;
}

/** Home hub → Join lesson / Enter classroom (×2) on the same tab. */
export async function tapPreplyLiveLessonCtaTwice(page: Page): Promise<void> {
  const name = /join lesson|enter classroom/i;
  const cta = page
    .getByRole("button", { name })
    .or(page.getByRole("link", { name }))
    .first();
  await approachClickLocator(page, cta, { timeout: 52_000 });
  await humanWait(randInt(1_400, 2_200), randInt(4_800, 7_500));
  if (Math.random() < 0.62) {
    await wiggleMouseHuman(page).catch(() => {});
  }
  await approachClickLocator(page, cta, { timeout: 72_000 });
  await humanWait(randInt(900, 2_400), randInt(2_600, 5_200));
}

/**
 * `lessonPage` should already be on Preply home; returns that tab in the classroom with chat open.
 */
export async function enterPreplyClassroomWithChat(
  lessonPage: Page,
): Promise<Page> {
  await tapPreplyLiveLessonCtaTwice(lessonPage);
  await ensurePreplyClassroomChatOpen(lessonPage);
  if (Math.random() < 0.44) {
    await dwellReadPage(lessonPage, { weight: "light" }).catch(() => {});
  }
  return lessonPage;
}

export async function preparePreplyClassroomChatSurface(
  browser: Browser,
  startUrl: string,
): Promise<Page> {
  const context = await resolvePreplyAutomationContext(browser);
  const { acquirePreplyLessonPage } = await import(
    "@/lib/dolphin/preply-automation-page"
  );
  const lessonPage = await acquirePreplyLessonPage(context, startUrl);
  lessonPage.setDefaultTimeout(120_000);
  await humanWait(randInt(1_100, 2_400), randInt(2_800, 4_200));
  if (Math.random() < 0.55) {
    await dwellReadPage(lessonPage, { weight: "light" }).catch(() => {});
  }
  return enterPreplyClassroomWithChat(lessonPage);
}
