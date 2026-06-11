import type { BrowserContext, Page } from "playwright-core";
import { isPreplyTutorPublicProfileUrl } from "@/lib/dolphin/preply-catalog-save-tutors";
import {
  isPreplyClassroomV2Url,
  isPreplyMessagesUrl,
} from "@/lib/dolphin/preply-classroom-chat";

function openPreplyPages(context: BrowserContext): Page[] {
  return context.pages().filter((p) => !p.isClosed());
}

/** Preply login / auth tab when session expired. */
export function findPreplyLoginPage(context: BrowserContext): Page | null {
  for (const page of openPreplyPages(context)) {
    if (/\/(login|auth)\b/i.test(page.url())) return page;
  }
  return null;
}

/** Tab to drive Preply automation — prefer login, then any Preply page. */
export async function acquirePreplyAutomationPage(
  context: BrowserContext,
): Promise<Page> {
  const login = findPreplyLoginPage(context);
  if (login) {
    await login.bringToFront().catch(() => {});
    return login;
  }
  const any = findAnyPreplyPage(context);
  if (any) {
    await any.bringToFront().catch(() => {});
    return any;
  }
  const open = openPreplyPages(context);
  if (open[0]) {
    await open[0].bringToFront().catch(() => {});
    return open[0];
  }
  return context.newPage();
}

function tutorProfilePathKey(url: string): string | null {
  try {
    const p = new URL(url).pathname.replace(/\/$/, "");
    return /\/tutor\/\d+/i.test(p) ? p : null;
  } catch {
    return null;
  }
}

/**
 * Tutor public profile for booking — reuse an open tab or open a new one.
 * Never closes existing tabs (buff may keep home + checkout + profile open).
 */
