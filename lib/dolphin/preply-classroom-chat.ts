import type { Browser, Locator, Page } from "playwright-core";
import { randInt, randomPauseMs } from "@/lib/dolphin/human-random";
import { approachClickLocator } from "@/lib/dolphin/playwright-human-macro";
import { resolvePreplyAutomationContext } from "@/lib/dolphin/preply-automation-context";

async function humanWait(minMs: number, maxMs: number): Promise<void> {
  await new Promise<void>((r) => setTimeout(r, randomPauseMs(minMs, maxMs)));
}

/** Sidebar control that opens the in-classroom chat panel (Preply DS IconButton). */
export const PREPLY_CLASSROOM_CHAT_TOGGLE_QA_ID = "chat-in-classroom";

/** In-lesson chat composer (`placeholder="Your message"`). */
export const PREPLY_CLASSROOM_MESSAGE_FIELD_QA_ID = "message_field";

/** Home hub — upcoming lesson card (`<a role="button">`). */
export const PREPLY_JOIN_LESSON_QA_ID = "next-lesson-join-cta";

/** classroom-v2 lobby — pre-live waiting room (`<button>`). */
export const PREPLY_ENTER_CLASSROOM_QA_ID = "btn-enter-classroom";

export function isPreplyMessagesUrl(url: string): boolean {
  return /\/messages/i.test(url);
}

/** URL path includes classroom-v2 (lobby *or* live lesson — check page state separately). */
export function isPreplyClassroomV2Url(url: string): boolean {
  try {
    return /\/classroom-v2\//i.test(new URL(url).pathname);
  } catch {
    return /\/classroom-v2\//i.test(url);
  }
}

/** @deprecated Prefer {@link isPreplyClassroomV2Url} + {@link isPreplyClassroomV2Lobby}. */
export function isPreplyClassroomV2LobbyUrl(url: string): boolean {
  return isPreplyClassroomV2Url(url);
}

/** Icon exists in DOM (Playwright :visible often false on DS IconButton span). */
export async function preplyClassroomChatToggleInDom(
  page: Page,
): Promise<boolean> {
  return page.evaluate((qaId) => {
    return Boolean(
      document.querySelector(`[data-qa-id="${qaId}"]`) ||
        document.getElementById(qaId),
    );
  }, PREPLY_CLASSROOM_CHAT_TOGGLE_QA_ID);
}

/**
 * **Live lesson** — primary signal is the in-classroom chat icon in the DOM.
 * When true, never re-join, reload, or hunt for Join lesson / Enter classroom.
 */
export async function isPreplyClassroomLiveLesson(page: Page): Promise<boolean> {
  if (isPreplyMessagesUrl(page.url())) return false;

  if (
    await preplyClassroomChatComposer(page)
      .isVisible({ timeout: 900 })
      .catch(() => false)
  ) {
    return true;
  }

  if (await preplyClassroomChatToggleInDom(page)) return true;

  if (
    isPreplyClassroomV2Url(page.url()) ||
    /\/classroom/i.test(page.url())
  ) {
    const mic = page.getByRole("button", { name: /^(mic|microphone|mute)$/i }).first();
    if (await mic.isVisible({ timeout: 700 }).catch(() => false)) return true;
  }

  return false;
}

/**
 * classroom-v2 **waiting room** — `btn-enter-classroom` visible, not live yet.
 * Detects lobby by DOM (not URL alone) so `/chat/room` → classroom-v2 transitions work.
 */
export async function isPreplyClassroomV2Lobby(page: Page): Promise<boolean> {
  if (await isPreplyClassroomLiveLesson(page)) return false;
  if (await preplyEnterClassroomInDom(page)) return true;
  return isPreplyClassroomV2Url(page.url());
}

