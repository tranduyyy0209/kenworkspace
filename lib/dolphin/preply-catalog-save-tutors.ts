import type { Locator, Page } from "playwright-core";
import {
  randInt,
  randomChance,
  randomPauseMs,
} from "@/lib/dolphin/human-random";
import {
  approachClickLocator,
  dwellReadPage,
  hoverLocatorBrief,
} from "@/lib/dolphin/playwright-human-macro";
import { normalizeMessageForPreplyComposer } from "@/lib/dolphin/preply-hello-composer-shared";
import {
  typeEmailOrDisplayNameHuman,
  wiggleMouseHuman,
} from "@/lib/dolphin/playwright-human-typing";

/** Random hearts per catalog visit (inclusive 0–4). */
export function randomPreplyCatalogSaveCount(): number {
  return randInt(0, 4);
}

/** Launch / outreach: 1–3 hearts (never fixed — avoids mass patterns). */
export function randomPreplyCatalogLaunchHeartCount(): number {
  return randInt(1, 3);
}

/** Launch / outreach: 1–3 Send message actions per catalog visit. */
export function randomPreplyCatalogLaunchMessageCount(): number {
  return randInt(1, 3);
}

/** Preply catalog heart — stable `data-qa-id` on search results (see DevTools). */
export const PREPLY_CATALOG_FAVORITE_QA_ID = "favorite-button-search";

/** Tutor public profile side panel — `aria-label="Save to my list"`. */
export const PREPLY_TUTOR_PROFILE_FAVORITE_QA_ID = "tp-side-panel-fav-btn";

export function isPreplyOnlineTutorCatalogUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./i, "");
    return (
      /(^|\.)preply\.com$/i.test(host) &&
      /\/online\/[^/]+-tutors/i.test(u.pathname)
    );
  } catch {
    return /preply\.com\/[^/]+\/online\/[^/]+-tutors/i.test(url);
  }
}

async function dismissPreplyCookieBanner(page: Page): Promise<void> {
  const cookieButtons = [
    /accept all/i,
    /allow all/i,
    /accept cookies/i,
    /i agree/i,
  ];
  await Promise.race([
    ...cookieButtons.map((re) =>
      page
        .getByRole("button", { name: re })
        .first()
        .click({ timeout: 2_000 })
        .catch(() => {}),
    ),
    page
      .getByRole("button", { name: /close|dismiss/i })
      .first()
      .click({ timeout: 2_000 })
      .catch(() => {}),
    page.waitForTimeout(randomPauseMs(900, 2_200)),
  ]).catch(() => {});
}

/**
 * Every heart on the search page — one per tutor card, top to bottom in DOM order.
 * Playwright queries the live DOM (not “vision”); Preply renders one button per card.
 */
export function catalogFavoriteButtons(page: Page): Locator {
  return page
    .locator(`[data-qa-id="${PREPLY_CATALOG_FAVORITE_QA_ID}"]`)
    .or(page.getByRole("button", { name: /^save to my list$/i }))
    .or(page.locator('button[aria-label*="Save to my list" i]'));
}

async function isAlreadySavedFavorite(btn: Locator): Promise<boolean> {
  const label = (await btn.getAttribute("aria-label").catch(() => "")) ?? "";
  if (/remove from|removed from|unsave/i.test(label)) {
    return true;
  }
  const pressed = await btn.getAttribute("aria-pressed").catch(() => null);
  return pressed === "true";
}

async function humanPause(
  page: Page,
  minMs: number,
  maxMs: number,
): Promise<void> {
  await page.waitForTimeout(randomPauseMs(minMs, maxMs));
}

/**
 * On an online tutor catalog page (`…/online/{subject}-tutors`), slowly save
 * `count` tutors via the heart / “Save to my list” control.
 * Caller should have already navigated to the catalog URL.
 */
