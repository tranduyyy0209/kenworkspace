import type { Page } from "playwright-core";

const NAV_TIMEOUT_MS = 45_000;
const UI_TIMEOUT_MS = 12_000;
/** How long to wait for the visibility indicator to appear after navigation. */
const STATUS_WAIT_MS = 22_000;
const PROFILE_STATUS_TOGGLE_QA = "profile-status-toggle-container";
const PROFILE_STATUS_HIDDEN_QA = "profile-visibility-status-hidden";
const PROFILE_STATUS_VISIBLE_QA = "profile-visibility-status-visible";
const PROFILE_MAKE_VISIBLE_BTN_QA = "profile-status-btn";
const VERIFY_POLL_MS = 150;
const VERIFY_DEADLINE_MS = 3_000;

export function preplyTutorHomeUrl(locale = "en"): string {
  const lo = (locale.trim().toLowerCase() || "en").slice(0, 2);
  return `https://preply.com/${lo}/home`;
}

/** @deprecated Prefer {@link preplyTutorHomeUrl}. */
export function preplyTutorDescriptionsUrl(locale = "en"): string {
  const lo = (locale.trim().toLowerCase() || "en").slice(0, 2);
  return `https://preply.com/${lo}/tutor/descriptions`;
}

/**
 * Poll until either the "hidden" or "visible" indicator is found.
 * Returns "hidden" | "visible" | "timeout".
 * NEVER returns "visible" speculatively — only when the indicator is actually present.
 */
function profileStatusToggle(page: Page) {
  return page.locator(`[data-qa-id="${PROFILE_STATUS_TOGGLE_QA}"]`).first();
}

async function waitForVisibilityIndicator(
  page: Page,
  timeoutMs: number,
): Promise<"hidden" | "visible" | "timeout"> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (
      await page
        .locator(`[data-qa-id="${PROFILE_STATUS_HIDDEN_QA}"]`)
        .first()
        .isVisible()
        .catch(() => false)
    ) {
      return "hidden";
    }
    if (
      await page
        .locator(`[data-qa-id="${PROFILE_STATUS_VISIBLE_QA}"]`)
        .first()
        .isVisible()
        .catch(() => false)
    ) {
      return "visible";
    }
    if (
      await page
        .getByText(/^Profile is hidden$/i)
        .first()
        .isVisible()
        .catch(() => false)
    ) {
      return "hidden";
    }
    if (
      await page
        .getByText(/^Profile is visible$/i)
        .first()
        .isVisible()
        .catch(() => false)
    ) {
      return "visible";
    }
    if (await profileStatusToggle(page).isVisible().catch(() => false)) {
      const hiddenInside = await profileStatusToggle(page)
        .locator(`[data-qa-id="${PROFILE_STATUS_HIDDEN_QA}"]`)
        .first()
        .isVisible()
        .catch(() => false);
      if (hiddenInside) return "hidden";
      const visibleInside = await profileStatusToggle(page)
        .locator(`[data-qa-id="${PROFILE_STATUS_VISIBLE_QA}"]`)
        .first()
        .isVisible()
        .catch(() => false);
      if (visibleInside) return "visible";
    }
    await page.waitForTimeout(VERIFY_POLL_MS);
  }
  return "timeout";
}

async function isProfileVisible(page: Page): Promise<boolean | null> {
  const status = await waitForVisibilityIndicator(page, 2_000);
  if (status === "hidden") return false;
  if (status === "visible") return true;
  return null; // indicator not found
}

async function waitUntilProfileVisible(page: Page): Promise<boolean> {
  const deadline = Date.now() + VERIFY_DEADLINE_MS;
  while (Date.now() < deadline) {
    const v = await isProfileVisible(page);
    if (v === true) return true;
    await page.waitForTimeout(VERIFY_POLL_MS);
  }
  return (await isProfileVisible(page)) === true;
}

async function gotoIfNeeded(
  page: Page,
  url: string,
  log: (...args: unknown[]) => void,
  statusWaitMs: number,
  fast: boolean,
): Promise<void> {
  if (page.url().replace(/\/$/, "") === url.replace(/\/$/, "")) return;
  log("Tutor profile: goto", url);
  await page.goto(url, {
    waitUntil: "domcontentloaded",
    timeout: NAV_TIMEOUT_MS,
  });
  if (!fast) {
    await page
      .waitForLoadState("networkidle", { timeout: 12_000 })
      .catch(() => {});
  }
  await profileStatusToggle(page)
    .waitFor({ state: "visible", timeout: statusWaitMs })
    .catch(() => {});
}

/**
 * Find and click the "Profile is hidden" dropdown toggle.
 * DOM: <p data-qa-id="profile-visibility-status-hidden"><span>Profile is hidden</span></p>
 */
async function clickProfileStatusToggle(page: Page, log: (...args: unknown[]) => void): Promise<boolean> {
  const container = profileStatusToggle(page);
  if (await container.isVisible({ timeout: 2_000 }).catch(() => false)) {
    log("Tutor profile: clicking profile-status-toggle-container");
    await container.scrollIntoViewIfNeeded().catch(() => {});
    await container.click({ timeout: UI_TIMEOUT_MS });
    return true;
  }
  const byQa = page
    .locator(`[data-qa-id="${PROFILE_STATUS_HIDDEN_QA}"]`)
    .first();
  if (await byQa.isVisible({ timeout: 800 }).catch(() => false)) {
    log("Tutor profile: clicking hidden toggle by qa-id");
    await byQa.scrollIntoViewIfNeeded().catch(() => {});
    await byQa.click({ timeout: UI_TIMEOUT_MS });
    return true;
  }
  const byText = page.getByText(/^Profile is hidden$/i).first();
  if (await byText.isVisible({ timeout: 800 }).catch(() => false)) {
    log("Tutor profile: clicking hidden toggle by text");
    await byText.click({ timeout: UI_TIMEOUT_MS });
    return true;
  }
  return false;
}

