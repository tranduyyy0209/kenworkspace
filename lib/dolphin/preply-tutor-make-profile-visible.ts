import type { Page } from "playwright-core";

const NAV_TIMEOUT_MS = 12_000;
const UI_TIMEOUT_MS = 4_000;
const VERIFY_POLL_MS = 80;
const VERIFY_DEADLINE_MS = 2_000;

export function preplyTutorHomeUrl(locale = "en"): string {
  const lo = (locale.trim().toLowerCase() || "en").slice(0, 2);
  return `https://preply.com/${lo}/home`;
}

/** @deprecated Prefer {@link preplyTutorHomeUrl}. */
export function preplyTutorDescriptionsUrl(locale = "en"): string {
  const lo = (locale.trim().toLowerCase() || "en").slice(0, 2);
  return `https://preply.com/${lo}/tutor/descriptions`;
}

async function profileStatusToggle(page: Page) {
  const byQa = page.locator('[data-qa-id="profile-status-toggle-container"]');
  if ((await byQa.count().catch(() => 0)) > 0) return byQa.first();
  const byRole = page.getByRole("button", { name: /profile is hidden/i }).first();
  if (await byRole.isVisible({ timeout: 400 }).catch(() => false)) return byRole;
  return page.getByText(/^Profile is hidden$/i).first();
}

async function isProfileVisible(page: Page): Promise<boolean> {
  if (await page.getByText(/^Profile is visible$/i).first().isVisible().catch(() => false)) {
    return true;
  }
  return !(await page.getByText(/^Profile is hidden$/i).first().isVisible().catch(() => false));
}

async function waitUntilProfileVisible(page: Page): Promise<boolean> {
  const deadline = Date.now() + VERIFY_DEADLINE_MS;
  while (Date.now() < deadline) {
    if (await isProfileVisible(page)) return true;
    await page.waitForTimeout(VERIFY_POLL_MS);
  }
  return isProfileVisible(page);
}

async function gotoIfNeeded(
  page: Page,
  url: string,
  log: (...args: unknown[]) => void,
): Promise<void> {
  if (page.url().replace(/\/$/, "") === url.replace(/\/$/, "")) return;
  log("Tutor profile: goto", url);
  await page.goto(url, {
    waitUntil: "domcontentloaded",
    timeout: NAV_TIMEOUT_MS,
  });
}

/**
 * Tutor dashboard: dropdown "Profile is hidden" → "Make visible".
 * No human delays — Preply does not bot-check this control.
 */
export async function makeTutorProfileVisibleOnDescriptions(
  page: Page,
  log: (...args: unknown[]) => void,
  locale = "en",
): Promise<{ madeVisible: boolean }> {
  page.setDefaultTimeout(UI_TIMEOUT_MS);

  const homeUrl = preplyTutorHomeUrl(locale);
  const onPreply = /preply\.com/i.test(page.url());

  if (onPreply) {
    const toggle = await profileStatusToggle(page);
    if (!(await toggle.isVisible({ timeout: 1_500 }).catch(() => false))) {
      if (!(await isProfileVisible(page))) {
        await gotoIfNeeded(page, homeUrl, log);
      }
    } else {
      log("Tutor profile: reusing open Preply tab");
    }
  } else {
    await gotoIfNeeded(page, homeUrl, log);
  }

  if (await isProfileVisible(page)) {
    log("Tutor profile: already visible");
    return { madeVisible: true };
  }

  let toggle = await profileStatusToggle(page);
  if (!(await toggle.isVisible({ timeout: UI_TIMEOUT_MS }).catch(() => false))) {
    const descriptionsUrl = preplyTutorDescriptionsUrl(locale);
    await gotoIfNeeded(page, descriptionsUrl, log);
    toggle = await profileStatusToggle(page);
    if (!(await toggle.isVisible({ timeout: UI_TIMEOUT_MS }).catch(() => false))) {
      log("Tutor profile: status toggle not found");
      return { madeVisible: false };
    }
  }

  if (!(await page.getByText(/^Profile is hidden$/i).first().isVisible().catch(() => false))) {
    log("Tutor profile: not hidden");
    return { madeVisible: true };
  }

  log("Tutor profile: Make visible (instant)");
  await toggle.click({ timeout: UI_TIMEOUT_MS });
  const makeVisible = page.getByRole("button", { name: /^make visible$/i }).first();
  await makeVisible.click({ timeout: UI_TIMEOUT_MS });

  if (await waitUntilProfileVisible(page)) {
    log("Tutor profile: now visible");
    return { madeVisible: true };
  }

  return { madeVisible: false };
}
