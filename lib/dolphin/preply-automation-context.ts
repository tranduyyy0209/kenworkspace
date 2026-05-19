import type { Browser, BrowserContext } from "playwright-core";

/** Attach Playwright to an existing Dolphin browser context (no mic simulation). */
export async function resolvePreplyAutomationContext(
  browser: Browser,
): Promise<BrowserContext> {
  return browser.contexts()[0] ?? (await browser.newContext());
}
