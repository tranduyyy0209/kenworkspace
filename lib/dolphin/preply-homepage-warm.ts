import type { Page } from "playwright-core";
import { randInt, randomPauseMs } from "@/lib/dolphin/human-random";
import { preplyLocaleFromReferralLink } from "@/lib/dolphin/parsers";
import {
  approachClickLocator,
  dwellReadPage,
} from "@/lib/dolphin/playwright-human-macro";
import { clearFieldThoroughly } from "@/lib/dolphin/playwright-human-typing";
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
 * URL-only checks misread an open home tab with an expired session as "logged in".
 * Prefer login form visibility + signed-in chrome before skipping automation.
 */
export async function isPreplyProbablyLoggedIn(
  page: Page,
  opts?: { markerTimeoutMs?: number },
): Promise<boolean> {
  const markerMs = opts?.markerTimeoutMs ?? 500;
  if (await preplyLoginEmailFieldVisible(page, 400)) return false;
  if (/\/(login|auth)\b/i.test(page.url())) return false;
  if (!/preply\.com/i.test(page.url())) return false;

  const signedInMarkers = [
    page.locator('[data-qa-id="header-user-menu"]').first(),
    page.locator('[data-qa-id="header-messages-btn"]').first(),
    page.locator('a[href*="/messages"]').first(),
    page.locator('a[href*="/settings"]').first(),
    page.getByRole("link", { name: /^log out$/i }).first(),
  ];
  const hits = await Promise.all(
    signedInMarkers.map((loc) =>
      loc.isVisible({ timeout: markerMs }).catch(() => false),
    ),
  );
  return hits.some(Boolean);
}

export async function preplyLoginEmailFieldVisible(
  page: Page,
  timeoutMs = 2_500,
): Promise<boolean> {
  return page
    .locator(
      'input[type="email"], input[name="email"], input[autocomplete="email"]',
    )
    .first()
    .isVisible({ timeout: timeoutMs })
    .catch(() => false);
}

/** Header / landing "Log in" — `<a role="button" data-qa-id="header-login-btn">`. */
export async function clickPreplyHeaderLogInButton(
  page: Page,
  log?: (...args: unknown[]) => void,
): Promise<boolean> {
  const tryClick = async (locator: ReturnType<Page["locator"]>): Promise<boolean> => {
    if (!(await locator.isVisible({ timeout: 1_500 }).catch(() => false))) {
      return false;
    }
    try {
      await approachClickLocator(page, locator, { timeout: 8_000 });
      return true;
    } catch {
      return false;
    }
  };

  const candidates = [
    page.locator('[data-qa-id="header-login-btn"]').first(),
    page.locator('a[href*="/login"][data-qa-id="header-login-btn"]').first(),
    page.getByRole("button", { name: /^log in$/i }).first(),
    page.getByRole("link", { name: /^log in$/i }).first(),
    page.locator('a[href*="/login"]').filter({ hasText: /log in/i }).first(),
  ];

  for (const loc of candidates) {
    if (await tryClick(loc)) {
      log?.("Preply login: clicked header Log in");
      return true;
    }
  }
  return false;
}

/**
 * Open the email/password form: click header Log in when needed, else direct /login URL.
 * Safe to call right before typing credentials.
 */
export async function ensurePreplyLoginFormReady(
  page: Page,
  opts?: {
    locale?: string;
    log?: (...args: unknown[]) => void;
  },
): Promise<void> {
  const log = opts?.log ?? (() => {});
  const locale = normalizePreplyLocale(opts?.locale);
  const loginUrl = `https://preply.com/${locale}/login`;

  page.setDefaultTimeout(45_000);

  if (
    isPreplyLoggedInUrl(page.url()) &&
    (await isPreplyProbablyLoggedIn(page, { markerTimeoutMs: 1_500 }))
  ) {
    return;
  }

  await dismissPreplyCookieBanner(page);

  if (await preplyLoginEmailFieldVisible(page)) return;

  const clicked = await clickPreplyHeaderLogInButton(page, log);
  if (clicked) {
    await page
      .waitForURL(/\/login/i, {
        timeout: 18_000,
        waitUntil: "domcontentloaded",
      })
      .catch(() => {});
    await sleepTrustMs(randomPauseMs(550, 1_700));
    await dismissPreplyCookieBanner(page);
  }

  if (!(await preplyLoginEmailFieldVisible(page))) {
    log("Preply login: form not open — direct login URL");
    await page.goto(loginUrl, {
      waitUntil: "domcontentloaded",
      timeout: 45_000,
    });
    await sleepTrustMs(randomPauseMs(450, 1_200));
    await dismissPreplyCookieBanner(page);
  }

  await page
    .locator(
      'input[type="email"], input[name="email"], input[autocomplete="email"]',
    )
    .first()
    .waitFor({ state: "visible", timeout: 25_000 });
}

