import type { Page } from "playwright-core";
import { randomPauseMs } from "@/lib/dolphin/human-random";
import { approachClickLocator } from "@/lib/dolphin/playwright-human-macro";

/**
 * Skyflow renders each card field inside its own sandboxed <iframe>.
 * We iterate all frames to find the one containing the target input by `name`.
 */
async function fillSkyflowInput(
  page: Page,
  name: string,
  value: string,
  log: (...args: unknown[]) => void,
): Promise<void> {
  const frames = page.frames();
  for (const frame of frames) {
    try {
      const input = frame.locator(`[name="${name}"]`);
      const count = await input.count().catch(() => 0);
      if (count === 0) continue;
      const visible = await input.isVisible({ timeout: 3_000 }).catch(() => false);
      if (!visible) continue;
      await input.click({ timeout: 5_000 });
      await page.waitForTimeout(randomPauseMs(120, 400));
      // Skyflow inputs reject .fill() in some versions — use keyboard instead.
      await input.press("Control+a").catch(() => input.press("Meta+a").catch(() => {}));
      await input.type(value, { delay: randomPauseMs(40, 110) });
      log(`Checkout card: filled [name="${name}"]`);
      return;
    } catch {
      // Try next frame.
    }
  }
  throw new Error(`Checkout card: Skyflow input [name="${name}"] not found in any frame`);
}

export type CheckoutCardOpts = {
  cardNumber: string;
  expiryDate: string;
  cvv: string;
  /** If true, click "Book lesson and pay" after filling (default false). */
  submitPayment?: boolean;
};

/**
 * Fill the Preply Skyflow checkout form and uncheck "Save this card for future payments".
 * Caller is responsible for navigating to the checkout URL before calling this.
 */
export async function fillPreplyCheckoutCard(
  page: Page,
  opts: CheckoutCardOpts,
  log: (...args: unknown[]) => void,
): Promise<void> {
  const { cardNumber, expiryDate, cvv } = opts;

  page.setDefaultTimeout(60_000);
  log("Checkout card: waiting for checkout page to load…");

  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await page.waitForTimeout(randomPauseMs(400, 900));

  // Click the "Card" payment tab first — avoids accidentally activating Apple/Google Pay.
  const cardTab = page
    .getByRole("button", { name: /^card$/i })
    .or(page.locator('[data-qa-id="payment-method-card"]'))
    .first();
  const cardTabVisible = await cardTab.isVisible({ timeout: 6_000 }).catch(() => false);
  if (cardTabVisible) {
    log("Checkout card: selecting Card payment method");
    await approachClickLocator(page, cardTab, { timeout: 8_000 });
    await page.waitForTimeout(randomPauseMs(400, 900));
  }

  // Wait for at least one Skyflow iframe to appear.
  await page
    .waitForFunction(
      () =>
        [...document.querySelectorAll("iframe")].some((f) =>
          (f.id ?? "").toLowerCase().includes("skyflow"),
        ),
      { timeout: 20_000 },
    )
    .catch(async () => {
      await page.waitForTimeout(2_000);
    });

  await page.waitForTimeout(randomPauseMs(600, 1_200));

  // Fill card number.
  await fillSkyflowInput(page, "card_number", cardNumber.replace(/\s/g, ""), log);
  await page.waitForTimeout(randomPauseMs(300, 800));

  // Fill expiry date (MM/YY).
  await fillSkyflowInput(page, "expiry_date", expiryDate.replace(/[^0-9/]/g, ""), log);
  await page.waitForTimeout(randomPauseMs(300, 800));

  // Fill CVV/CVC.
  await fillSkyflowInput(page, "security_code", cvv.trim(), log);
  await page.waitForTimeout(randomPauseMs(400, 900));

  // Uncheck "Save this card for future payments" if checked.
  try {
    const saveCheckbox = page
      .getByRole("checkbox", { name: /save this card for future/i })
      .or(page.locator('input[type="checkbox"]').filter({ hasText: /save/i }))
      .first();
    const visible = await saveCheckbox.isVisible({ timeout: 4_000 }).catch(() => false);
    if (visible) {
      const checked = await saveCheckbox.isChecked({ timeout: 2_000 }).catch(() => false);
      if (checked) {
        await approachClickLocator(page, saveCheckbox, { timeout: 8_000 });
        log("Checkout card: unchecked 'Save this card for future payments'");
        await page.waitForTimeout(randomPauseMs(300, 700));
      } else {
        log("Checkout card: 'Save this card' already unchecked");
      }
    }
  } catch (err) {
    log(
      "Checkout card: could not find/uncheck save-card checkbox (non-fatal)",
      err instanceof Error ? err.message : err,
    );
  }

  if (opts.submitPayment) {
    log("Checkout card: clicking Book lesson and pay…");
    const payBtn = page
      .getByRole("button", { name: /book lesson and pay/i })
      .or(page.getByRole("button", { name: /pay/i }))
      .first();
    await approachClickLocator(page, payBtn, { timeout: 15_000 });
    log("Checkout card: payment button clicked");
    // Wait for navigation away from checkout (confirmation page).
    await page
      .waitForURL((url) => !url.pathname.includes("/checkout/"), { timeout: 30_000 })
      .catch(() => {
        log("Checkout card: did not navigate away from checkout (non-fatal)");
      });
  }
}