/** `btn-enter-classroom` in DOM (Playwright :visible often false on Preply DS). */
export async function preplyEnterClassroomInDom(page: Page): Promise<boolean> {
  return page.evaluate((qaId) => {
    return Boolean(
      document.querySelector(`[data-qa-id="${qaId}"]`) ||
        document.querySelector(`[data-testid="${qaId}"]`),
    );
  }, PREPLY_ENTER_CLASSROOM_QA_ID);
}

async function clickPreplyEnterClassroomDom(page: Page): Promise<boolean> {
  return page.evaluate((qaId) => {
    const el =
      document.querySelector(`[data-qa-id="${qaId}"]`) ??
      document.querySelector(`[data-testid="${qaId}"]`);
    if (!(el instanceof HTMLElement)) return false;
    const target = (el.closest("button") ?? el) as HTMLElement;
    target.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    target.click();
    return true;
  }, PREPLY_ENTER_CLASSROOM_QA_ID);
}

/** @deprecated Use {@link isPreplyClassroomV2Lobby}. */
export async function isPreplyClassroomV2PreJoin(page: Page): Promise<boolean> {
  return isPreplyClassroomV2Lobby(page);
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

export function preplyClassroomChatToggle(page: Page): Locator {
  return page
    .locator(`[data-qa-id="${PREPLY_CLASSROOM_CHAT_TOGGLE_QA_ID}"]`)
    .or(page.locator(`#${PREPLY_CLASSROOM_CHAT_TOGGLE_QA_ID}`))
    .or(page.locator('[data-preply-ds-component="IconButton"]#chat-in-classroom'))
    .or(
      page
        .getByRole("button", { name: /^chat$/i })
        .filter({ has: page.locator("svg") }),
    )
    .or(page.getByRole("button", { name: /^(open )?chat|messages|lesson chat/i }))
    .first();
}

async function clickPreplyClassroomChatToggle(page: Page): Promise<boolean> {
  const clickedDom = await page.evaluate((qaId) => {
    const seen = new Set<Element>();
    const tryClick = (el: Element): boolean => {
      if (seen.has(el)) return false;
      seen.add(el);
      const target = (el.closest('[role="button"]') ?? el) as HTMLElement;
      target.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true }),
      );
      target.click();
      return true;
    };

    for (const sel of [`[data-qa-id="${qaId}"]`, `#${qaId}`, `[id="${qaId}"]`]) {
      for (const el of document.querySelectorAll(sel)) {
        if (tryClick(el)) return true;
      }
    }

    for (const label of document.querySelectorAll("p span, p, span")) {
      if (label.textContent?.trim().toLowerCase() !== "chat") continue;
      const flex = label.closest('[data-preply-ds-component="LayoutFlex"]');
      const btn = flex?.querySelector('[role="button"], [data-qa-id]');
      if (btn && tryClick(btn)) return true;
    }
    return false;
  }, PREPLY_CLASSROOM_CHAT_TOGGLE_QA_ID);
  if (clickedDom) return true;

  const toggle = preplyClassroomChatToggle(page);
  if ((await toggle.count()) > 0) {
    try {
      await approachClickLocator(page, toggle, { timeout: 10_000 });
      return true;
    } catch {
      await toggle.first().click({ force: true, timeout: 8_000 }).catch(() => {});
      return true;
    }
  }

  return false;
}

/** Chat side panel open — composer visible or ancestor `data-state="open"`. */
async function isPreplyClassroomChatPanelOpen(page: Page): Promise<boolean> {
  const composer = preplyClassroomChatComposer(page);
  if (await composer.isVisible({ timeout: 1_500 }).catch(() => false)) {
    return true;
  }

  return page.evaluate((qaId) => {
    const el =
      document.querySelector(`[data-qa-id="${qaId}"]`) ??
      document.getElementById(qaId);
    if (!el) return false;
    let node: Element | null = el;
    for (let depth = 0; depth < 10 && node; depth++) {
      const state = node.getAttribute("data-state");
      if (state === "open") return true;
      if (state === "closed") return false;
      node = node.parentElement;
    }
    const field =
      document.querySelector(`[data-qa-id="message_field"]`) ??
      document.querySelector('textarea[placeholder*="message" i]');
    if (field instanceof HTMLElement) {
      const r = field.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }
    return false;
  }, PREPLY_CLASSROOM_CHAT_TOGGLE_QA_ID);
}

