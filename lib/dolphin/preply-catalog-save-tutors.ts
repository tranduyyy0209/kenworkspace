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
  typeComposerMessageHuman,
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
 * Browse catalog like a human — scroll/read only, no favorite (heart) clicks.
 */
export async function warmPreplyCatalogPage(
  page: Page,
  log: (...args: unknown[]) => void,
): Promise<void> {
  page.setDefaultTimeout(45_000);
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await dismissPreplyCookieBanner(page);
  await humanPause(page, 1_100, 3_400);

  if (randomChance(0.55, 0.88)) {
    await wiggleMouseHuman(page).catch(() => {});
  }
  await dwellReadPage(page, { weight: "medium" }).catch(() => {});

  if (randomChance(0.4, 0.75)) {
    await page.mouse.wheel(0, randInt(280, 720)).catch(() => {});
    await humanPause(page, 800, 2_200);
    await dwellReadPage(page, { weight: "light" }).catch(() => {});
  }

  log("Preply catalog: warmup browse complete (hearts disabled)");
}

/**
 * On `…/tutor/{id}`: read/scroll only — no Save to my list / heart click.
 */
export async function warmPreplyTutorPublicProfilePage(
  page: Page,
  log: (...args: unknown[]) => void,
): Promise<void> {
  page.setDefaultTimeout(45_000);
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await dismissPreplyCookieBanner(page);
  await humanPause(page, 900, 2_400);
  await dwellReadPage(page, { weight: "medium" }).catch(() => {});
  log("Preply tutor public profile: warmup browse complete (hearts disabled)");
}

/**
 * @deprecated Hearts disabled — use {@link warmPreplyCatalogPage} for catalog warmup.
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
 * @deprecated Hearts disabled — use {@link warmPreplyTutorPublicProfilePage}.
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

/** “Contact tutor” overlay — not the Send message buttons on listing cards. */
function catalogContactModal(page: Page): Locator {
  return page
    .locator('[role="dialog"]')
    .filter({
      has: page
        .getByPlaceholder(/your message/i)
        .or(page.locator("textarea")),
    })
    .first();
}

/** Listing cards only (exclude modal submit so index 0 is always a tutor card). */
function sendMessageButtons(page: Page): Locator {
  const notInDialog = "not(ancestor::*[@role='dialog'])";
  // Preply catalog: icon-only control (`data-qa-group`, aria-label) — no visible text node.
  const xpath =
    `//button[@data-qa-group='search-send-msg-icon-btns' and ${notInDialog}]` +
    ` | //button[contains(translate(@aria-label,'ABCDEFGHIJKLMNOPQRSTUVWXYZ','abcdefghijklmnopqrstuvwxyz'),'send message') and ${notInDialog}]` +
    " | //button[translate(normalize-space(.),'ABCDEFGHIJKLMNOPQRSTUVWXYZ','abcdefghijklmnopqrstuvwxyz')='send message'" +
    ` and ${notInDialog}]` +
    " | //a[translate(normalize-space(.),'ABCDEFGHIJKLMNOPQRSTUVWXYZ','abcdefghijklmnopqrstuvwxyz')='send message'" +
    ` and ${notInDialog}]`;
  return page.locator(`xpath=${xpath}`);
}

async function dismissCatalogContactModalIfOpen(
  page: Page,
  log: (...args: unknown[]) => void,
): Promise<void> {
  const modal = catalogContactModal(page);
  const open = await modal.isVisible({ timeout: 900 }).catch(() => false);
  if (!open) return;
  log("Preply catalog outreach: closing contact modal");
  await page.keyboard.press("Escape").catch(() => {});
  await humanPause(page, 350, 900);
  if (await modal.isVisible({ timeout: 800 }).catch(() => false)) {
    await modal
      .getByRole("button", { name: /^close$/i })
      .first()
      .click({ timeout: 4_000 })
      .catch(() =>
        modal.locator("button").first().click({ timeout: 3_000 }).catch(() => {}),
      );
  }
  await modal.waitFor({ state: "hidden", timeout: 12_000 }).catch(() => {});
  await humanPause(page, 400, 1_100);
}

