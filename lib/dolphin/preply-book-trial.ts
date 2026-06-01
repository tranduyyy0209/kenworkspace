import type { Page } from "playwright-core";
import { randomPauseMs } from "@/lib/dolphin/human-random";
import { approachClickLocator, dwellReadPage } from "@/lib/dolphin/playwright-human-macro";

/**
 * On the tutor public profile page:
 * 1. Click "Book trial lesson"
 * 2. Pick the nearest available timeslot
 * 3. Click "Continue" → lands on /checkout/
 *
 * Returns the checkout URL, or null if booking could not complete.
 */
export async function bookPreplyTrialLesson(
  page: Page,
  tutorPublicProfileUrl: string,
  log: (...args: unknown[]) => void,
): Promise<string | null> {
  page.setDefaultTimeout(60_000);

  // Navigate to the tutor profile if not already there.
  const currentUrl = page.url();
  const alreadyOnProfile =
    currentUrl.includes("/tutor/") &&
    tutorPublicProfileUrl.includes(new URL(tutorPublicProfileUrl).pathname);
  if (!alreadyOnProfile) {
    log("Book trial: navigating to tutor profile", tutorPublicProfileUrl);
    await page
      .goto(tutorPublicProfileUrl, { waitUntil: "domcontentloaded", timeout: 30_000 })
      .catch((err) => {
        log("Book trial: navigate error (non-fatal)", err instanceof Error ? err.message : err);
      });
    await page.waitForTimeout(randomPauseMs(800, 2_000));
  }

  // Dismiss any cookie banner.
  await Promise.race([
    page
      .getByRole("button", { name: /accept all|allow all|accept cookies|i agree/i })
      .first()
      .click({ timeout: 2_000 })
      .catch(() => {}),
    page.waitForTimeout(1_500),
  ]).catch(() => {});

  // Briefly read the page to look human.
  await dwellReadPage(page, { weight: "light" }).catch(() => {});

  // Click "Book trial lesson" in the side panel.
  log("Book trial: clicking Book trial lesson button");
  const bookBtn = page.locator('[data-qa-id="tp-side-panel-book-lesson-btn"]');
  await bookBtn.waitFor({ state: "visible", timeout: 20_000 });
  await approachClickLocator(page, bookBtn, { timeout: 15_000 });
  await page.waitForTimeout(randomPauseMs(600, 1_400));

  // Duration picker popup: "25 mins" vs "50 mins" — always pick 25 mins.
  const durationBtn = page.locator('[data-qa-id="trial-lesson-duration-0.5"]');
  const durationVisible = await durationBtn
    .isVisible({ timeout: 6_000 })
    .catch(() => false);
  if (durationVisible) {
    log("Book trial: selecting 25 mins duration");
    await approachClickLocator(page, durationBtn, { timeout: 8_000 });
    await page.waitForTimeout(randomPauseMs(300, 700));

    const durationContinueBtn = page.locator('[data-qa-id="trial-lesson-continue-button"]');
    await durationContinueBtn.waitFor({ state: "visible", timeout: 8_000 });
    await approachClickLocator(page, durationContinueBtn, { timeout: 8_000 });
    await page.waitForTimeout(randomPauseMs(500, 1_100));
    log("Book trial: duration selected, calendar should open");
  }

  // Wait for the timeslot calendar dialog to appear.
  log("Book trial: waiting for timeslot dialog…");
  await page
    .locator('[data-qa-group="schedule-timeslots"]')
    .first()
    .waitFor({ state: "visible", timeout: 25_000 });
  await page.waitForTimeout(randomPauseMs(400, 900));

  // Find the first enabled timeslot (nearest available time).
  const enabledSlots = page.locator(
    '[data-qa-group="schedule-timeslots"][data-enabled="true"]',
  );
  const slotCount = await enabledSlots.count().catch(() => 0);
  if (slotCount === 0) {
    log("Book trial: no enabled timeslots found");
    return null;
  }

  // The first slot in DOM order is the earliest available.
  const firstSlot = enabledSlots.first();
  const slotLabel = await firstSlot.textContent().catch(() => "?");
  log("Book trial: selecting nearest timeslot →", slotLabel?.trim());
  await approachClickLocator(page, firstSlot, { timeout: 10_000 });
  await page.waitForTimeout(randomPauseMs(500, 1_200));

  // Click "Continue" to proceed to checkout.
  log("Book trial: clicking Continue");
  const continueBtn = page.locator('[data-qa-id="confirm-timeslot-btn"]');
  await continueBtn.waitFor({ state: "visible", timeout: 12_000 });
  await approachClickLocator(page, continueBtn, { timeout: 10_000 });

  // Wait for navigation to /checkout/.
  log("Book trial: waiting for checkout redirect…");
  try {
    await page.waitForURL(
      (url) => url.pathname.includes("/checkout/"),
      { timeout: 30_000 },
    );
    const checkoutUrl = page.url();
    log("Book trial: checkout URL →", checkoutUrl);
    return checkoutUrl;
  } catch {
    // May have landed on checkout without a pathname match (edge case).
    const fallbackUrl = page.url();
    if (fallbackUrl.includes("checkout")) {
      log("Book trial: on checkout (fallback detect) →", fallbackUrl);
      return fallbackUrl;
    }
    log("Book trial: did not reach checkout, current URL:", fallbackUrl);
    return null;
  }
}