/** Step before typing: wipe Preply autofill in email + password fields. */
export async function clearPreplyLoginFormFields(
  page: Page,
  log?: (...args: unknown[]) => void,
): Promise<void> {
  const selectors = [
    'input[type="email"], input[name="email"], input[autocomplete="email"]',
    'input[type="password"], input[name="password"], input[autocomplete="current-password"]',
  ] as const;

  for (const sel of selectors) {
    const field = page.locator(sel).first();
    if (!(await field.isVisible({ timeout: 1_000 }).catch(() => false))) continue;
    const val = await field.inputValue().catch(() => "");
    if (!val) continue;
    log?.("Preply login: clearing saved value in form field");
    await clearFieldThoroughly(field, page);
  }
}

/** Submit on login form — `<button data-qa-id="finish-login-btn" type="submit">Log in</button>`. */
export async function clickPreplyLoginSubmitButton(
  page: Page,
  log?: (...args: unknown[]) => void,
): Promise<void> {
  const candidates = [
    page.locator('[data-qa-id="finish-login-btn"]').first(),
    page.locator('button[type="submit"][data-qa-id="finish-login-btn"]').first(),
    page.getByRole("button", { name: /^log in$/i }).first(),
    page.locator('button[type="submit"]').filter({ hasText: /^log in$/i }).first(),
    page.locator('button[type="submit"]').first(),
  ];

  for (const loc of candidates) {
    if (!(await loc.isVisible({ timeout: 2_000 }).catch(() => false))) continue;
    log?.("Preply login: clicking submit (Log in)");
    await approachClickLocator(page, loc, { timeout: 12_000 });
    return;
  }

  throw new Error("Preply login submit button not found (finish-login-btn).");
}

/**
 * Open /login immediately — no homepage scroll warm (15–45s).
 * Used by Preply login panel and trial auto-login so Dolphin shows the form right away.
 */