async function submitCatalogContactModal(
  page: Page,
  log: (...args: unknown[]) => void,
): Promise<boolean> {
  const modal = catalogContactModal(page);
  const visible = await modal.isVisible({ timeout: 2_500 }).catch(() => false);
  if (!visible) {
    log("Preply catalog outreach: contact modal not open for submit");
    return false;
  }

  const submitInModal = modal
    .getByRole("button", { name: /^send message$/i })
    .first();
  const submitFallback = modal.locator('button[type="submit"]').first();

  for (const btn of [submitInModal, submitFallback]) {
    if (!(await btn.isVisible({ timeout: 2_500 }).catch(() => false))) {
      continue;
    }
    try {
      await approachClickLocator(page, btn, { timeout: 14_000 });
      await modal.waitFor({ state: "hidden", timeout: 28_000 }).catch(() => {});
      log("Preply catalog outreach: clicked Send message in contact modal");
      await humanPause(page, 800, 2_200);
      return true;
    } catch (err) {
      log(
        "Preply catalog outreach: modal Send message click failed",
        err instanceof Error ? err.message : err,
      );
    }
  }

  const composer = modal
    .getByPlaceholder(/your message/i)
    .or(modal.locator("textarea"))
    .first();
  await composer.press("Enter").catch(() => {});
  await humanPause(page, 1_200, 2_800);
  const closed = !(await modal.isVisible({ timeout: 1_500 }).catch(() => false));
  if (closed) {
    log("Preply catalog outreach: submitted contact modal via Enter");
  }
  return closed;
}

/** Stable tutor id from catalog card (for deduping Send message clicks). */
export async function tutorIdFromSendButton(
  btn: Locator,
): Promise<string | null> {
  const href = await btn
    .locator(
      'xpath=ancestor::*[.//a[contains(@href,"/tutor/")]][1]//a[contains(@href,"/tutor/")]',
    )
    .first()
    .getAttribute("href")
    .catch(() => null);
  if (!href) return null;
  const m = href.match(/\/tutor\/(\d+)/i);
  return m?.[1] ?? null;
}

export type CatalogSendTargetAudit = {
  index: number;
  tutorId: string | null;
  visible: boolean;
  /** Same tutorId already seen at this index (DOM duplicate). */
  duplicateOfIndex: number | null;
};

/**
 * Read-only scan: how many Send message controls exist and which tutor each maps to.
 * Call on catalog page before outreach to verify the click plan (no typing).
 */
export async function auditCatalogSendTargets(
  page: Page,
): Promise<CatalogSendTargetAudit[]> {
  page.setDefaultTimeout(45_000);
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await dismissPreplyCookieBanner(page);
  await humanPause(page, 600, 1_400);

  const buttons = sendMessageButtons(page);
  const total = await buttons.count().catch(() => 0);
  const seen = new Map<string, number>();
  const out: CatalogSendTargetAudit[] = [];

  for (let i = 0; i < total; i++) {
    const btn = buttons.nth(i);
    await btn.scrollIntoViewIfNeeded({ timeout: 6_000 }).catch(() => {});
    const tutorId = await tutorIdFromSendButton(btn);
    const visible = await btn.isVisible({ timeout: 2_000 }).catch(() => false);
    let duplicateOfIndex: number | null = null;
    if (tutorId !== null) {
      const prev = seen.get(tutorId);
      if (prev !== undefined) {
        duplicateOfIndex = prev;
      } else {
        seen.set(tutorId, i);
      }
    }
    out.push({ index: i, tutorId, visible, duplicateOfIndex });
  }

  return out;
}

function normalizeCatalogListingUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    return u.toString();
  } catch {
    return url;
  }
}

/** F5-equivalent: back to catalog listing so the next Send message targets a fresh card. */
async function reloadCatalogListing(
  page: Page,
  log: (...args: unknown[]) => void,
  catalogListingUrl: string,
): Promise<void> {
  log("Preply catalog outreach: reload catalog listing");
  await dismissCatalogContactModalIfOpen(page, log);
  await page
    .reload({ waitUntil: "domcontentloaded", timeout: 60_000 })
    .catch(() =>
      page.goto(catalogListingUrl, {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      }),
    );
  await dismissPreplyCookieBanner(page);
  await humanPause(page, 900, 2_200);
  await sendMessageButtons(page)
    .first()
    .waitFor({ state: "visible", timeout: 35_000 })
    .catch(() => {});
}

async function findNextUnmessagedSendButton(
  page: Page,
  messaged: Set<string>,
  startIndex: number,
): Promise<{ btn: Locator; index: number; tutorKey: string } | null> {
  const buttons = sendMessageButtons(page);
  const total = await buttons.count().catch(() => 0);

  for (let i = startIndex; i < total; i++) {
    const btn = buttons.nth(i);
    await btn.scrollIntoViewIfNeeded({ timeout: 8_000 }).catch(() => {});
    if (!(await btn.isVisible({ timeout: 3_500 }).catch(() => false))) {
      continue;
    }
    const tutorId = await tutorIdFromSendButton(btn);
    const tutorKey = tutorId ?? `card-${i}`;
    if (messaged.has(tutorKey)) {
      continue;
    }
    return { btn, index: i, tutorKey };
  }

  return null;
}

function resendConfirmationEmailControl(page: Page): Locator {
  return page
    .getByRole("button", { name: /resend confirmation email/i })
    .or(page.getByRole("link", { name: /resend confirmation email/i }))
    .or(page.getByText(/resend confirmation email/i));
}

