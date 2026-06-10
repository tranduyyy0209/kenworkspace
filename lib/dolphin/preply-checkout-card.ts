import type { Frame, Locator, Page } from "playwright-core";
import { randomPauseMs } from "@/lib/dolphin/human-random";
import { approachClickLocator } from "@/lib/dolphin/playwright-human-macro";
import { typeCheckoutFieldHuman } from "@/lib/dolphin/playwright-human-typing";

async function findVisibleSkyflowInput(
  page: Page,
  name: string,
): Promise<{ frame: Frame; input: Locator } | null> {
  for (const frame of page.frames()) {
    const input = frame.locator(`[name="${name}"]`).first();
    const count = await input.count().catch(() => 0);
    if (count === 0) continue;
    const visible = await input.isVisible({ timeout: 500 }).catch(() => false);
    if (!visible) continue;
    return { frame, input };
  }
  return null;
}

async function skyflowFieldHasValue(
  page: Page,
  name: string,
  expected: string,
): Promise<boolean> {
  const found = await findVisibleSkyflowInput(page, name);
  if (!found) return false;
  const current = await found.input.inputValue().catch(() => "");
  const norm = (s: string) => s.replace(/\s/g, "").trim();
  return norm(current) === norm(expected);
}

/**
 * Skyflow card field — exactly one visible iframe input per field name.
 */
async function fillSkyflowInputOnce(
  page: Page,
  name: string,
  value: string,
  log: (...args: unknown[]) => void,
  fast: boolean,
): Promise<void> {
  if (await skyflowFieldHasValue(page, name, value)) {
    log(`Checkout card: [name="${name}"] already filled — skip`);
    return;
  }

  const found = await findVisibleSkyflowInput(page, name);
  if (!found) {
    throw new Error(
      `Checkout card: Skyflow input [name="${name}"] not found on this checkout tab`,
    );
  }

  const { input } = found;
  await input.scrollIntoViewIfNeeded().catch(() => {});
  if (fast) {
    await input.click({ timeout: 8_000 });
    await input.fill(value);
  } else {
    await typeCheckoutFieldHuman(input, value, page);
  }
  log(`Checkout card: filled [name="${name}"] on active checkout tab`);
}

async function waitForSkyflowReady(
  page: Page,
  log: (...args: unknown[]) => void,
  fast: boolean,
): Promise<void> {
  const deadline = Date.now() + (fast ? 12_000 : 20_000);
  while (Date.now() < deadline) {
    if (await findVisibleSkyflowInput(page, "card_number")) return;
    await page.waitForTimeout(fast ? 200 : 350);
  }
  await page
    .waitForFunction(
      () =>
        [...document.querySelectorAll("iframe")].some((f) =>
          (f.id ?? "").toLowerCase().includes("skyflow"),
        ),
      { timeout: fast ? 6_000 : 10_000 },
    )
    .catch(() => {});
  log("Checkout card: waiting for Skyflow iframes…");
}

/** Select Card payment method once — skip if already active or fields visible. */
async function selectCardPaymentMethodOnce(
  page: Page,
  log: (...args: unknown[]) => void,
  fast: boolean,
): Promise<void> {
  if (await findVisibleSkyflowInput(page, "card_number")) {
    log("Checkout card: Skyflow card fields already visible — skip payment tabs");
    return;
  }

  const byQa = page.locator('[data-qa-id="payment-method-card"]').first();
  const byRole = page.getByRole("button", { name: /^card$/i }).first();
  const tab = (await byQa.isVisible({ timeout: 1_500 }).catch(() => false))
    ? byQa
    : byRole;

  const visible = await tab.isVisible({ timeout: fast ? 2_000 : 4_000 }).catch(() => false);
  if (!visible) {
    log("Checkout card: Card payment tab not shown (may already be on card form)");
    return;
  }

  const selected =
    (await tab.getAttribute("aria-selected").catch(() => null)) === "true" ||
    (await tab.getAttribute("aria-pressed").catch(() => null)) === "true" ||
    (await tab.getAttribute("data-active").catch(() => null)) === "true";
  if (selected) {
    log("Checkout card: Card method already selected");
    return;
  }

  log("Checkout card: selecting Card payment method (once)");
  if (fast) {
    await tab.click({ timeout: 8_000 });
  } else {
    await approachClickLocator(page, tab, { timeout: 8_000, approach: false });
  }
  await page.waitForTimeout(fast ? 250 : randomPauseMs(400, 700));
}