/**
 * Click the "Make visible" option after the toggle dropdown opens.
 */
async function clickMakeVisibleOption(page: Page, log: (...args: unknown[]) => void): Promise<boolean> {
  const byStatusBtn = page
    .locator(`button[data-qa-id="${PROFILE_MAKE_VISIBLE_BTN_QA}"]`)
    .first();
  if (await byStatusBtn.isVisible({ timeout: 4_000 }).catch(() => false)) {
    log("Tutor profile: clicking Make visible (profile-status-btn)");
    await byStatusBtn.click({ timeout: UI_TIMEOUT_MS });
    return true;
  }

  const byRoleBtn = page.getByRole("button", { name: /^make visible$/i }).first();
  if (await byRoleBtn.isVisible({ timeout: 1_500 }).catch(() => false)) {
    log("Tutor profile: clicking Make visible by role button");
    await byRoleBtn.click({ timeout: UI_TIMEOUT_MS });
    return true;
  }

  for (const qaPattern of [
    '[data-qa-id*="make-visible"]',
    '[data-qa-id*="make_visible"]',
  ]) {
    const el = page.locator(qaPattern).first();
    if (await el.isVisible({ timeout: 800 }).catch(() => false)) {
      log("Tutor profile: clicking Make visible by qa-id", qaPattern);
      await el.click({ timeout: UI_TIMEOUT_MS });
      return true;
    }
  }

  const byText = page.getByText(/^Make visible$/i).first();
  if (await byText.isVisible({ timeout: 800 }).catch(() => false)) {
    log("Tutor profile: clicking Make visible by text");
    await byText.click({ timeout: UI_TIMEOUT_MS });
    return true;
  }
  log("Tutor profile: Make visible option not found in dropdown");
  return false;
}

/**
 * Tutor dashboard: click "Profile is hidden" dropdown → "Make visible".
 * Navigates to /home if the toggle is not visible on the current page.
 */
export async function makeTutorProfileVisibleOnDescriptions(
  page: Page,
  log: (...args: unknown[]) => void,
  locale = "en",
  opts?: { pace?: "human" | "fast" },
): Promise<{ madeVisible: boolean }> {
  const fast = opts?.pace === "fast";
  const statusWaitMs = fast ? 8_000 : STATUS_WAIT_MS;
  const currentPageWaitMs = fast ? 2_500 : 8_000;
  page.setDefaultTimeout(fast ? 8_000 : UI_TIMEOUT_MS);

  const homeUrl = preplyTutorHomeUrl(locale);
  const descriptionsUrl = preplyTutorDescriptionsUrl(locale);
  const onPreply = /preply\.com/i.test(page.url());

  // Step 1: ensure we're on a page that shows the visibility toggle.
  if (onPreply) {
    const currentStatus = await waitForVisibilityIndicator(page, currentPageWaitMs);
    if (currentStatus === "timeout") {
      log("Tutor profile: toggle not found on current page, navigating to home");
      await gotoIfNeeded(page, homeUrl, log, statusWaitMs, fast);
    } else {
      log("Tutor profile: toggle found on current page, status =", currentStatus);
    }
  } else {
    await gotoIfNeeded(page, homeUrl, log, statusWaitMs, fast);
  }

  // Step 2: wait for the status indicator to load.
  log("Tutor profile: waiting for visibility indicator...");
  const statusAfterNav = await waitForVisibilityIndicator(page, statusWaitMs);
  log("Tutor profile: visibility status =", statusAfterNav);

  if (statusAfterNav === "visible") {
    log("Tutor profile: already visible");
    return { madeVisible: true };
  }

  if (statusAfterNav === "timeout") {
    // Try the descriptions page as last resort.
    log("Tutor profile: indicator not found on home, trying descriptions page");
    await gotoIfNeeded(page, descriptionsUrl, log, statusWaitMs, fast);
    const statusOnDesc = await waitForVisibilityIndicator(page, statusWaitMs);
    log("Tutor profile: visibility status on descriptions =", statusOnDesc);
    if (statusOnDesc === "visible") {
      return { madeVisible: true };
    }
    if (statusOnDesc === "timeout") {
      log("Tutor profile: status toggle not found on either page");
      return { madeVisible: false };
    }
  }

  // statusAfterNav === "hidden" — proceed to click toggle + Make visible.
  log("Tutor profile: clicking toggle to open dropdown");
  const toggled = await clickProfileStatusToggle(page, log);
  if (!toggled) {
    log("Tutor profile: failed to click toggle");
    return { madeVisible: false };
  }

  await page
    .locator(`button[data-qa-id="${PROFILE_MAKE_VISIBLE_BTN_QA}"]`)
    .first()
    .waitFor({ state: "visible", timeout: 6_000 })
    .catch(() => {});

  const clicked = await clickMakeVisibleOption(page, log);
  if (!clicked) {
    return { madeVisible: false };
  }

  if (await waitUntilProfileVisible(page)) {
    log("Tutor profile: now visible ✓");
    return { madeVisible: true };
  }

  log("Tutor profile: click sent but still hidden after wait");
  return { madeVisible: false };
}