/** Poll until live lesson shell (chat icon / composer / mic toolbar). */
async function waitForPreplyClassroomLiveShell(
  page: Page,
  opts?: { timeoutMs?: number },
): Promise<boolean> {
  const deadline = Date.now() + (opts?.timeoutMs ?? 75_000);
  while (Date.now() < deadline) {
    if (await isPreplyClassroomLiveLesson(page)) return true;
    await humanWait(500, 1_000);
  }
  return isPreplyClassroomLiveLesson(page);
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

  if (await isPreplyClassroomChatPanelOpen(page)) {
    composer = preplyClassroomChatComposer(page);
    await composer.waitFor({ state: "visible", timeout: composerTimeoutMs });
    return composer;
  }

  if (!(await preplyClassroomChatToggleInDom(page))) {
    throw new Error(
      `Classroom chat icon not found ([data-qa-id="${PREPLY_CLASSROOM_CHAT_TOGGLE_QA_ID}"]).`,
    );
  }

  const opened = await clickPreplyClassroomChatToggle(page);
  if (!opened) {
    throw new Error(
      `Classroom chat icon found but click failed ([data-qa-id="${PREPLY_CLASSROOM_CHAT_TOGGLE_QA_ID}"]).`,
    );
  }
  await humanWait(400, 1_200);

  composer = preplyClassroomChatComposer(page);
  try {
    await composer.waitFor({ state: "visible", timeout: composerTimeoutMs });
  } catch {
    if (await isPreplyClassroomChatPanelOpen(page)) {
      await composer.waitFor({ state: "attached", timeout: 5_000 });
      return composer;
    }
    throw new Error(
      `Classroom chat opened but message field not visible ([data-qa-id="${PREPLY_CLASSROOM_MESSAGE_FIELD_QA_ID}"]).`,
    );
  }
  return composer;
}

