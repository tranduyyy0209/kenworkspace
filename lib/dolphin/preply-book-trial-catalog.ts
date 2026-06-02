import type { Locator, Page } from "playwright-core";
import { randomPauseMs } from "@/lib/dolphin/human-random";
import { approachClickLocator, dwellReadPage } from "@/lib/dolphin/playwright-human-macro";

function isTruthyAttr(v: string | null | undefined): boolean {
  return v === "true" || v === "1" || v === "yes";
}

async function pickRandomVisibleIndex(
  locator: Locator,
  maxScan: number,
): Promise<number | null> {
  const total = await locator.count().catch(() => 0);
  if (total <= 0) return null;
  const limit = Math.min(total, Math.max(1, maxScan));
  const visible: number[] = [];
  for (let i = 0; i < limit; i++) {
    const ok = await locator.nth(i).isVisible({ timeout: 400 }).catch(() => false);
    if (ok) visible.push(i);
  }
  if (visible.length === 0) return null;
  const pick = visible[Math.floor(Math.random() * visible.length)]!;
  return pick;
}

async function pickFirstVisibleIndex(
  locator: Locator,
  maxScan: number,
): Promise<number | null> {
  const total = await locator.count().catch(() => 0);
  if (total <= 0) return null;
  const limit = Math.min(total, Math.max(1, maxScan));
  for (let i = 0; i < limit; i++) {
    const ok = await locator.nth(i).isVisible({ timeout: 400 }).catch(() => false);
    if (ok) return i;
  }
  return null;
}

async function clickDuration50Min(page: Page, log: (...args: unknown[]) => void) {
  const fifty = page.locator('[data-qa-id="trial-lesson-duration-50-minutes"]').first();
  const visible = await fifty.isVisible({ timeout: 8_000 }).catch(() => false);
  if (visible) {
    log("Catalog book trial: selecting 50 mins");
    await approachClickLocator(page, fifty, { timeout: 10_000 });
    await page.waitForTimeout(randomPauseMs(250, 700));
  }
}

async function pickFarthestDay(page: Page, log: (...args: unknown[]) => void) {
  // Preply date buttons are class-hashed, but consistently include "DateButton".
  const buttons = page.locator('button[class*="DateButton"]').filter({ hasText: /\d/ });
  const total = await buttons.count().catch(() => 0);
  if (total <= 0) return;
  const last = buttons.nth(total - 1);
  const visible = await last.isVisible({ timeout: 5_000 }).catch(() => false);
  if (!visible) return;
  log("Catalog book trial: selecting farthest day");
  await approachClickLocator(page, last, { timeout: 10_000 });
  await page.waitForTimeout(randomPauseMs(280, 700));
}

async function pickFarthestTime(page: Page, log: (...args: unknown[]) => void) {
  const enabled = page.locator(
    '[data-qa-group="schedule-timeslots"][data-enabled="true"]',
  );
  const count = await enabled.count().catch(() => 0);
  if (count <= 0) return;
  const last = enabled.nth(count - 1);
  await last.scrollIntoViewIfNeeded({ timeout: 8_000 }).catch(() => {});
  const label = await last.textContent().catch(() => "?");
  log("Catalog book trial: selecting farthest time →", label?.trim());
  await approachClickLocator(page, last, { timeout: 10_000 });
  await page.waitForTimeout(randomPauseMs(380, 900));
}

/**
 * On a Preply catalog page (`…/online/{slug}-tutors?...sort=price_lowest&page=...`):
 * 1) Click a random tutor card "Book trial lesson" button
 * 2) Pick 50 mins
 * 3) Pick farthest day + farthest timeslot
 * 4) Click Continue → lands on /checkout/
 */
export async function bookPreplyTrialLessonFromCatalog(
  page: Page,
  log: (...args: unknown[]) => void,
): Promise<string | null> {
  page.setDefaultTimeout(60_000);
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await dwellReadPage(page, { weight: "light" }).catch(() => {});

  const bookBtns = page
    .locator('[data-qa-group="search-book-lesson-btns"]')
    .or(page.getByRole("button", { name: /book trial lesson/i }));

  await bookBtns.first().waitFor({ state: "visible", timeout: 25_000 });
  // Price_lowest flow: pick the first visible (cheapest) tutor card.
  const pick = await pickFirstVisibleIndex(bookBtns, 40);
  if (pick === null) {
    log("Catalog book trial: no visible Book trial lesson buttons");
    return null;
  }

  const btn = bookBtns.nth(pick);
  const disabled = await btn.getAttribute("disabled").catch(() => null);
  if (disabled !== null) {
    log("Catalog book trial: picked button is disabled, retrying first()");
    await approachClickLocator(page, bookBtns.first(), { timeout: 12_000 });
  } else {
    await btn.scrollIntoViewIfNeeded({ timeout: 8_000 }).catch(() => {});
    log("Catalog book trial: clicking Book trial lesson (index)", pick);
    await approachClickLocator(page, btn, { timeout: 12_000 });
  }

  await page.waitForTimeout(randomPauseMs(650, 1_400));

  // Wait for scheduler to appear (timeslots are stable by data-qa-group).
  await page
    .locator('[data-qa-group="schedule-timeslots"]')
    .first()
    .waitFor({ state: "visible", timeout: 25_000 });

  await clickDuration50Min(page, log);
  await pickFarthestDay(page, log);
  await pickFarthestTime(page, log);

  // Continue to checkout.
  const continueBtn = page.locator('[data-qa-id="confirm-timeslot-btn"]').first();
  const enabledAttr = await continueBtn.getAttribute("data-enabled").catch(() => null);
  if (enabledAttr && !isTruthyAttr(enabledAttr)) {
    // Sometimes continue is disabled until slot is selected; try selecting time again.
    await pickFarthestTime(page, log);
  }

  log("Catalog book trial: clicking Continue");
  await approachClickLocator(page, continueBtn, { timeout: 12_000 });

  log("Catalog book trial: waiting for checkout redirect…");
  try {
    await page.waitForURL((url) => url.pathname.includes("/checkout/"), {
      timeout: 30_000,
    });
    const checkoutUrl = page.url();
    log("Catalog book trial: checkout URL →", checkoutUrl);
    return checkoutUrl;
  } catch {
    const fallback = page.url();
    if (fallback.includes("checkout")) return fallback;
    log("Catalog book trial: did not reach checkout, current URL:", fallback);
    return null;
  }
}

