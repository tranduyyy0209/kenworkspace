import type { Page } from "playwright-core";
import { randomPauseMs } from "@/lib/dolphin/human-random";
import { approachClickLocator } from "@/lib/dolphin/playwright-human-macro";

function resendConfirmationControl(page: Page) {
  return page
    .getByRole("button", { name: /resend confirmation email/i })
    .or(page.getByRole("link", { name: /resend confirmation email/i }))
    .or(page.getByText(/resend confirmation email/i));
}

/** Click “Resend confirmation email” on Preply if the verify banner is visible. */
export async function tryResendPreplyConfirmationEmail(
  page: Page,
  log: (...args: unknown[]) => void,
): Promise<boolean> {
  const verifyBanner = page.getByText(/verify your email/i).first();
  const visible = await verifyBanner
    .isVisible({ timeout: 6_000 })
    .catch(() => false);
  if (!visible) return false;
  const resend = resendConfirmationControl(page).first();
  try {
    await resend.waitFor({ state: "visible", timeout: 8_000 });
    await approachClickLocator(page, resend, { timeout: 10_000 });
    log("Preply signup: clicked Resend confirmation email");
    await page.waitForTimeout(randomPauseMs(1_200, 2_800));
    return true;
  } catch {
    return false;
  }
}

/** Best-effort: open latest Preply confirm mail in Gmail and click the link. */
export async function confirmPreplyEmailFromGmail(
  page: Page,
  log: (...args: unknown[]) => void,
): Promise<boolean> {
  try {
    if (!/mail\.google\.com/i.test(page.url())) {
      await page.goto("https://mail.google.com/mail/u/0/", {
        waitUntil: "domcontentloaded",
        timeout: 45_000,
      });
    }
    await page.waitForTimeout(randomPauseMs(800, 1_800));

    const search = page
      .locator(
        'input[aria-label="Search mail"], input[placeholder*="Search"], input[name="q"]',
      )
      .first();
    if (await search.isVisible({ timeout: 8_000 }).catch(() => false)) {
      await search.click({ timeout: 5_000 }).catch(() => {});
      await search.fill("from:preply confirm");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(randomPauseMs(2_000, 4_000));
    }

    const row = page
      .locator("tr.zA, div.Cp tr, [role='row']")
      .filter({ hasText: /preply|confirm|verify/i })
      .first();
    if (await row.isVisible({ timeout: 12_000 }).catch(() => false)) {
      await row.click({ timeout: 8_000 }).catch(() => {});
      await page.waitForTimeout(randomPauseMs(1_000, 2_200));
    }

    const confirmLink = page
      .locator('a[href*="preply.com"]')
      .filter({ hasText: /confirm|verify/i })
      .first();

    const ctx = page.context();
    const popupPromise = ctx.waitForEvent("page", { timeout: 18_000 }).catch(
      () => null,
    );
    await approachClickLocator(page, confirmLink, { timeout: 14_000 });
    const popup = await popupPromise;
    if (popup) {
      await popup.waitForLoadState("domcontentloaded").catch(() => {});
      log("Preply email confirm: opened link", popup.url().slice(0, 120));
      return true;
    }
    log("Preply email confirm: clicked link in Gmail");
    return true;
  } catch (err) {
    log(
      "Preply email confirm in Gmail failed (finish manually in inbox)",
      err instanceof Error ? err.message : err,
    );
    return false;
  }
}