export async function findPreplyClassroomPage(context: {
  pages: () => Page[];
}): Promise<Page | null> {
  const pages = context.pages().filter((p) => !p.isClosed());
  for (const page of pages) {
    if (isPreplyMessagesUrl(page.url())) continue;
    if (!/preply\.com/i.test(page.url())) continue;
    if (await isPreplyClassroomLiveLesson(page)) return page;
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
    .getByRole("button", { name: /^(close|back|dismiss|not now|maybe later|got it)$/i })
    .or(page.locator('[aria-label*="close" i]'))
    .first();
  if (await close.isVisible({ timeout: 900 }).catch(() => false)) {
    await close.click({ timeout: 4_000 }).catch(() => {});
    await humanWait(280, 900);
  }
}

function preplyEnterClassroomCta(page: Page): Locator {
  return page
    .locator(`[data-qa-id="${PREPLY_ENTER_CLASSROOM_QA_ID}"]`)
    .or(page.locator(`[data-testid="${PREPLY_ENTER_CLASSROOM_QA_ID}"]`))
    .or(page.getByRole("button", { name: /^enter classroom$/i }))
    .first();
}

/** Home hub — `next-lesson-join-cta` only (never mixed with Enter classroom). */
function preplyHomeJoinLessonCta(page: Page): Locator {
  return page
    .locator(`[data-qa-id="${PREPLY_JOIN_LESSON_QA_ID}"]`)
    .or(page.getByRole("button", { name: /^join lesson$/i }))
    .or(page.getByRole("link", { name: /^join lesson$/i }))
    .first();
}

/** `next-lesson-join-cta` or any clickable "Join lesson" label in DOM. */
export async function preplyJoinLessonInDom(page: Page): Promise<boolean> {
  return page.evaluate((qaId) => {
    if (document.querySelector(`[data-qa-id="${qaId}"]`)) return true;
    for (const el of document.querySelectorAll(
      "a, button, [role='button']",
    )) {
      if (/^join lesson$/i.test((el.textContent ?? "").trim())) return true;
    }
    return false;
  }, PREPLY_JOIN_LESSON_QA_ID);
}

/** Home hub still showing Join lesson — not in lobby or live lesson yet. */
export async function isPreplyHomeJoinLessonVisible(page: Page): Promise<boolean> {
  if (await isPreplyClassroomLiveLesson(page)) return false;
  if (await isPreplyClassroomV2Lobby(page)) return false;
  if (await preplyJoinLessonInDom(page)) return true;
  return preplyHomeJoinLessonCta(page)
    .isVisible({ timeout: 1_200 })
    .catch(() => false);
}

/** @deprecated Use {@link isPreplyHomeJoinLessonVisible}. */
export async function isPreplyJoinLessonCtaVisible(page: Page): Promise<boolean> {
  return isPreplyHomeJoinLessonVisible(page);
}

/**
 * In-lesson chat is usable (live lesson shell present).
 * Does not open the chat drawer — use ensurePreplyClassroomChatOpen for that.
 */
export async function isPreplyClassroomChatReady(page: Page): Promise<boolean> {
  if (await isPreplyHomeJoinLessonVisible(page)) return false;
  return isPreplyClassroomLiveLesson(page);
}

/** Best-effort Cancel on lobby / permission overlays when join state is wrong. */
export async function clickPreplyClassroomCancelIfVisible(
  page: Page,
): Promise<boolean> {
  const cancel = page
    .getByRole("button", { name: /^cancel$/i })
    .or(page.getByRole("link", { name: /^cancel$/i }))
    .first();
  if (await cancel.isVisible({ timeout: 1_500 }).catch(() => false)) {
    await cancel.click({ timeout: 5_000 }).catch(() => {});
    await humanWait(400, 900);
    return true;
  }
  return false;
}

async function clickPreplyJoinLessonDom(page: Page): Promise<boolean> {
  return page.evaluate((qaId) => {
    const clickEl = (node: HTMLElement) => {
      const target = (node.closest("a") ??
        node.closest('[role="button"]') ??
        node) as HTMLElement;
      target.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true }),
      );
      target.click();
    };
    const qa = document.querySelector(`[data-qa-id="${qaId}"]`);
    if (qa instanceof HTMLElement) {
      clickEl(qa);
      return true;
    }
    for (const el of document.querySelectorAll(
      "a, button, [role='button']",
    )) {
      if (!/^join lesson$/i.test((el.textContent ?? "").trim())) continue;
      clickEl(el as HTMLElement);
      return true;
    }
    return false;
  }, PREPLY_JOIN_LESSON_QA_ID);
}

function resolvePreplyHomeUrl(page: Page, locale?: string): string {
  const lo = (locale ?? "en").replace(/[^a-z]/gi, "").slice(0, 2).toLowerCase();
  const fallback = lo.length === 2 ? lo : "en";
  try {
    const m = page.url().match(/preply\.com\/([a-z]{2})\//i);
    if (m?.[1] && m[1].length === 2 && m[1].toLowerCase() !== "edu") {
      return `https://preply.com/${m[1].toLowerCase()}/home`;
    }
  } catch {
    /* ignore */
  }
  return `https://preply.com/${fallback}/home`;
}

type PreplyLessonEntrySignal = "live" | "enter" | "join" | "timeout";

async function waitForPreplyLessonEntrySignals(
  page: Page,
  timeoutMs: number,
): Promise<PreplyLessonEntrySignal> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isPreplyClassroomLiveLesson(page)) return "live";
    if (await preplyEnterClassroomInDom(page)) return "enter";
    if (await isPreplyHomeJoinLessonVisible(page)) return "join";
    await humanWait(800, 1_500);
  }
  if (await isPreplyClassroomLiveLesson(page)) return "live";
  if (await preplyEnterClassroomInDom(page)) return "enter";
  if (await isPreplyHomeJoinLessonVisible(page)) return "join";
  return "timeout";
}

