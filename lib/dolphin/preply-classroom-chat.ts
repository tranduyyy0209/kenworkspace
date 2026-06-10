import type { Browser, Locator, Page } from "playwright-core";
import { randInt, randomPauseMs } from "@/lib/dolphin/human-random";
import { approachClickLocator } from "@/lib/dolphin/playwright-human-macro";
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

/** Pre-join lobby (`classroom-v2`) — Enter classroom, no in-lesson chat yet. */
export function isPreplyClassroomV2Lobby(url: string): boolean {
  try {
    return /\/classroom-v2\//i.test(new URL(url).pathname);
  } catch {
    return /\/classroom-v2\//i.test(url);
  }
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
    return (
      /preply\.com/i.test(url) &&
      !/\/messages/i.test(url) &&
      !/\/tutor\/\d+/i.test(url)
    );
  }
}

export function preplyClassroomChatComposer(page: Page): Locator {
  const qa = PREPLY_CLASSROOM_MESSAGE_FIELD_QA_ID;
  return page
    .locator(`textarea[data-qa-id="${qa}"]:visible`)
    .or(page.locator(`[data-qa-id="${qa}"]:visible`))
    .or(page.getByPlaceholder(/^your message$/i))
    .or(page.locator('[data-qa-id*="chat-input" i]:visible'))
    .or(page.locator('[data-qa-id*="message-input" i]:visible'))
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
export async function ensurePreplyClassroomChatOpen(
  page: Page,
  opts?: { composerTimeoutMs?: number },
): Promise<Locator> {
  const composerTimeoutMs = opts?.composerTimeoutMs ?? 22_000;
  page.setDefaultTimeout(Math.min(60_000, composerTimeoutMs + 8_000));
  let composer = preplyClassroomChatComposer(page);
  if (await composer.isVisible({ timeout: 3_000 }).catch(() => false)) {
    return composer;
  }

  const opened = await clickPreplyClassroomChatToggle(page);
  if (!opened) {
    throw new Error(
      `Classroom chat icon not found ([data-qa-id="${PREPLY_CLASSROOM_CHAT_TOGGLE_QA_ID}"]).`,
    );
  }
  await humanWait(400, 1_200);

  composer = preplyClassroomChatComposer(page);
  await composer.waitFor({ state: "visible", timeout: composerTimeoutMs });
  return composer;
}

export async function findPreplyClassroomPage(context: {
  pages: () => Page[];
}): Promise<Page | null> {
  const pages = context.pages().filter((p) => !p.isClosed());
  for (const page of pages) {
    if (isPreplyMessagesUrl(page.url())) continue;
    if (!/preply\.com/i.test(page.url())) continue;
    if (await isPreplyJoinLessonCtaVisible(page)) continue;
    if (await isPreplyClassroomChatReady(page)) return page;
  }
  return null;
}

/**
 * Home hub sometimes opens Agenda / schedule drawers that cover Join lesson.
 * Best-effort dismiss before tapping the live-lesson CTA.
 */
export async function dismissPreplyHomeObstructions(page: Page): Promise<void> {
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press("Escape").catch(() => {});
    await humanWait(180, 520);
  }
  const close = page
    .getByRole("button", { name: /^(close|back|dismiss|not now|maybe later)$/i })
    .or(page.locator('[aria-label*="close" i]'))
    .first();
  if (await close.isVisible({ timeout: 900 }).catch(() => false)) {
    await close.click({ timeout: 4_000 }).catch(() => {});
    await humanWait(280, 900);
  }
}

function preplyEnterClassroomCta(page: Page): Locator {
  return page
    .getByRole("button", { name: /enter classroom/i })
    .or(page.getByRole("link", { name: /enter classroom/i }))
    .or(page.locator("button").filter({ hasText: /^enter classroom$/i }))
    .or(page.locator("a").filter({ hasText: /^enter classroom$/i }))
    .first();
}

function preplyJoinLessonCta(page: Page): Locator {
  const name = /join lesson|enter classroom/i;
  return page
    .getByRole("button", { name })
    .or(page.getByRole("link", { name }))
    .or(page.locator("button, a").filter({ hasText: /^join lesson$/i }))
    .or(page.locator("button, a").filter({ hasText: /^enter classroom$/i }))
    .first();
}