/**
 * On the tutor catalog: open Messages for one tutor,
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
  log(`Preply catalog: ${total} Send message control(s) in DOM (icon + text)`);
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
  const modal = catalogContactModal(page);
  return modal
    .getByPlaceholder(/your message/i)
    .or(modal.locator("textarea"))
    .or(page.getByPlaceholder(/your message/i))
    .or(page.locator("textarea:visible"))
    .first();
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
 * One catalog card: Send message → type DM → submit (caller reloads listing after).
 */
async function sendCatalogMessageOnCard(
  page: Page,
  log: (...args: unknown[]) => void,
  btn: Locator,
  cardIndex: number,
  messageText: string,
): Promise<boolean> {
  await dismissCatalogContactModalIfOpen(page, log);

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
    return false;
  }

  await typeComposerMessageHuman(composer, messageText, page);
  await humanPause(page, 500, 2_600);

  const submitted = await submitCatalogContactModal(page, log);
  if (!submitted) {
    log("Preply catalog outreach: could not submit contact modal");
    await dismissCatalogContactModalIfOpen(page, log);
    return false;
  }

  await tryResendConfirmationOnCatalogModal(page, log);

  return true;
}

export type PreplyCatalogOutreachResult = {
  saved: number;
  messagesSent: number;
  targetHearts: number;
  targetMessages: number;
  /** Tutor ids (or synthetic card keys) messaged this run — for logs / API checks. */
  messagedTutorKeys: string[];
};

/**
 * Catalog tab already loaded: warmup browse, then random 1–3 typed DMs on
 * different cards (scroll between attempts). Hearts/favorites are disabled.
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
  const targetHearts = 0;
  const targetMessages =
    opts.messageCount ?? randomPreplyCatalogLaunchMessageCount();
  const messageText = normalizeMessageForPreplyComposer(opts.messageText);

  log(
    `Preply catalog outreach: plan ${targetMessages} message(s) (hearts disabled)`,
  );

  await warmPreplyCatalogPage(page, log);
  const saved = 0;

  if (targetMessages > 0 && messageText.length > 0) {
    await page.mouse.wheel(0, randInt(280, 620)).catch(() => {});
    await humanPause(page, 900, 2_400);
  }

  const catalogListingUrl = normalizeCatalogListingUrl(page.url());
  if (!isPreplyOnlineTutorCatalogUrl(catalogListingUrl)) {
    log(
      "Preply catalog outreach: not on tutor catalog, skipping messages",
      page.url(),
    );
    return {
      saved,
      messagesSent: 0,
      targetHearts,
      targetMessages,
      messagedTutorKeys: [],
    };
  }

  log("Preply catalog outreach: catalog URL", catalogListingUrl);

  let messagesSent = 0;
  const messagedTutorKeys: string[] = [];
  const messaged = new Set<string>();
  let searchFromIndex = 0;
  let scrollPasses = 0;
  const maxScrollPasses = 8;

  while (messagesSent < targetMessages && scrollPasses <= maxScrollPasses) {
    if (!messageText) break;

    const next = await findNextUnmessagedSendButton(
      page,
      messaged,
      searchFromIndex,
    );

    if (!next) {
      log(
        "Preply catalog outreach: no further unique Send message targets, scrolling",
        { messaged: [...messaged], searchFromIndex },
      );
      await page.mouse.wheel(0, randInt(400, 820)).catch(() => {});
      await humanPause(page, 900, 2_600);
      scrollPasses += 1;
      searchFromIndex = 0;
      continue;
    }

    log(
      "Preply catalog outreach: targeting card",
      next.index,
      "tutor",
      next.tutorKey,
    );

    const sent = await sendCatalogMessageOnCard(
      page,
      log,
      next.btn,
      next.index,
      messageText,
    );

    searchFromIndex = next.index + 1;

    if (sent) {
      messaged.add(next.tutorKey);
      messagedTutorKeys.push(next.tutorKey);
      messagesSent += 1;
      log(
        `Preply catalog outreach: message ${messagesSent}/${targetMessages}`,
        "tutor",
        next.tutorKey,
      );
      if (messagesSent < targetMessages) {
        await reloadCatalogListing(page, log, catalogListingUrl);
        searchFromIndex = 0;
        scrollPasses = 0;
      }
    } else {
      await reloadCatalogListing(page, log, catalogListingUrl).catch(() => {});
      searchFromIndex = 0;
    }
  }

  if (messagesSent < targetMessages) {
    log(
      `Preply catalog outreach: only ${messagesSent}/${targetMessages} messages sent`,
      "messaged tutors",
      messagedTutorKeys,
    );
  }

  return {
    saved,
    messagesSent,
    targetHearts,
    targetMessages,
    messagedTutorKeys,
  };
}