export async function saveTutorsOnPreplyCatalog(
  page: Page,
  log: (...args: unknown[]) => void,
  opts?: { count?: number },
): Promise<{ saved: number }> {
  const want = Math.min(opts?.count ?? randomPreplyCatalogSaveCount(), 4);
  if (want <= 0) {
    log("Catalog: skipping hearts (0 this visit).");
    return { saved: 0 };
  }
  page.setDefaultTimeout(45_000);

  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await dismissPreplyCookieBanner(page);
  await humanPause(page, 1_100, 3_400);

  if (randomChance(0.55, 0.88)) {
    await wiggleMouseHuman(page).catch(() => {});
  }
  await dwellReadPage(page, { weight: "medium" }).catch(() => {});

  await catalogFavoriteButtons(page)
    .first()
    .waitFor({ state: "visible", timeout: 35_000 })
    .catch(() => {});

  let saved = 0;
  /** Index into `catalogFavoriteButtons` — walk down the list (0 = top card, 1 = next, …). */
  let heartIndex = 0;
  let scrollPasses = 0;
  const maxScrollPasses = 6;

  while (saved < want && scrollPasses <= maxScrollPasses) {
    const hearts = catalogFavoriteButtons(page);
    const total = await hearts.count().catch(() => 0);

    if (total === 0) {
      log(
        `Preply catalog save: no hearts ([data-qa-id="${PREPLY_CATALOG_FAVORITE_QA_ID}"]); scrolling`,
      );
      await page.mouse.wheel(0, randInt(320, 640)).catch(() => {});
      await humanPause(page, 800, 2_400);
      scrollPasses += 1;
      continue;
    }

    if (heartIndex >= total) {
      log(
        `Preply catalog save: need heart #${heartIndex + 1} but only ${total} in DOM; scrolling`,
      );
      await page.mouse.wheel(0, randInt(380, 720)).catch(() => {});
      await humanPause(page, 900, 2_600);
      scrollPasses += 1;
      continue;
    }

    const btn = hearts.nth(heartIndex);
    heartIndex += 1;

    // Brings the next card’s heart into the viewport (browser scrolls the page).
    await btn.scrollIntoViewIfNeeded({ timeout: 8_000 }).catch(() => {});

    if (!(await btn.isVisible({ timeout: 5_000 }).catch(() => false))) {
      continue;
    }

    if (await isAlreadySavedFavorite(btn)) {
      log(`Preply catalog save: heart #${heartIndex} already saved, skipping`);
      continue;
    }

    const card = btn.locator(
      'xpath=ancestor::*[.//a[contains(@href,"/tutor/")]][1]',
    );
    if (await card.count().catch(() => 0)) {
      await hoverLocatorBrief(page, card, { timeout: 5_000 }).catch(() => {});
    } else {
      await hoverLocatorBrief(page, btn, { timeout: 5_000 }).catch(() => {});
    }
    await humanPause(page, 1_400, 4_800);

    try {
      await approachClickLocator(page, btn, { timeout: 12_000 });
      saved += 1;
      log(
        `Preply catalog save: clicked heart ${saved}/${want} (card index ${heartIndex - 1}, ${total} hearts in DOM)`,
      );
      await humanPause(page, 1_800, 5_200);
      if (randomChance(0.35, 0.65)) {
        await dwellReadPage(page, { weight: "light" }).catch(() => {});
      }
    } catch (err) {
      log(
        "Preply catalog save: click failed (non-fatal)",
        err instanceof Error ? err.message : err,
      );
    }
  }

  if (saved < want) {
    log(
      `Preply catalog save: only saved ${saved}/${want} (selectors or layout may have changed)`,
    );
  }

  return { saved };
}

export function isPreplyTutorPublicProfileUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./i, "");
    return /(^|\.)preply\.com$/i.test(host) && /\/tutor\/\d+/i.test(u.pathname);
  } catch {
    return /preply\.com\/[^/]+\/tutor\/\d+/i.test(url);
  }
}

