import type { Page } from "playwright-core";
import { randomPauseMs } from "@/lib/dolphin/human-random";
import { approachClickLocator } from "@/lib/dolphin/playwright-human-macro";

export function preplyTutorDescriptionsUrl(locale = "en"): string {
  const lo = (locale.trim().toLowerCase() || "en").slice(0, 2);
  return `https://preply.com/${lo}/tutor/descriptions`;
}

/**
 * Tutor dashboard: open status dropdown ("Profile is hidden") → "Make visible".
 * Uses Preply `data-qa-id` + exact button label (not public /tutor/… page).
 */
export async function makeTutorProfileVisibleOnDescriptions(
  page: Page,
  log: (...args: unknown[]) => void,
  locale = "en",
): Promise<{ madeVisible: boolean }> {
  page.setDefaultTimeout(45_000);
  const url = preplyTutorDescriptionsUrl(locale);

  await page.goto(url, { waitUntil: "domcontentloaded" }).catch(() => {});
  await page.waitForLoadState("load", { timeout: 14_000 }).catch(() => {});
  await page.waitForTimeout(randomPauseMs(800, 2_000));

  const toggle = page.locator('[data-qa-id="profile-status-toggle-container"]');
  const toggleVisible = await toggle
    .waitFor({ state: "visible", timeout: 20_000 })
    .then(() => true)
    .catch(() => false);

  if (!toggleVisible) {
    const alreadyVisible = page.getByText(/^Profile is visible$/i).first();
    if (await alreadyVisible.isVisible().catch(() => false)) {
      log("Tutor profile: already visible");
      return { madeVisible: true };
    }
    log("Tutor profile: status toggle not found");
    return { madeVisible: false };
  }

  const hiddenLabel = toggle.getByText(/^Profile is hidden$/i);
  const isHidden =
    (await hiddenLabel.count().catch(() => 0)) > 0 &&
    (await hiddenLabel.isVisible().catch(() => false));

  if (!isHidden) {
    log("Tutor profile: not hidden (skip Make visible)");
    return { madeVisible: true };
  }

  log("Tutor profile: opening status dropdown (Profile is hidden)");
  await approachClickLocator(page, toggle, { timeout: 12_000 }).catch(() =>
    toggle.click({ timeout: 8_000 }).catch(() => {}),
  );
  await page.waitForTimeout(randomPauseMs(400, 1_100));

  const makeVisible = page.getByRole("button", { name: "Make visible", exact: true });
  await makeVisible.waitFor({ state: "visible", timeout: 10_000 }).catch(() => {});
  if (!(await makeVisible.isVisible().catch(() => false))) {
    log("Tutor profile: Make visible button not found");
    return { madeVisible: false };
  }

  log("Tutor profile: clicking Make visible");
  await approachClickLocator(page, makeVisible, { timeout: 12_000 }).catch(() =>
    makeVisible.click({ timeout: 8_000 }).catch(() => {}),
  );
  await page.waitForTimeout(randomPauseMs(700, 1_800));

  const nowVisible = await page
    .getByText(/^Profile is visible$/i)
    .first()
    .isVisible({ timeout: 8_000 })
    .catch(() => false);
  if (nowVisible) {
    log("Tutor profile: now visible");
    return { madeVisible: true };
  }

  const stillHidden = await hiddenLabel.isVisible().catch(() => false);
  return { madeVisible: !stillHidden };
}
