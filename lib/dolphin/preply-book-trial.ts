import type { Page } from "playwright-core";
import { randomPauseMs } from "@/lib/dolphin/human-random";
import { approachClickLocator, dwellReadPage } from "@/lib/dolphin/playwright-human-macro";

function sameTutorProfileUrl(currentUrl: string, tutorPublicProfileUrl: string): boolean {
  try {
    const a = new URL(currentUrl).pathname.replace(/\/$/, "");
    const b = new URL(tutorPublicProfileUrl).pathname.replace(/\/$/, "");
    return a === b;
  } catch {
    return (
      currentUrl.includes("/tutor/") &&
      tutorPublicProfileUrl.includes("/tutor/")
    );
  }
}

async function waitForEnabledButton(page: Page, qaId: string): Promise<void> {
  await page
    .waitForFunction(
      (id) => {
        const el = document.querySelector(`[data-qa-id="${id}"]`);
        return el instanceof HTMLButtonElement && !el.disabled;
      },
      qaId,
      { timeout: 12_000 },
    )
    .catch(() => {});
}

function bookTrialLessonButton(page: Page) {
  return page
    .locator('[data-qa-id="tp-side-panel-book-lesson-btn"]')
    .or(page.getByRole("button", { name: /book trial lesson/i }))
    .or(page.locator('[data-qa-group="search-book-lesson-btns"] button').first())
    .first();
}

/** Pause intro video / close overlays so booking controls are clickable. */
async function prepareTutorProfileForBooking(
  page: Page,
  log: (...args: unknown[]) => void,
  fast: boolean,
): Promise<void> {
  if (/\/(login|auth)\b/i.test(page.url())) {
    throw new Error(
      "Buff is not logged into Preply — run Mail login on this profile first.",
    );
  }

  await Promise.race([
    page
      .getByRole("button", { name: /accept all|allow all|accept cookies|i agree/i })
      .first()
      .click({ timeout: fast ? 800 : 2_000 })
      .catch(() => {}),
    page.waitForTimeout(fast ? 300 : 1_200),
  ]).catch(() => {});

  await page
    .evaluate(() => {
      for (const v of document.querySelectorAll("video")) {
        try {
          v.pause();
          v.muted = true;
        } catch {
          /* ignore */
        }
      }
    })
    .catch(() => {});

  for (const re of [/^close$/i, /not now/i, /maybe later/i, /^skip$/i, /dismiss/i]) {
    const btn = page.getByRole("button", { name: re }).first();
    if (await btn.isVisible({ timeout: 350 }).catch(() => false)) {
      log("Book trial: dismissed overlay", re.source);
      await btn.click({ timeout: 2_000 }).catch(() => {});
      await page.waitForTimeout(fast ? 120 : 280);
    }
  }

  const bookBtn = bookTrialLessonButton(page);
  await bookBtn.scrollIntoViewIfNeeded({ timeout: 8_000 }).catch(() => {});
}

async function pickFirstAvailableDay(
  page: Page,
  log: (...args: unknown[]) => void,
  clickTarget: (target: ReturnType<Page["locator"]>, timeout?: number) => Promise<void>,
  stepPause: () => Promise<void>,
  fast: boolean,
): Promise<boolean> {
  const buttons = page
    .locator('button[class*="DateButton"]')
    .filter({ hasText: /\d/ });
  const total = await buttons.count().catch(() => 0);
  if (total <= 0) return false;

  for (let i = 0; i < total; i++) {
    const dayBtn = buttons.nth(i);
    const visible = await dayBtn
      .isVisible({ timeout: fast ? 1_500 : 3_000 })
      .catch(() => false);
    if (!visible) continue;
    const label = await dayBtn.textContent().catch(() => "?");
    log("Book trial: selecting day →", label?.trim());
    await clickTarget(dayBtn, fast ? 8_000 : 10_000);
    await stepPause();
    return true;
  }
  return false;
}

async function countEnabledTimeslots(page: Page): Promise<number> {
  return page
    .locator('[data-qa-group="schedule-timeslots"][data-enabled="true"]')
    .count()
    .catch(() => 0);
}

async function selectTrialDuration25Min(
  page: Page,
  log: (...args: unknown[]) => void,
  clickTarget: (target: ReturnType<Page["locator"]>, timeout?: number) => Promise<void>,
  stepPause: () => Promise<void>,
  fast: boolean,
): Promise<void> {
  const durationBtn = page
    .locator('[data-qa-id="trial-lesson-duration-0.5"]')
    .or(page.locator('[data-qa-id="trial-lesson-duration-25-minutes"]'))
    .first();
  const durationVisible = await durationBtn
    .isVisible({ timeout: fast ? 8_000 : 12_000 })
    .catch(() => false);
  if (!durationVisible) {
    log("Book trial: duration step not shown (may already be on scheduler)");
    return;
  }

  log("Book trial: selecting 25 mins");
  await clickTarget(durationBtn, fast ? 8_000 : 10_000);
  await stepPause();

  const durationContinueBtn = page.locator(
    '[data-qa-id="trial-lesson-continue-button"]',
  );
  const continueVisible = await durationContinueBtn
    .isVisible({ timeout: fast ? 6_000 : 10_000 })
    .catch(() => false);
  if (!continueVisible) return;

  await waitForEnabledButton(page, "trial-lesson-continue-button");
  await clickTarget(durationContinueBtn, fast ? 8_000 : 10_000);
  await stepPause();
  log("Book trial: duration step done");
}