/**
 * On `…/tutor/{id}` (side panel): click heart / “Save to my list” before leaving the page.
 */
export async function saveTutorHeartOnPublicProfilePage(
  page: Page,
  log: (...args: unknown[]) => void,
): Promise<{ saved: boolean }> {
  page.setDefaultTimeout(45_000);
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await dismissPreplyCookieBanner(page);
  await humanPause(page, 900, 2_400);

  const heart = page
    .locator(`[data-qa-id="${PREPLY_TUTOR_PROFILE_FAVORITE_QA_ID}"]`)
    .or(page.getByRole("button", { name: "Save to my list", exact: true }));

  await heart
    .first()
    .waitFor({ state: "visible", timeout: 25_000 })
    .catch(() => {});

  const btn = heart.first();
  if ((await btn.count().catch(() => 0)) === 0) {
    log("Tutor public profile: heart button not found");
    return { saved: false };
  }

  await btn.scrollIntoViewIfNeeded({ timeout: 8_000 }).catch(() => {});
  if (!(await btn.isVisible({ timeout: 5_000 }).catch(() => false))) {
    log("Tutor public profile: heart not visible");
    return { saved: false };
  }

  if (await isAlreadySavedFavorite(btn)) {
    log("Tutor public profile: already saved (heart filled)");
    return { saved: true };
  }

  await hoverLocatorBrief(page, btn, { timeout: 5_000 }).catch(() => {});
  await humanPause(page, 600, 1_800);

  try {
    await approachClickLocator(page, btn, { timeout: 12_000 });
    log("Tutor public profile: clicked Save to my list (heart)");
    await humanPause(page, 700, 1_600);
    return { saved: true };
  } catch (err) {
    log(
      "Tutor public profile: heart click failed (non-fatal)",
      err instanceof Error ? err.message : err,
    );
    return { saved: false };
  }
}

function sendMessageButtons(page: Page): Locator {
  return page
    .getByRole("button", { name: /^send message$/i })
    .or(page.getByRole("link", { name: /^send message$/i }));
}

function resendConfirmationEmailControl(page: Page): Locator {
  return page
    .getByRole("button", { name: /resend confirmation email/i })
    .or(page.getByRole("link", { name: /resend confirmation email/i }))
    .or(page.getByText(/resend confirmation email/i));
}

/**
 * On the tutor catalog (after saving hearts): open Messages for one tutor,
 * then click “Resend confirmation email” in the verify-email banner.
 */
export async function preplyCatalogSendMessageAndResendVerification(
  page: Page,
  log: (...args: unknown[]) => void,
): Promise<{ sentMessage: boolean; resentEmail: boolean }> {
  page.setDefaultTimeout(45_000);
  let sentMessage = false;
  let resentEmail = false;

  await dismissPreplyCookieBanner(page);
  await humanPause(page, 800, 2_200);

  const buttons = sendMessageButtons(page);
  const total = await buttons.count().catch(() => 0);
  for (let i = 0; i < total; i++) {
    const btn = buttons.nth(i);
    await btn.scrollIntoViewIfNeeded({ timeout: 8_000 }).catch(() => {});
    if (!(await btn.isVisible({ timeout: 4_000 }).catch(() => false))) {
      continue;
    }
    try {
      await hoverLocatorBrief(page, btn, { timeout: 5_000 }).catch(() => {});
      await humanPause(page, 600, 1_800);
      await approachClickLocator(page, btn, { timeout: 14_000 });
      sentMessage = true;
      log("Preply catalog: clicked Send message", `(card index ${i})`);
      break;
    } catch (err) {
      log(
        "Preply catalog: Send message click failed (trying next card)",
        err instanceof Error ? err.message : err,
      );
    }
  }

  if (!sentMessage) {
    log("Preply catalog: no Send message button found (non-fatal)");
    return { sentMessage, resentEmail };
  }

  await humanPause(page, 1_200, 3_200);

  const verifyBanner = page.getByText(/verify your email/i).first();
  await verifyBanner
    .waitFor({ state: "visible", timeout: 22_000 })
    .catch(() => {});

  const resend = resendConfirmationEmailControl(page).first();
  try {
    await resend.waitFor({ state: "visible", timeout: 18_000 });
    await approachClickLocator(page, resend, { timeout: 12_000 });
    resentEmail = true;
    log("Preply catalog: clicked Resend confirmation email");
    await humanPause(page, 1_400, 3_600);
  } catch (err) {
    log(
      "Preply catalog: Resend confirmation email not found or click failed (non-fatal)",
      err instanceof Error ? err.message : err,
    );
  }

  await page.keyboard.press("Escape").catch(() => {});
  await humanPause(page, 400, 1_100);

  return { sentMessage, resentEmail };
}