export async function acquireTutorPublicProfilePage(
  context: BrowserContext,
  tutorPublicProfileUrl: string,
  log: (...args: unknown[]) => void,
): Promise<Page> {
  const targetPath = tutorProfilePathKey(tutorPublicProfileUrl);
  if (targetPath) {
    for (const page of openPreplyPages(context)) {
      const pagePath = tutorProfilePathKey(page.url());
      if (pagePath && pagePath === targetPath) {
        log("Book trial: reusing tutor profile tab", page.url());
        await page.bringToFront().catch(() => {});
        return page;
      }
    }
  }

  log("Book trial: opening new tab for tutor profile", tutorPublicProfileUrl);
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  await page.goto(tutorPublicProfileUrl, {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await page.bringToFront().catch(() => {});
  return page;
}

function listPreplyCheckoutPages(context: BrowserContext): Page[] {
  return openPreplyPages(context).filter((p) => /\/checkout\//i.test(p.url()));
}

/** @deprecated Prefer {@link acquirePreplyCheckoutPage} — first match may be a stale tab. */
export function findPreplyCheckoutPage(context: BrowserContext): Page | null {
  const pages = listPreplyCheckoutPages(context);
  return pages.length > 0 ? pages[pages.length - 1]! : null;
}

async function checkoutPageHasSkyflowForm(page: Page): Promise<boolean> {
  for (const frame of page.frames()) {
    const card = frame.locator('[name="card_number"]').first();
    if (await card.isVisible({ timeout: 400 }).catch(() => false)) {
      return true;
    }
  }
  return false;
}

/**
 * Pick the checkout tab to fill payment on.
 * Prefer the page that just finished booking; otherwise the checkout tab with
 * an active Skyflow form; otherwise the newest /checkout/ tab.
 */
export async function acquirePreplyCheckoutPage(
  context: BrowserContext,
  prefer: Page | null | undefined,
  log: (...args: unknown[]) => void,
): Promise<Page> {
  if (prefer && !prefer.isClosed() && /\/checkout\//i.test(prefer.url())) {
    log("Checkout: using booking tab", prefer.url());
    await prefer.bringToFront().catch(() => {});
    return prefer;
  }

  const checkouts = listPreplyCheckoutPages(context);
  if (checkouts.length === 0) {
    throw new Error(
      "No Preply checkout tab found — complete Book trial first or open checkout manually.",
    );
  }

  if (checkouts.length === 1) {
    log("Checkout: single checkout tab", checkouts[0]!.url());
    await checkouts[0]!.bringToFront().catch(() => {});
    return checkouts[0]!;
  }

  log("Checkout: multiple checkout tabs — picking active form");
  for (let i = checkouts.length - 1; i >= 0; i--) {
    const page = checkouts[i]!;
    if (await checkoutPageHasSkyflowForm(page)) {
      log("Checkout: tab with Skyflow form", page.url());
      await page.bringToFront().catch(() => {});
      return page;
    }
  }

  const newest = checkouts[checkouts.length - 1]!;
  log("Checkout: newest checkout tab (fallback)", newest.url());
  await newest.bringToFront().catch(() => {});
  return newest;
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

function preplyLocaleFromUrl(url: string): string | null {
  const m = url.match(/preply\.com\/([a-z]{2})\//i);
  return m?.[1]?.toLowerCase() ?? null;
}

/** Home / classroom / lesson URLs — skip redundant goto to /home. */
function isPreplyLessonEntryUrl(url: string): boolean {
  if (!/preply\.com/i.test(url)) return false;
  if (isPreplyMessagesUrl(url)) return false;
  if (/\/(login|auth)\b/i.test(url)) return false;
  if (/\/home\b/i.test(url)) return true;
  if (isPreplyClassroomV2Url(url)) return true;
  if (/\/chat\/room\b/i.test(url)) return true;
  if (/\/classroom/i.test(url)) return true;
  if (/\/lesson/i.test(url)) return true;
  if (/\/video/i.test(url)) return true;
  if (/\/learn\//i.test(url)) return true;
  return isPreplyLessonShellUrl(url);
}

/** classroom-v2 lobby or live lesson tab (not /messages). */
export function findPreplyClassroomTab(context: BrowserContext): Page | null {
  for (const page of openPreplyPages(context)) {
    const u = page.url();
    if (isPreplyClassroomV2Url(u) || /\/classroom/i.test(u)) return page;
  }
  return null;
}

export function findPreplyHomeTab(context: BrowserContext): Page | null {
  for (const page of openPreplyPages(context)) {
    if (/\/home\b/i.test(page.url())) return page;
  }
  return null;
}

/**
 * Lesson chat warmup: always land on `/home`.
 * Reload an existing home tab (F5) or open a new tab — never reuse a stale classroom lobby as-is.
 */
export async function openOrRefreshPreplyHomeTab(
  context: BrowserContext,
  homeUrl: string,
): Promise<Page> {
  const existingHome = findPreplyHomeTab(context);
  let page: Page;

  if (existingHome) {
    page = existingHome;
    await page.bringToFront().catch(() => {});
    page.setDefaultTimeout(120_000);
    await page
      .reload({ waitUntil: "domcontentloaded", timeout: 92_000 })
      .catch(async () => {
        await gotoPreplyHome(page, homeUrl);
      });
  } else {
    page = await context.newPage();
    page.setDefaultTimeout(120_000);
    await gotoPreplyHome(page, homeUrl);
  }

  await page.bringToFront().catch(() => {});
  return page;
}

async function gotoPreplyHome(page: Page, homeUrl: string): Promise<void> {
  page.setDefaultTimeout(120_000);
  await page.goto(homeUrl, {
    waitUntil: "domcontentloaded",
    timeout: 92_000,
  });
  await page.bringToFront().catch(() => {});
}

/**
 * Reuse the current tab when already on home/classroom; never spawn a new tab
 * just to load /home again.
 */
async function ensurePreplyLessonStartPage(
  page: Page,
  startUrl: string,
): Promise<void> {
  const current = page.url();
  const wantLocale = preplyLocaleFromUrl(startUrl);
  const haveLocale = preplyLocaleFromUrl(current);

  if (
    isPreplyLessonEntryUrl(current) &&
    (!wantLocale || !haveLocale || wantLocale === haveLocale)
  ) {
    await page.bringToFront().catch(() => {});
    return;
  }

  await gotoPreplyHome(page, startUrl);
}

export type AcquirePreplyLessonPageOpts = {
  /**
   * Open a fresh tab — use only when no Preply tab exists.
   * Default reuses the lesson/home shell tab to avoid tab sprawl across API calls.
   */
  preferNewTab?: boolean;
};

/** Close duplicate Preply home/lesson tabs, keeping the active one. */
export async function pruneDuplicatePreplyLessonTabs(
  context: BrowserContext,
  keep: Page,
): Promise<void> {
  for (const page of openPreplyPages(context)) {
    if (page === keep || page.isClosed()) continue;
    if (!isPreplyLessonShellUrl(page.url())) continue;
    await page.close().catch(() => {});
  }
}

/**
 * Preply lesson chats: land on `…/{locale}/home` first.
 * Reuses an existing lesson/home tab by default (warmup + classroom share one tab).
 */
export async function acquirePreplyLessonPage(
  context: BrowserContext,
  startUrl: string,
  existing?: Page | null,
  opts?: AcquirePreplyLessonPageOpts,
): Promise<Page> {
  let page: Page | null =
    existing && !existing.isClosed() ? existing : null;

  if (!page) {
    page =
      findPreplyHomeTab(context) ??
      findPreplyClassroomTab(context) ??
      findPreplyLessonShellPage(context) ??
      findAnyPreplyPage(context);
  }

  if (!page) {
    const open = openPreplyPages(context);
    page = open[0] ?? null;
  }

  if (!page && opts?.preferNewTab) {
    page = await context.newPage();
  } else if (!page) {
    page = await context.newPage();
  }

  await ensurePreplyLessonStartPage(page, startUrl);
  await pruneDuplicatePreplyLessonTabs(context, page);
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
