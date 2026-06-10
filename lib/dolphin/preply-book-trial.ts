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

/**
 * On the tutor public profile page:
 * 1. Click "Book trial lesson" (`tp-side-panel-book-lesson-btn`)
 * 2. Pick 25 mins (`trial-lesson-duration-0.5`) → Continue (`trial-lesson-continue-button`)
 * 3. Pick nearest enabled timeslot → Continue (`confirm-timeslot-btn`)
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
    await page.waitForTimeout(
      fast ? 120 : randomPauseMs(400, 1_100),
    );
  };

  if (!sameTutorProfileUrl(page.url(), tutorPublicProfileUrl)) {
    log("Book trial: navigating to tutor profile", tutorPublicProfileUrl);
    await page
      .goto(tutorPublicProfileUrl, { waitUntil: "domcontentloaded", timeout: 45_000 })
      .catch((err) => {
        log(
          "Book trial: navigate error (non-fatal)",
          err instanceof Error ? err.message : err,
        );
      });
    if (!fast) {
      await page.waitForTimeout(randomPauseMs(800, 2_000));
    }
  } else {
    log("Book trial: already on tutor profile tab", page.url());
    await page.bringToFront().catch(() => {});
  }

  await Promise.race([
    page
      .getByRole("button", { name: /accept all|allow all|accept cookies|i agree/i })
      .first()
      .click({ timeout: fast ? 800 : 2_000 })
      .catch(() => {}),
    page.waitForTimeout(fast ? 400 : 1_500),
  ]).catch(() => {});

  if (!fast) {
    await dwellReadPage(page, { weight: "light" }).catch(() => {});
  }

  log("Book trial: clicking Book trial lesson");
  const bookBtn = page.locator('[data-qa-id="tp-side-panel-book-lesson-btn"]');
  await bookBtn.waitFor({ state: "visible", timeout: fast ? 15_000 : 25_000 });
  await clickTarget(bookBtn);
  await stepPause();

  const durationBtn = page.locator('[data-qa-id="trial-lesson-duration-0.5"]');
  const durationVisible = await durationBtn
    .isVisible({ timeout: fast ? 4_000 : 8_000 })
    .catch(() => false);
  if (durationVisible) {
    log("Book trial: selecting 25 mins");
    await clickTarget(durationBtn, fast ? 8_000 : 10_000);
    await stepPause();

    const durationContinueBtn = page.locator(
      '[data-qa-id="trial-lesson-continue-button"]',
    );
    await durationContinueBtn.waitFor({ state: "visible", timeout: 10_000 });
    await waitForEnabledButton(page, "trial-lesson-continue-button");
    await clickTarget(durationContinueBtn, fast ? 8_000 : 10_000);
    await stepPause();
    log("Book trial: duration step done");
  }

  log("Book trial: waiting for timeslot grid…");
  await page
    .locator('[data-qa-group="schedule-timeslots"]')
    .first()
    .waitFor({ state: "visible", timeout: fast ? 20_000 : 30_000 });
  if (!fast) {
    await page.waitForTimeout(randomPauseMs(400, 900));
  }

  const enabledSlots = page.locator(
    '[data-qa-group="schedule-timeslots"][data-enabled="true"]',
  );
  const slotCount = await enabledSlots.count().catch(() => 0);
  if (slotCount === 0) {
    log("Book trial: no enabled timeslots");
    return null;
  }

  const firstSlot = enabledSlots.first();
  const slotLabel = await firstSlot.textContent().catch(() => "?");
  log("Book trial: nearest timeslot →", slotLabel?.trim());
  await clickTarget(firstSlot, fast ? 8_000 : 12_000);
  await stepPause();

  log("Book trial: clicking confirm-timeslot Continue");
  const confirmBtn = page.locator('[data-qa-id="confirm-timeslot-btn"]');
  await confirmBtn.waitFor({ state: "visible", timeout: 15_000 });
  await waitForEnabledButton(page, "confirm-timeslot-btn");
  await clickTarget(confirmBtn, fast ? 8_000 : 12_000);

  log("Book trial: waiting for checkout…");
  try {
    await page.waitForURL((url) => url.pathname.includes("/checkout/"), {
      timeout: 35_000,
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
