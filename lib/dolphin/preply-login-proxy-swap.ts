import type { Browser, BrowserContext, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { randomPauseMs } from "@/lib/dolphin/human-random";
import { patchDolphinBrowserProfileProxy } from "@/lib/dolphin/dolphin-cloud-profile";
import {
  attachDolphinBrowserProfile,
  stopDolphinBrowserProfile,
} from "@/lib/dolphin/local-api-start-profile";
import {
  CLOUDFLARE_SWAP_TRIGGER_MS,
  waitForCloudflareClear,
} from "@/lib/dolphin/preply-cloudflare-wait";
import type { ParsedProxy } from "@/lib/dolphin/types";

export async function openPreplyRefAndWaitForCloudflare(
  page: Page,
  refLink: string,
  log: (...args: unknown[]) => void,
  opts?: { earlyExitMs?: number },
): Promise<boolean> {
  log("Preply email signup: opening ref link", refLink);
  await page
    .goto(refLink, { waitUntil: "domcontentloaded", timeout: 60_000 })
    .catch(() => {});
  return waitForCloudflareClear(page, log, {
    earlyExitMs: opts?.earlyExitMs,
  });
}

/**
 * Stop Dolphin, PATCH profile to ISP fallback proxy, restart, verify Google cookies.
 */
export async function reconnectDolphinWithPreplyFallbackProxy(params: {
  profileId: string;
  fallbackProxy: ParsedProxy;
  closeBrowser: () => Promise<void>;
  log: (...args: unknown[]) => void;
}): Promise<{ browser: Browser; context: BrowserContext }> {
  const { profileId, fallbackProxy, closeBrowser, log } = params;
  log(
    "Preply: Cloudflare stuck on 4G — swapping profile proxy to fallback ISP",
    `${fallbackProxy.host}:${fallbackProxy.port}`,
  );
  await closeBrowser();
  await stopDolphinBrowserProfile(profileId);
  await patchDolphinBrowserProfileProxy(profileId, fallbackProxy);
  await new Promise((r) => setTimeout(r, randomPauseMs(1_400, 2_600)));
  const { wsEndpoint } = await attachDolphinBrowserProfile(profileId);
  const browser = await chromium.connectOverCDP(wsEndpoint);
  const context = browser.contexts()[0] ?? (await browser.newContext());
  const check = await context.newPage();
  check.setDefaultTimeout(30_000);
  log("Preply: confirming Google session after proxy swap");
  await check
    .goto("https://myaccount.google.com/", {
      waitUntil: "domcontentloaded",
      timeout: 45_000,
    })
    .catch(() => {});
  log("Preply: Google session check tab left open (never close tabs on Gmail flow)");
  return { browser, context };
}

export { CLOUDFLARE_SWAP_TRIGGER_MS };