async function pickFirstEnabledTimeslot(
  page: Page,
  log: (...args: unknown[]) => void,
  clickTarget: (target: ReturnType<Page["locator"]>, timeout?: number) => Promise<void>,
  stepPause: () => Promise<void>,
  fast: boolean,
): Promise<boolean> {
  const enabledSlots = page.locator(
    '[data-qa-group="schedule-timeslots"][data-enabled="true"]',
  );
  const slotCount = await enabledSlots.count().catch(() => 0);
  if (slotCount === 0) return false;

  const firstSlot = enabledSlots.first();
  await firstSlot.scrollIntoViewIfNeeded({ timeout: 8_000 }).catch(() => {});
  const slotLabel = await firstSlot.textContent().catch(() => "?");
  log("Book trial: nearest timeslot →", slotLabel?.trim());
  await clickTarget(firstSlot, fast ? 8_000 : 12_000);
  await stepPause();
  return true;
}

/**
 * On the tutor public profile page:
 * 1. Click "Book trial lesson"
 * 2. Pick 25 mins → Continue (when shown)
 * 3. Pick day (when shown) → nearest enabled timeslot → Continue
 * 4. Lands on /checkout/
 *
 * Caller must not close any browser tabs before or after.
 */
export async function bookPreplyTrialLesson(
  page: Page,
  tutorPublicProfileUrl: string,
  log: (...args: unknown[]) => void,
  opts?: { pace?: "human" | "fast" },
): Promise<string | null> {
  const fast = opts?.pace === "fast";
  page.setDefaultTimeout(fast ? 30_000 : 60_000);

  const clickTarget = async (target: ReturnType<Page["locator"]>, timeout?: number) => {
    const t = timeout ?? (fast ? 10_000 : 15_000);
    if (fast) {
      await target.click({ timeout: t });
      return;
    }
    await approachClickLocator(page, target, { timeout: t });
  };

  const stepPause = async () => {
    await page.waitForTimeout(fast ? 120 : randomPauseMs(400, 1_100));
  };

  if (!sameTutorProfileUrl(page.url(), tutorPublicProfileUrl)) {
    log("Book trial: navigating to tutor profile", tutorPublicProfileUrl);
    await page.goto(tutorPublicProfileUrl, {
      waitUntil: "domcontentloaded",
      timeout: 45_000,
    });
    if (!fast) {
      await page.waitForTimeout(randomPauseMs(800, 2_000));
    }
  } else {
    log("Book trial: already on tutor profile tab", page.url());
    await page.bringToFront().catch(() => {});
  }

  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await prepareTutorProfileForBooking(page, log, fast);

  if (!fast) {
    await dwellReadPage(page, { weight: "light" }).catch(() => {});
  }

  log("Book trial: clicking Book trial lesson");
  const bookBtn = bookTrialLessonButton(page);
  await bookBtn.waitFor({ state: "visible", timeout: fast ? 18_000 : 25_000 });
  await clickTarget(bookBtn);
  await stepPause();

  const schedulerHint = page
    .locator('[data-qa-group="schedule-timeslots"], button[class*="DateButton"]')
    .first();
  const schedulerOpen = await schedulerHint
    .isVisible({ timeout: fast ? 2_500 : 4_000 })
    .catch(() => false);
  if (!schedulerOpen) {
    log("Book trial: scheduler not open — pause video and retry book click");
    await prepareTutorProfileForBooking(page, log, fast);
    await clickTarget(bookBtn);
    await stepPause();
  }

  await selectTrialDuration25Min(page, log, clickTarget, stepPause, fast);

  log("Book trial: waiting for scheduler…");
  await page
    .locator('[data-qa-group="schedule-timeslots"], button[class*="DateButton"]')
    .first()
    .waitFor({ state: "visible", timeout: fast ? 25_000 : 35_000 });

  let slotPicked = await pickFirstEnabledTimeslot(
    page,
    log,
    clickTarget,
    stepPause,
    fast,
  );

  if (!slotPicked) {
    log("Book trial: no timeslots yet — trying day picker");
    const pickedDay = await pickFirstAvailableDay(
      page,
      log,
      clickTarget,
      stepPause,
      fast,
    );
    if (pickedDay) {
      await page
        .locator('[data-qa-group="schedule-timeslots"]')
        .first()
        .waitFor({ state: "visible", timeout: fast ? 12_000 : 20_000 })
        .catch(() => {});
      slotPicked = await pickFirstEnabledTimeslot(
        page,
        log,
        clickTarget,
        stepPause,
        fast,
      );
    }
  }

  if (!slotPicked) {
    const slotCount = await countEnabledTimeslots(page);
    log("Book trial: no enabled timeslots", { slotCount });
    return null;
  }

  log("Book trial: clicking confirm-timeslot Continue");
  const confirmBtn = page.locator('[data-qa-id="confirm-timeslot-btn"]');
  await confirmBtn.waitFor({ state: "visible", timeout: 15_000 });
  await waitForEnabledButton(page, "confirm-timeslot-btn");
  await clickTarget(confirmBtn, fast ? 8_000 : 12_000);

  log("Book trial: waiting for checkout…");
  try {
    await page.waitForURL((url) => url.pathname.includes("/checkout/"), {
      timeout: 45_000,
    });
    const checkoutUrl = page.url();
    log("Book trial: checkout →", checkoutUrl);
    return checkoutUrl;
  } catch {
    const fallbackUrl = page.url();
    if (fallbackUrl.includes("checkout")) {
      log("Book trial: checkout (same tab) →", fallbackUrl);
      return fallbackUrl;
    }
    log("Book trial: checkout not reached, URL:", fallbackUrl);
    return null;
  }
}