export async function openPreplyLoginTabFast(
  page: Page,
  opts?: {
    locale?: string;
    log?: (...args: unknown[]) => void;
  },
): Promise<void> {
  const log = opts?.log ?? (() => {});
  const locale = normalizePreplyLocale(opts?.locale);
  const loginUrl = `https://preply.com/${locale}/login`;

  page.setDefaultTimeout(45_000);
  await page.bringToFront().catch(() => {});

  if (await preplyLoginEmailFieldVisible(page, 800)) {
    await dismissPreplyCookieBanner(page);
    return;
  }

  if (await isPreplyProbablyLoggedIn(page, { markerTimeoutMs: 2_500 })) {
    return;
  }

  const currentUrl = page.url();
  const onPreplyShell =
    /preply\.com/i.test(currentUrl) && !/\/(login|auth)\b/i.test(currentUrl);

  // Home / classroom shell: same tab — header Log in (avoid /login redirect loop → /home).
  if (onPreplyShell) {
    const clicked = await clickPreplyHeaderLogInButton(page, log);
    if (clicked) {
      await page
        .waitForURL(/\/login/i, {
          timeout: 18_000,
          waitUntil: "domcontentloaded",
        })
        .catch(() => {});
      await dismissPreplyCookieBanner(page);
      if (await preplyLoginEmailFieldVisible(page, 2_000)) return;
      if (await isPreplyProbablyLoggedIn(page, { markerTimeoutMs: 1_500 })) {
        return;
      }
    }
  }

  const isBrokenPreplyPage = async (): Promise<boolean> => {
    const text = (await page.locator("body").innerText().catch(() => "")) ?? "";
    return /something went wrong|doesn'?t exist|hasn'?t been built yet/i.test(
      text,
    );
  };

  const gotoLogin = async () => {
    log("Preply login: direct /login");
    await page.goto(loginUrl, {
      waitUntil: "domcontentloaded",
      timeout: 45_000,
    });
    await dismissPreplyCookieBanner(page);
    if (await isBrokenPreplyPage()) {
      log("Preply login: broken page — reload once");
      await page.reload({ waitUntil: "domcontentloaded", timeout: 45_000 });
      await dismissPreplyCookieBanner(page);
    }
  };

  if (/\/(login|auth)\b/i.test(page.url())) {
    await dismissPreplyCookieBanner(page);
    if (!(await preplyLoginEmailFieldVisible(page, 500))) {
      await gotoLogin();
    }
  } else if (!onPreplyShell) {
    await gotoLogin();
  } else if (!(await preplyLoginEmailFieldVisible(page, 400))) {
    log("Preply login: shell tab — retry direct /login");
    await gotoLogin();
  }

  if (await isPreplyProbablyLoggedIn(page, { markerTimeoutMs: 2_500 })) {
    return;
  }

  const emailField = page
    .locator(
      'input[type="email"], input[name="email"], input[autocomplete="email"]',
    )
    .first();
  try {
    await emailField.waitFor({ state: "visible", timeout: 20_000 });
  } catch {
    // Preply often redirects /login → /home without the email form — recover via header Log in.
    log("Preply login: form missing after /login — trying header Log in");
    const clicked = await clickPreplyHeaderLogInButton(page, log);
    if (clicked) {
      await page
        .waitForURL(/\/login/i, {
          timeout: 18_000,
          waitUntil: "domcontentloaded",
        })
        .catch(() => {});
      await dismissPreplyCookieBanner(page);
    }
    if (!(await preplyLoginEmailFieldVisible(page, 2_000))) {
      log("Preply login: retry direct /login");
      await page.goto(loginUrl, {
        waitUntil: "load",
        timeout: 45_000,
      });
      await dismissPreplyCookieBanner(page);
    }
    if (await isPreplyProbablyLoggedIn(page, { markerTimeoutMs: 2_500 })) {
      return;
    }
    try {
      await ensurePreplyLoginFormReady(page, { locale, log });
    } catch {
      const currentUrl = page.url();
      const broken = await page
        .locator("body")
        .innerText()
        .then((t) => /something went wrong|doesn'?t exist/i.test(t))
        .catch(() => false);
      throw new Error(
        broken
          ? `Preply did not load (${currentUrl || "unknown tab"}) — proxy or network issue in Dolphin. Open preply.com manually in this profile, fix proxy, then retry.`
          : `Preply login form did not appear (${currentUrl || "unknown tab"}). Check Dolphin proxy and that the profile can load preply.com.`,
      );
    }
  }
  await page.bringToFront().catch(() => {});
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
    /** Preply login panel — skip 15–45s scroll warm; still clicks Log in when needed. */
    skipWarm?: boolean;
  },
): Promise<void> {
  const log = opts?.log ?? (() => {});
  const locale = normalizePreplyLocale(opts?.locale);
  const homepageUrl = preplyHomepageUrlFromLocale(locale);

  page.setDefaultTimeout(45_000);

  if (isPreplyLoggedInUrl(page.url())) return;

  if (await preplyLoginEmailFieldVisible(page)) {
    await dismissPreplyCookieBanner(page);
    return;
  }

  // Already on Preply (e.g. homepage) — click Log in before a long warm scroll.
  if (/preply\.com/i.test(page.url())) {
    await dismissPreplyCookieBanner(page);
    if (await clickPreplyHeaderLogInButton(page, log)) {
      await page
        .waitForURL(/\/login/i, {
          timeout: 18_000,
          waitUntil: "domcontentloaded",
        })
        .catch(() => {});
      await sleepTrustMs(randomPauseMs(550, 1_700));
      if (await preplyLoginEmailFieldVisible(page)) {
        await dismissPreplyCookieBanner(page);
        return;
      }
    }
  }

  if (!opts?.skipWarm) {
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

    await clickPreplyHeaderLogInButton(page, log);
    await page
      .waitForURL(/\/login/i, {
        timeout: 18_000,
        waitUntil: "domcontentloaded",
      })
      .catch(() => {});
    await sleepTrustMs(randomPauseMs(550, 1_700));
  } else {
    await page
      .goto(homepageUrl, { waitUntil: "domcontentloaded", timeout: 45_000 })
      .catch(() => {});
    await sleepTrustMs(randomPauseMs(800, 2_200));
    await dismissPreplyCookieBanner(page);
    await clickPreplyHeaderLogInButton(page, log);
    await page
      .waitForURL(/\/login/i, {
        timeout: 18_000,
        waitUntil: "domcontentloaded",
      })
      .catch(() => {});
    await sleepTrustMs(randomPauseMs(550, 1_700));
  }

  await ensurePreplyLoginFormReady(page, { locale, log });
}