/** Home / lobby still showing Join lesson or Enter classroom — not in live lesson yet. */
export async function isPreplyJoinLessonCtaVisible(page: Page): Promise<boolean> {
  return preplyJoinLessonCta(page).isVisible({ timeout: 1_400 }).catch(() => false);
}

/**
 * In-lesson chat is usable (composer visible, not stuck on Join screen).
 * Does not open the chat drawer — use ensurePreplyClassroomChatOpen for that.
 */
export async function isPreplyClassroomChatReady(page: Page): Promise<boolean> {
  if (await isPreplyJoinLessonCtaVisible(page)) return false;
  if (isPreplyClassroomV2Lobby(page.url())) return false;
  const composer = preplyClassroomChatComposer(page);
  if (await composer.isVisible({ timeout: 2_200 }).catch(() => false)) {
    return true;
  }
  const toggle = preplyClassroomChatToggle(page);
  return toggle.isVisible({ timeout: 1_800 }).catch(() => false);
}

/** F5 / reload lesson tab before retrying Join or Enter classroom. */
export async function reloadPreplyLessonTab(
  page: Page,
  homeUrl: string,
): Promise<void> {
  const current = page.url();
  const target =
    /preply\.com/i.test(current) &&
    (isPreplyClassroomV2Lobby(current) || /\/home/i.test(current))
      ? current
      : homeUrl;
  try {
    await page.reload({ waitUntil: "domcontentloaded", timeout: 55_000 });
  } catch {
    await page.goto(target, {
      waitUntil: "domcontentloaded",
      timeout: 55_000,
    });
  }
  await humanWait(700, 1_600);
  await dismissPreplyHomeObstructions(page);
}

/** `classroom-v2` lobby — single Enter classroom (not the home double-tap). */
async function tapPreplyEnterClassroomOnce(page: Page): Promise<void> {
  const cta = preplyEnterClassroomCta(page);
  await cta.waitFor({ state: "visible", timeout: 22_000 });
  await cta.scrollIntoViewIfNeeded({ timeout: 12_000 }).catch(() => {});
  try {
    await approachClickLocator(page, cta, { timeout: 18_000, approach: false });
  } catch {
    await cta.click({ timeout: 12_000, force: true });
  }
  await humanWait(1_000, 2_400);
}

/** F5 reloads after a failed Join / Enter classroom lookup (initial try + this many retries). */
export const PREPLY_JOIN_LESSON_F5_RETRIES = 3;

function preplyHomeUrlFromPage(page: Page, fallback = "https://preply.com/en/home"): string {
  try {
    const m = page.url().match(/^(https:\/\/preply\.com\/[a-z]{2})/i);
    return m ? `${m[1]}/home` : fallback;
  } catch {
    return fallback;
  }
}

async function tapPreplyLiveLessonCtaOnce(
  page: Page,
  opts?: { fast?: boolean },
): Promise<void> {
  if (isPreplyClassroomV2Lobby(page.url())) {
    await dismissPreplyHomeObstructions(page);
    await tapPreplyEnterClassroomOnce(page);
    return;
  }

  await dismissPreplyHomeObstructions(page);
  const cta = preplyJoinLessonCta(page);
  await cta.waitFor({ state: "visible", timeout: 22_000 });
  await cta.scrollIntoViewIfNeeded({ timeout: 12_000 }).catch(() => {});
  const clickTimeout = opts?.fast ? 28_000 : 52_000;
  await approachClickLocator(page, cta, { timeout: clickTimeout });
  await humanWait(
    opts?.fast ? randInt(500, 1_100) : randInt(1_400, 2_200),
    opts?.fast ? randInt(1_200, 2_400) : randInt(4_800, 7_500),
  );
  if (!opts?.fast && Math.random() < 0.62) {
    await wiggleMouseHuman(page).catch(() => {});
  }
  await approachClickLocator(page, cta, {
    timeout: opts?.fast ? 32_000 : 72_000,
  });
  await humanWait(
    opts?.fast ? randInt(600, 1_400) : randInt(900, 2_400),
    opts?.fast ? randInt(1_400, 2_800) : randInt(2_600, 5_200),
  );
}