async function tryEnterClassroomToLive(page: Page): Promise<boolean> {
  await dismissPreplyHomeObstructions(page);
  await tapPreplyEnterClassroomOnce(page);
  if (await waitForPreplyClassroomLiveShell(page, { timeoutMs: 60_000 })) {
    return true;
  }
  if (await preplyEnterClassroomInDom(page)) {
    await tapPreplyEnterClassroomOnce(page);
  }
  return waitForPreplyClassroomLiveShell(page, { timeoutMs: 30_000 });
}

async function tryJoinLessonToLive(page: Page): Promise<boolean> {
  await dismissPreplyHomeObstructions(page);
  await tapPreplyJoinLessonOnce(page);
  await page
    .waitForLoadState("domcontentloaded", { timeout: 30_000 })
    .catch(() => {});
  await waitForPostJoinNavigation(page, 50_000);

  if (
    (await isPreplyClassroomV2Lobby(page)) ||
    (await preplyEnterClassroomInDom(page))
  ) {
    return tryEnterClassroomToLive(page);
  }

  return waitForPreplyClassroomLiveShell(page, { timeoutMs: 75_000 });
}

/** Home hub — single Join lesson tap (`next-lesson-join-cta`). */
async function tapPreplyJoinLessonOnce(page: Page): Promise<void> {
  if (await clickPreplyJoinLessonDom(page)) {
    await humanWait(800, 1_800);
    return;
  }
  const cta = preplyHomeJoinLessonCta(page);
  await cta.waitFor({ state: "attached", timeout: 18_000 });
  await cta.scrollIntoViewIfNeeded({ timeout: 12_000 }).catch(() => {});
  try {
    await cta.click({ timeout: 15_000, force: true });
  } catch {
    await approachClickLocator(page, cta, { timeout: 18_000, approach: false });
  }
  await humanWait(800, 1_800);
}

/** `classroom-v2` lobby — single Enter classroom tap (`btn-enter-classroom`). */
async function tapPreplyEnterClassroomOnce(page: Page): Promise<void> {
  const cta = preplyEnterClassroomCta(page);
  await cta.waitFor({ state: "attached", timeout: 18_000 });
  await cta.scrollIntoViewIfNeeded({ timeout: 12_000 }).catch(() => {});
  try {
    await cta.click({ timeout: 15_000, force: true });
  } catch {
    if (await clickPreplyEnterClassroomDom(page)) {
      await humanWait(1_000, 2_400);
      return;
    }
    await approachClickLocator(page, cta, { timeout: 18_000, approach: false });
  }
  await humanWait(1_000, 2_400);
}

/** After Join lesson — wait for lobby Enter or live chat icon (via /chat/room redirect). */
async function waitForPostJoinNavigation(
  page: Page,
  timeoutMs = 50_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isPreplyClassroomLiveLesson(page)) return;
    if (await isPreplyClassroomV2Lobby(page)) return;
    await humanWait(400, 900);
  }
}

