import type { Page } from "playwright-core";
import { randInt, randomPauseMs } from "@/lib/dolphin/human-random";
import { preplyLocaleFromReferralLink } from "@/lib/dolphin/parsers";
import {
  approachClickLocator,
  dwellReadPage,
} from "@/lib/dolphin/playwright-human-macro";
import {
  preLoginWarmTargetMs,
  preSignupWarmTargetMs,
  sleepTrustMs,
} from "@/lib/dolphin/preply-trust-pacing";

export function preplyHomepageUrlFromLocale(locale: string): string {
  const lo = (locale.trim().toLowerCase() || "en").slice(0, 2);
  return `https://preply.com/${lo}/`;
}

export function preplyHomepageUrlFromReferralLink(refLink?: string): string {
  return preplyHomepageUrlFromLocale(preplyLocaleFromReferralLink(refLink ?? ""));
}

/**
 * Passive homepage session: scroll + idle until at least `targetIdleMs` elapsed.
 * Does not click signup/login — mimics browsing before a referral link.
 */
export async function warmPreplyHomepageOnPage(
  page: Page,
  opts: {
    homepageUrl: string;
    targetIdleMs?: number;
    log?: (...args: unknown[]) => void;
  },
): Promise<void> {
  const log = opts.log ?? (() => {});
  const targetIdleMs = opts.targetIdleMs ?? preSignupWarmTargetMs();
  const started = Date.now();

  page.setDefaultTimeout(60_000);
  log(
    "Preply trust warm: homepage",
    opts.homepageUrl,
    `target ~${Math.round(targetIdleMs / 1000)}s`,
  );

  await page
    .goto(opts.homepageUrl, {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    })
    .catch(() => {});
  await page.waitForLoadState("load", { timeout: 12_000 }).catch(() => {});
  await sleepTrustMs(randomPauseMs(2_000, 6_000));

  let passes = 0;
  const maxPasses = 14;
  while (Date.now() - started < targetIdleMs && passes < maxPasses) {
    await page.mouse.wheel(0, randInt(120, 420)).catch(() => {});
    await sleepTrustMs(randomPauseMs(2_500, 9_500));
    if (Math.random() < 0.28) {
      await page.mouse.wheel(0, -randInt(80, 260)).catch(() => {});
      await sleepTrustMs(randomPauseMs(1_200, 4_500));
    }
    passes++;
  }

  const remaining = targetIdleMs - (Date.now() - started);
  if (remaining > 0) {
    log("Preply trust warm: idle", `${Math.round(remaining / 1000)}s`);
    await sleepTrustMs(remaining);
  }

  log(
    "Preply trust warm: done",
    `${Math.round((Date.now() - started) / 1000)}s on homepage`,
  );
}

async function dismissPreplyCookieBanner(page: Page): Promise<void> {
  const cookieButtons = [
    /accept all/i,
    /allow all/i,
    /accept cookies/i,
    /i agree/i,
  ];
  await Promise.race([
    ...cookieButtons.map((re) =>
      page
        .getByRole("button", { name: re })
        .first()
        .click({ timeout: 2_000 })
        .catch(() => {}),
    ),
    page
      .getByRole("button", { name: /close|dismiss/i })
      .first()
      .click({ timeout: 2_000 })
      .catch(() => {}),
    page.waitForTimeout(randomPauseMs(1_200, 2_800)),
  ]).catch(() => {});
}

function normalizePreplyLocale(locale?: string): string {
  const lo = (locale ?? "en").replace(/[^a-z]/gi, "").slice(0, 2).toLowerCase();
  return lo.length === 2 ? lo : "en";
}

export function isPreplyLoggedInUrl(url: string): boolean {
  return /preply\.com/i.test(url) && !/\/(login|auth)\b/i.test(url);
}

/**
 * Warm homepage → header "Log in" (human click) → login form.
 * Falls back to direct /{locale}/login if the header control is missing.
 */
export async function openPreplyLoginViaHomepageWarm(
  page: Page,
  opts?: {
    locale?: string;
    log?: (...args: unknown[]) => void;
  },
): Promise<void> {
  const log = opts?.log ?? (() => {});
  const locale = normalizePreplyLocale(opts?.locale);
  const loginUrl = `https://preply.com/${locale}/login`;
  const homepageUrl = preplyHomepageUrlFromLocale(locale);

  page.setDefaultTimeout(45_000);

  if (isPreplyLoggedInUrl(page.url())) return;

  const onLoginWithForm =
    /\/login/i.test(page.url()) &&
    (await page
      .locator('input[type="email"], input[name="email"]')
      .first()
      .isVisible({ timeout: 2_500 })
      .catch(() => false));
  if (onLoginWithForm) {
    await dismissPreplyCookieBanner(page);
    return;
  }

  await warmPreplyHomepageOnPage(page, {
    homepageUrl,
    targetIdleMs: preLoginWarmTargetMs(),
    log,
  });
  await sleepTrustMs(randomPauseMs(450, 1_600));
  await dismissPreplyCookieBanner(page);

  if (Math.random() < 0.42) {
    await dwellReadPage(page, { weight: "light" }).catch(() => {});
  }
  await sleepTrustMs(randomPauseMs(500, 1_400));

  let logInClicked = false;
  const tryLogIn = async (fn: () => Promise<void>): Promise<boolean> => {
    try {
      await fn();
      return true;
    } catch {
      return false;
    }
  };

  logInClicked =
    (await tryLogIn(() =>
      approachClickLocator(
        page,
        page.getByRole("link", { name: /^log in$/i }).first(),
        { timeout: 8_000 },
      ),
    )) ||
    (await tryLogIn(() =>
      approachClickLocator(
        page,
        page.getByRole("button", { name: /^log in$/i }).first(),
        { timeout: 8_000 },
      ),
    )) ||
    (await tryLogIn(() =>
      approachClickLocator(
        page,
        page.getByRole("link", { name: /log in/i }).first(),
        { timeout: 8_000 },
      ),
    ));

  if (!logInClicked) {
    log("Preply login: header Log in not found — direct login URL");
    await page.goto(loginUrl, {
      waitUntil: "domcontentloaded",
      timeout: 45_000,
    });
  } else {
    await page
      .waitForURL(/\/login/i, {
        timeout: 18_000,
        waitUntil: "domcontentloaded",
      })
      .catch(() => {});
  }

  await sleepTrustMs(randomPauseMs(550, 1_700));
  await dismissPreplyCookieBanner(page);
}