function catalogMessageComposer(page: Page): Locator {
  return page
    .getByPlaceholder(/your message/i)
    .or(page.locator("textarea:visible"))
    .first();
}

async function dismissCatalogMessageModalByOutsideClick(
  page: Page,
): Promise<void> {
  const dialog = page.locator('[role="dialog"]').first();
  const hasDialog = await dialog
    .isVisible({ timeout: 1_500 })
    .catch(() => false);
  if (hasDialog) {
    const box = await dialog.boundingBox().catch(() => null);
    if (box) {
      await page.mouse.click(
        Math.max(8, box.x - randInt(14, 42)),
        Math.max(8, box.y - randInt(14, 42)),
      );
    } else {
      await page.mouse.click(randInt(12, 56), randInt(12, 56));
    }
  } else {
    await page.mouse.click(randInt(18, 80), randInt(18, 80));
  }
  await humanPause(page, 450, 1_300);
  if (await dialog.isVisible({ timeout: 900 }).catch(() => false)) {
    await page.keyboard.press("Escape").catch(() => {});
    await humanPause(page, 350, 900);
  }
}

async function tryResendConfirmationOnCatalogModal(
  page: Page,
  log: (...args: unknown[]) => void,
): Promise<void> {
  const verifyBanner = page.getByText(/verify your email/i).first();
  await verifyBanner
    .waitFor({ state: "visible", timeout: 8_000 })
    .catch(() => {});
  const resend = resendConfirmationEmailControl(page).first();
  try {
    await resend.waitFor({ state: "visible", timeout: 6_000 });
    await approachClickLocator(page, resend, { timeout: 10_000 });
    log("Preply catalog: clicked Resend confirmation email");
    await humanPause(page, 1_000, 2_800);
  } catch {
    /* optional */
  }
}

/**
 * One catalog card: Send message → type DM → submit → dismiss modal by clicking outside.
 */
async function sendCatalogMessageOnCard(
  page: Page,
  log: (...args: unknown[]) => void,
  btn: Locator,
  cardIndex: number,
  messageText: string,
): Promise<boolean> {
  await btn.scrollIntoViewIfNeeded({ timeout: 8_000 }).catch(() => {});
  if (!(await btn.isVisible({ timeout: 4_500 }).catch(() => false))) {
    return false;
  }

  try {
    await hoverLocatorBrief(page, btn, { timeout: 5_000 }).catch(() => {});
    await humanPause(page, 500, 3_400);
    await approachClickLocator(page, btn, { timeout: 14_000 });
    log("Preply catalog outreach: Send message", `(card ${cardIndex})`);
  } catch (err) {
    log(
      "Preply catalog outreach: Send message click failed",
      err instanceof Error ? err.message : err,
    );
    return false;
  }

  await humanPause(page, 1_000, 2_800);

  const composer = catalogMessageComposer(page);
  try {
    await composer.waitFor({ state: "visible", timeout: 28_000 });
  } catch {
    log("Preply catalog outreach: composer did not appear");
    await dismissCatalogMessageModalByOutsideClick(page);
    return false;
  }

  await approachClickLocator(page, composer, { timeout: 12_000 }).catch(() => {});
  await composer.fill("").catch(() => {});
  await humanPause(page, 400, 1_100);
  await typeEmailOrDisplayNameHuman(composer, messageText, page);
  await humanPause(page, 500, 2_600);

  const sendBtn = page.getByRole("button", { name: /^send$/i }).first();
  if (await sendBtn.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await approachClickLocator(page, sendBtn, { timeout: 10_000 }).catch(() =>
      composer.press("Enter").catch(() => {}),
    );
  } else {
    await composer.press("Enter").catch(() => {});
  }

  await humanPause(page, 1_200, 3_200);
  await tryResendConfirmationOnCatalogModal(page, log);
  await dismissCatalogMessageModalByOutsideClick(page);

  if (randomChance(0.45, 0.75)) {
    await page.mouse.wheel(0, randInt(320, 720)).catch(() => {});
    await humanPause(page, 800, 2_400);
  }

  return true;
}