async function joinPreplyClassroomFromLobbyOrHome(
  page: Page,
  opts?: { fast?: boolean },
): Promise<void> {
  if (await isPreplyClassroomLiveLesson(page)) return;

  if (await isPreplyClassroomV2Lobby(page)) {
    await dismissPreplyHomeObstructions(page);
    await tapPreplyEnterClassroomOnce(page);
    if (await waitForPreplyClassroomLiveShell(page, { timeoutMs: 60_000 })) {
      return;
    }
    if (await preplyEnterClassroomInDom(page)) {
      await tapPreplyEnterClassroomOnce(page);
    }
    if (await waitForPreplyClassroomLiveShell(page, { timeoutMs: 30_000 })) {
      return;
    }
    await clickPreplyClassroomCancelIfVisible(page);
    throw new Error(
      "Preply classroom lobby: Enter classroom did not reach live lesson (chat icon missing).",
    );
  }

  if (await isPreplyHomeJoinLessonVisible(page)) {
    await dismissPreplyHomeObstructions(page);
    await tapPreplyJoinLessonOnce(page);
    await page.waitForLoadState("domcontentloaded", { timeout: 30_000 }).catch(() => {});
    await waitForPostJoinNavigation(page, 50_000);

    if (await isPreplyClassroomV2Lobby(page)) {
      await tapPreplyEnterClassroomOnce(page);
    }

    if (await waitForPreplyClassroomLiveShell(page, { timeoutMs: 75_000 })) {
      return;
    }
    await clickPreplyClassroomCancelIfVisible(page);
    throw new Error(
      "Preply home Join lesson did not reach live classroom (chat icon missing).",
    );
  }

  const localeMatch = page.url().match(/preply\.com\/([a-z]{2})\//i);
  const homeUrl = localeMatch
    ? `https://preply.com/${localeMatch[1]!.toLowerCase()}/home`
    : "https://preply.com/en/home";
  if (!/\/home\b/i.test(page.url())) {
    await page.goto(homeUrl, {
      waitUntil: "domcontentloaded",
      timeout: 55_000,
    });
    await humanWait(600, 1_200);
    await dismissPreplyHomeObstructions(page);
    if (await isPreplyHomeJoinLessonVisible(page)) {
      await tapPreplyJoinLessonOnce(page);
      await waitForPostJoinNavigation(page, 45_000);
      if (await isPreplyClassroomV2Lobby(page)) {
        await tapPreplyEnterClassroomOnce(page);
      }
      if (await waitForPreplyClassroomLiveShell(page, { timeoutMs: 60_000 })) {
        return;
      }
    }
  }

  await clickPreplyClassroomCancelIfVisible(page);
  throw new Error(
    "Preply lesson not ready: expected home Join lesson, classroom-v2 lobby, or live lesson with chat icon.",
  );
}

/**
 * Home / classroom-v2 lobby → live lesson. If chat icon is already present,
 * only opens the chat panel — no re-join and no tab reload.
 */
export async function ensurePreplyClassroomJoined(
  lessonPage: Page,
  opts?: { locale?: string; maxAttempts?: number; fast?: boolean },
): Promise<Page> {
  void opts?.locale;
  void opts?.maxAttempts;

  if (await isPreplyClassroomLiveLesson(lessonPage)) {
    await ensurePreplyClassroomChatOpen(lessonPage, {
      composerTimeoutMs: 22_000,
    });
    return lessonPage;
  }

  try {
    await joinPreplyClassroomFromLobbyOrHome(lessonPage, {
      fast: opts?.fast ?? true,
    });
  } catch (e) {
    await clickPreplyClassroomCancelIfVisible(lessonPage);
    throw e;
  }

  if (!(await isPreplyClassroomLiveLesson(lessonPage))) {
    await clickPreplyClassroomCancelIfVisible(lessonPage);
    throw new Error(
      "Preply classroom join incomplete (chat icon not found after join).",
    );
  }

  await ensurePreplyClassroomChatOpen(lessonPage, {
    composerTimeoutMs: 22_000,
  });
  return lessonPage;
}

/**
 * Home / classroom-v2 lobby → live lesson + chat.
 */
export async function enterPreplyClassroomWithChat(
  lessonPage: Page,
  opts?: { locale?: string; maxAttempts?: number },
): Promise<Page> {
  return ensurePreplyClassroomJoined(lessonPage, {
    locale: opts?.locale,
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