/** Home hub → Join lesson / Enter classroom (×2 on home; once on lobby). F5 retries on UI mismatch. */
export async function tapPreplyLiveLessonCtaTwice(
  page: Page,
  opts?: { fast?: boolean; homeUrl?: string; f5Retries?: number },
): Promise<void> {
  const homeUrl = opts?.homeUrl ?? preplyHomeUrlFromPage(page);
  const f5Retries = opts?.f5Retries ?? PREPLY_JOIN_LESSON_F5_RETRIES;
  const maxAttempts = f5Retries + 1;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await tapPreplyLiveLessonCtaOnce(page, opts);
      return;
    } catch (e) {
      lastError = e;
      if (attempt >= maxAttempts) break;
      console.log(
        `[preply-classroom] Join/Enter CTA not ready (${attempt}/${maxAttempts}) — reloading tab`,
      );
      await reloadPreplyLessonTab(page, homeUrl);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(String(lastError));
}

/**
 * Home / classroom-v2 lobby → live lesson. Retries Join/Enter until chat is ready
 * (fixes student profiles stuck on Join lesson until manual click).
 */
export async function ensurePreplyClassroomJoined(
  lessonPage: Page,
  opts?: { locale?: string; maxAttempts?: number; fast?: boolean },
): Promise<Page> {
  const lo = (opts?.locale ?? "en").replace(/[^a-z]/gi, "").slice(0, 2).toLowerCase();
  const locale = lo.length === 2 ? lo : "en";
  const homeUrl = `https://preply.com/${locale}/home`;
  const maxAttempts = opts?.maxAttempts ?? 5;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      if (await isPreplyClassroomChatReady(lessonPage)) {
        await ensurePreplyClassroomChatOpen(lessonPage, {
          composerTimeoutMs: 22_000,
        });
        if (!(await isPreplyJoinLessonCtaVisible(lessonPage))) {
          return lessonPage;
        }
      }

      const onLobby =
        isPreplyClassroomV2Lobby(lessonPage.url()) ||
        (await isPreplyJoinLessonCtaVisible(lessonPage));

      if (onLobby) {
        await tapPreplyLiveLessonCtaTwice(lessonPage, {
          fast: opts?.fast ?? true,
          homeUrl,
          f5Retries: PREPLY_JOIN_LESSON_F5_RETRIES,
        });
        await humanWait(1_400, 3_400);
      } else {
        await reloadPreplyLessonTab(lessonPage, homeUrl);
      }

      await ensurePreplyClassroomChatOpen(lessonPage, {
        composerTimeoutMs: 22_000,
      });
      if (!(await isPreplyJoinLessonCtaVisible(lessonPage))) {
        return lessonPage;
      }
    } catch (e) {
      lastError = e;
      if (attempt >= maxAttempts) break;
      console.log(
        `[preply-classroom] join retry ${attempt}/${maxAttempts}`,
        e instanceof Error ? e.message : e,
      );
      await reloadPreplyLessonTab(lessonPage, homeUrl);
      await humanWait(900, 2_200);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(
        lastError != null
          ? String(lastError)
          : "Preply classroom join did not complete (Join lesson still visible).",
      );
}

/**
 * Home / classroom-v2 lobby → live lesson + chat. Reloads and retries on failure.
 */
export async function enterPreplyClassroomWithChat(
  lessonPage: Page,
  opts?: { locale?: string; maxAttempts?: number },
): Promise<Page> {
  return ensurePreplyClassroomJoined(lessonPage, {
    locale: opts?.locale,
    maxAttempts: opts?.maxAttempts ?? 5,
    fast: true,
  });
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
  lessonPage.setDefaultTimeout(60_000);
  await humanWait(randInt(600, 1_400), randInt(1_200, 2_200));
  return enterPreplyClassroomWithChat(lessonPage);
}