export type PreplyCatalogOutreachResult = {
  saved: number;
  messagesSent: number;
  targetHearts: number;
  targetMessages: number;
};

/**
 * Catalog tab already loaded: random 1–3 hearts, then random 1–3 typed DMs on
 * different cards (scroll between attempts). Counts default to fresh random each call.
 */
export async function runPreplyCatalogHeartsAndMessages(
  page: Page,
  log: (...args: unknown[]) => void,
  opts: {
    messageText: string;
    heartCount?: number;
    messageCount?: number;
  },
): Promise<PreplyCatalogOutreachResult> {
  const targetHearts =
    opts.heartCount ?? randomPreplyCatalogLaunchHeartCount();
  const targetMessages =
    opts.messageCount ?? randomPreplyCatalogLaunchMessageCount();
  const messageText = normalizeMessageForPreplyComposer(opts.messageText);

  log(
    `Preply catalog outreach: plan ${targetHearts} heart(s), ${targetMessages} message(s)`,
  );

  const { saved } = await saveTutorsOnPreplyCatalog(page, log, {
    count: targetHearts,
  });

  if (targetMessages > 0 && messageText.length > 0) {
    await page.mouse.wheel(0, randInt(280, 620)).catch(() => {});
    await humanPause(page, 900, 2_400);
  }

  let messagesSent = 0;
  let msgCardIndex = randomChance(0.2, 0.45) ? randInt(0, 1) : 0;
  let scrollPasses = 0;
  const maxScrollPasses = 8;

  while (messagesSent < targetMessages && scrollPasses <= maxScrollPasses) {
    if (!messageText) break;

    const buttons = sendMessageButtons(page);
    const total = await buttons.count().catch(() => 0);

    if (total === 0) {
      log("Preply catalog outreach: no Send message buttons; scrolling");
      await page.mouse.wheel(0, randInt(360, 760)).catch(() => {});
      await humanPause(page, 900, 2_500);
      scrollPasses += 1;
      continue;
    }

    if (msgCardIndex >= total) {
      await page.mouse.wheel(0, randInt(400, 820)).catch(() => {});
      await humanPause(page, 900, 2_600);
      scrollPasses += 1;
      if (scrollPasses > 2) {
        msgCardIndex = 0;
      }
      continue;
    }

    const btn = buttons.nth(msgCardIndex);
    const index = msgCardIndex;
    msgCardIndex += 1;

    const sent = await sendCatalogMessageOnCard(
      page,
      log,
      btn,
      index,
      messageText,
    );
    if (sent) {
      messagesSent += 1;
      log(
        `Preply catalog outreach: message ${messagesSent}/${targetMessages}`,
      );
    }
  }

  if (messagesSent < targetMessages) {
    log(
      `Preply catalog outreach: only ${messagesSent}/${targetMessages} messages sent`,
    );
  }

  return {
    saved,
    messagesSent,
    targetHearts,
    targetMessages,
  };
}