export type CheckoutCardOpts = {
  cardNumber: string;
  expiryDate: string;
  cvv: string;
  /** If true, click "Book lesson and pay" after filling (default false). */
  submitPayment?: boolean;
  pace?: "human" | "fast";
};

/**
 * Fill the Preply Skyflow checkout form on **one** checkout tab.
 * Caller must pass the page from {@link acquirePreplyCheckoutPage}.
 */
export async function fillPreplyCheckoutCard(
  page: Page,
  opts: CheckoutCardOpts,
  log: (...args: unknown[]) => void,
): Promise<void> {
  const { cardNumber, expiryDate, cvv } = opts;
  const fast = opts.pace === "fast";

  if (!/\/checkout\//i.test(page.url())) {
    throw new Error(
      `Checkout card: refuse to fill — not on /checkout/ (got ${page.url().slice(0, 100)})`,
    );
  }

  page.setDefaultTimeout(fast ? 30_000 : 60_000);
  await page.bringToFront().catch(() => {});
  log("Checkout card: active tab", page.url());

  await page.waitForLoadState("domcontentloaded").catch(() => {});
  if (!fast) {
    await page.waitForTimeout(randomPauseMs(300, 600));
  }

  await selectCardPaymentMethodOnce(page, log, fast);
  await waitForSkyflowReady(page, log, fast);

  const pan = cardNumber.replace(/\s/g, "");
  const expiry = expiryDate.replace(/[^0-9/]/g, "");
  const cvc = cvv.trim();

  await fillSkyflowInputOnce(page, "card_number", pan, log, fast);
  if (!fast) {
    await page.waitForTimeout(randomPauseMs(200, 500));
  }

  await fillSkyflowInputOnce(page, "expiry_date", expiry, log, fast);
  if (!fast) {
    await page.waitForTimeout(randomPauseMs(200, 500));
  }

  await fillSkyflowInputOnce(page, "security_code", cvc, log, fast);
  if (!fast) {
    await page.waitForTimeout(randomPauseMs(300, 600));
  }

  try {
    const saveCheckbox = page
      .getByRole("checkbox", { name: /save this card for future/i })
      .first();
    const visible = await saveCheckbox.isVisible({ timeout: 3_000 }).catch(() => false);
    if (visible) {
      const checked = await saveCheckbox.isChecked({ timeout: 1_500 }).catch(() => false);
      if (checked) {
        if (fast) {
          await saveCheckbox.click({ timeout: 6_000 });
        } else {
          await approachClickLocator(page, saveCheckbox, {
            timeout: 8_000,
            approach: false,
          });
        }
        log("Checkout card: unchecked 'Save this card for future payments'");
      }
    }
  } catch (err) {
    log(
      "Checkout card: save-card checkbox (non-fatal)",
      err instanceof Error ? err.message : err,
    );
  }

  if (opts.submitPayment) {
    log("Checkout card: clicking Book lesson and pay…");
    const payBtn = page
      .getByRole("button", { name: /book lesson and pay/i })
      .or(page.getByRole("button", { name: /^pay$/i }))
      .first();
    if (fast) {
      await payBtn.click({ timeout: 15_000 });
    } else {
      await approachClickLocator(page, payBtn, { timeout: 15_000, approach: false });
    }
    log("Checkout card: payment button clicked");
    await page
      .waitForURL((url) => !url.pathname.includes("/checkout/"), { timeout: 30_000 })
      .catch(() => {
        log("Checkout card: did not navigate away from checkout (non-fatal)");
      });
  }
}
