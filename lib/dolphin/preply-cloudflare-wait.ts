import type { Frame, Page } from "playwright-core";
import { randomPauseMs } from "@/lib/dolphin/human-random";
import { approachClickLocator } from "@/lib/dolphin/playwright-human-macro";
import { wiggleMouseHuman } from "@/lib/dolphin/playwright-human-typing";

const DEFAULT_CLOUDFLARE_TIMEOUT_MS = 180_000;

/** Legacy early-exit window when probing Preply on 4G before proxy swap (login now swaps first). */
export const CLOUDFLARE_SWAP_TRIGGER_MS = 45_000;

function sleep(msMin: number, msMax: number): Promise<void> {
  return new Promise((r) => setTimeout(r, randomPauseMs(msMin, msMax)));
}

/** Cloudflare interstitial / Turnstile on Preply (common on 4G / fresh profiles). */
export async function isCloudflareChallengeVisible(
  page: Page,
): Promise<boolean> {
  const title = (await page.title().catch(() => "")).trim();
  if (/just a moment/i.test(title)) return true;

  const url = page.url();
  if (/cdn-cgi\/challenge|__cf_chl|cf_chl_opt/i.test(url)) return true;

  const verifyText = await page
    .getByText(/verify you are human/i)
    .first()
    .isVisible({ timeout: 1_200 })
    .catch(() => false);
  if (verifyText) return true;

  const turnstileFrame = await page
    .locator(
      'iframe[src*="challenges.cloudflare.com"], iframe[src*="turnstile"], iframe[title*="Cloudflare" i]',
    )
    .first()
    .isVisible({ timeout: 600 })
    .catch(() => false);
  return turnstileFrame;
}

async function clickCloudflareInFrame(frame: Frame): Promise<boolean> {
  const selectors = [
    'input[type="checkbox"]',
    '[role="checkbox"]',
    'label',
    ".ctp-checkbox-label",
    "#challenge-stage",
  ];
  for (const sel of selectors) {
    const loc = frame.locator(sel).first();
    if (await loc.isVisible({ timeout: 1_500 }).catch(() => false)) {
      await loc.click({ timeout: 8_000, force: false }).catch(() => {});
      return true;
    }
  }
  await frame.locator("body").click({ timeout: 5_000 }).catch(() => {});
  return true;
}

/** Best-effort click on Turnstile / "Verify you are human" (often needed on 4G). */
export async function tryClickCloudflareHumanCheck(
  page: Page,
  log: (...args: unknown[]) => void,
): Promise<boolean> {
  if (!(await isCloudflareChallengeVisible(page))) {
    return false;
  }

  log('Cloudflare: clicking "Verify you are human"');
  await wiggleMouseHuman(page).catch(() => {});
  await sleep(200, 900);

  const mainCheckbox = page
    .getByRole("checkbox", { name: /verify you are human/i })
    .first();
  if (await mainCheckbox.isVisible({ timeout: 2_500 }).catch(() => false)) {
    try {
      await approachClickLocator(page, mainCheckbox, { timeout: 12_000 });
      await sleep(400, 1_400);
      return true;
    } catch {
      /* try other targets */
    }
  }

  const verifyLabel = page.getByText(/verify you are human/i).first();
  if (await verifyLabel.isVisible({ timeout: 1_500 }).catch(() => false)) {
    try {
      await approachClickLocator(page, verifyLabel, { timeout: 12_000 });
      await sleep(400, 1_400);
      return true;
    } catch {
      /* continue */
    }
  }

  const iframeSelectors = [
    'iframe[src*="challenges.cloudflare.com"]',
    'iframe[src*="turnstile"]',
    'iframe[title*="Cloudflare" i]',
    'iframe[title*="challenge" i]',
  ];
  for (const sel of iframeSelectors) {
    const handle = await page.locator(sel).first().elementHandle();
    if (!handle) continue;
    const frame = await handle.contentFrame();
    if (!frame) continue;
    if (await clickCloudflareInFrame(frame)) {
      await sleep(500, 1_800);
      return true;
    }
  }

  for (const frame of page.frames()) {
    const u = frame.url();
    if (!/challenges\.cloudflare\.com|turnstile/i.test(u)) continue;
    if (await clickCloudflareInFrame(frame)) {
      await sleep(500, 1_800);
      return true;
    }
  }

  const box = page
    .locator(
      '#challenge-stage, .main-wrapper, [id*="turnstile"], [class*="cf-turnstile"]',
    )
    .first();
  if (await box.isVisible({ timeout: 1_000 }).catch(() => false)) {
    await approachClickLocator(page, box, { timeout: 10_000 }).catch(() => {});
    await sleep(400, 1_200);
    return true;
  }

  return false;
}

/**
 * After opening Preply ref: auto-click Cloudflare when present, then wait until
 * the real Preply page loads. Falls back to polling (manual solve OK).
 *
 * @returns `true` if challenge cleared; `false` if `earlyExitMs` elapsed while still challenged.
 * @throws if full `timeoutMs` elapses without clearing (and no early exit).
 */
export async function waitForCloudflareClear(
  page: Page,
  log: (...args: unknown[]) => void,
  opts?: { timeoutMs?: number; earlyExitMs?: number },
): Promise<boolean> {
  const timeoutMs = opts?.timeoutMs ?? DEFAULT_CLOUDFLARE_TIMEOUT_MS;
  const earlyExitMs = opts?.earlyExitMs;
  const start = Date.now();
  let clicked = false;
  let manualLogged = false;

  while (Date.now() - start < timeoutMs) {
    if (!(await isCloudflareChallengeVisible(page))) {
      log("Cloudflare: cleared — continuing Preply", page.url());
      return true;
    }

    if (
      earlyExitMs != null &&
      earlyExitMs > 0 &&
      Date.now() - start >= earlyExitMs
    ) {
      log(
        `Cloudflare: still challenged after ${Math.round(earlyExitMs / 1000)}s — may swap proxy`,
      );
      return false;
    }

    if (!clicked) {
      clicked = await tryClickCloudflareHumanCheck(page, log);
    } else if (!manualLogged && Date.now() - start > 25_000) {
      manualLogged = true;
      log(
        'Cloudflare: still waiting — tick "Verify you are human" in the Dolphin tab if needed',
      );
    }

    await sleep(1_200, 3_200);
  }

  throw new Error(
    `Cloudflare "Verify you are human" did not clear within ${Math.round(timeoutMs / 60_000)} minutes. Complete it in the Dolphin Preply tab, then rerun login.`,
  );
}
