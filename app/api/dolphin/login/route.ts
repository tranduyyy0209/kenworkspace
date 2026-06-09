import { NextResponse, type NextRequest } from "next/server";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { chromium } from "playwright-core";
import { TOTP, NobleCryptoPlugin, ScureBase32Plugin } from "otplib";
import { DOLPHIN_LOGIN_AFTER_PREPLY_URLS_MAX } from "@/lib/dolphin/constants";
import type { NotesMailProvider } from "@/lib/dolphin/types";
import { randInt, randomPauseMs } from "@/lib/dolphin/human-random";
import {
  isPreplyOnlineTutorCatalogUrl,
  isPreplyTutorPublicProfileUrl,
  warmPreplyTutorPublicProfilePage,
} from "@/lib/dolphin/preply-catalog-save-tutors";
import {
  isSmail1sReaderUrl,
  runSmail1sMailboxCheckInContext,
} from "@/lib/dolphin/smail1s-hotmail-reader";
import {
  resolveHumanTypingPace,
  typeEmailOrDisplayNameHuman,
  typeOtpHuman,
  typePasswordHuman,
  wiggleMouseHuman,
} from "@/lib/dolphin/playwright-human-typing";
import {
  approachClickLocator,
  dwellReadPage,
  hoverLocatorBrief,
} from "@/lib/dolphin/playwright-human-macro";
import {
  dolphinPushProfileToCloudAfterLoginEnabled,
  pushDolphinProfileDatadirToCloud,
  readDolphinProfileCloudSyncStatus,
} from "@/lib/dolphin/dolphin-cloud-sync";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import { fillPreplyCheckoutCard } from "@/lib/dolphin/preply-checkout-card";
import { bookPreplyTrialLesson } from "@/lib/dolphin/preply-book-trial";
import { bookPreplyTrialLessonFromCatalog } from "@/lib/dolphin/preply-book-trial-catalog";
import {
  authenticateDolphinLocalApi,
  materializeDolphinBrowserProfile,
  attachDolphinBrowserProfile,
} from "@/lib/dolphin/local-api-start-profile";
import {
  preplyLocaleFromReferralLink,
  validatePreplyReferralLink,
} from "@/lib/dolphin/parsers";
import {
  preplyHomepageUrlFromReferralLink,
  warmPreplyHomepageOnPage,
} from "@/lib/dolphin/preply-homepage-warm";
import { openPreplyRefAndWaitForCloudflare } from "@/lib/dolphin/preply-login-proxy-swap";
import {
  proxySettlePauseMs,
  sleepTrustMs,
  trustPhasePauseMs,
} from "@/lib/dolphin/preply-trust-pacing";
import { pickRandomPreplyFirstName } from "@/lib/dolphin/preply-random-first-names";
import { waitForCloudflareClear } from "@/lib/dolphin/preply-cloudflare-wait";
import {
  hasLeftPreplySignup,
  waitForPreplyRecaptchaManualSolve,
  waitForPreplySignupComplete,
} from "@/lib/dolphin/preply-recaptcha-wait";

/** Signup + proxy settle (2–4m) + homepage warm (30–90s) + mail/checkout. */
export const maxDuration = 600;
export const runtime = "nodejs";

const bodySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
  email: z.string().trim().min(1),
  password: z.string().min(1),
  /** Required for Gmail 2FA (TOTP secret). Optional/empty for Hotmail/Outlook. */
  totp: z.string().trim().optional().default(""),
  preplyRefLink: z.string().url().optional(),
  preplyDisplayName: z.string().trim().min(1).max(120).optional(),
  /** Post-signup: open catalog search tabs (price filter URL), navigate only. */
  afterPreplyUrls: z
    .array(z.string().url())
    .max(DOLPHIN_LOGIN_AFTER_PREPLY_URLS_MAX)
    .optional(),
  /** Post-signup: open campaign tutor public profile (navigate only, no heart). */
  preplyTutorPublicProfileUrl: z.string().url().optional(),
  mailProvider: z.enum(["gmail", "hotmail"]).optional().default("gmail"),
  /** Raw Notes line (OAuth: email|pass|refresh_token|client_id) for smail1s.com. */
  mailReaderLine: z.string().trim().min(1).optional(),
  knownWsEndpoint: z.string().min(1).optional(),
  /** Preply checkout URL — if provided, fill card and uncheck save-card. */
  checkoutUrl: z.string().url().optional(),
  /** Card number for Skyflow checkout form. */
  cardNumber: z.string().trim().optional(),
  /** Card expiry MM/YY. */
  cardExpiryDate: z.string().trim().optional(),
  /** Card CVV/CVC. */
  cardCvv: z.string().trim().optional(),
  /** If true, auto-book trial lesson on the tutor profile before checkout. */
  bookTrialLesson: z.boolean().optional().default(false),
  /** If true, after paying first trial, book a second trial from the catalog (price_lowest). */
  bookSecondTrialFromCatalog: z.boolean().optional().default(false),
  /** Profile just created with a new proxy — wait before first Preply navigation. */
  freshProfile: z.boolean().optional().default(false),
});

type LoginResponse =
  | {
      ok: true;
      profileId: string;
      email: string;
      wsEndpoint: string;
      reusedRunningProfile?: boolean;
      recoveredZombieProfile?: boolean;
      /** From Dolphin Cloud API — null if token missing or fetch failed. */
      cloudSyncDisabled?: boolean | null;
      cloudSyncWarning?: string;
      profileStoppedForCloudPush?: boolean;
      cloudPushError?: string;
    }
  | { ok: false; profileId: string; reason: string };

async function humanPause(
  page: import("playwright-core").Page,
  minMs: number,
  maxMs: number,
) {
  await page.waitForTimeout(randomPauseMs(minMs, maxMs));
}

function withRandomCatalogPage(
  url: string,
  opts?: { maxPage?: number },
): string {
  const maxPage = Math.max(1, Math.min(25, opts?.maxPage ?? 5));
  const page = randomInt(1, maxPage + 1); // 1..maxPage
  try {
    const u = new URL(url);
    u.searchParams.set("page", String(page));
    u.hash = "";
    return u.toString();
  } catch {
    // Best-effort: append/replace `page` in string.
    const cleaned = url.replace(/([?&])page=\d+/i, "$1page=" + page);
    if (cleaned !== url) return cleaned;
    return url.includes("?") ? `${url}&page=${page}` : `${url}?page=${page}`;
  }
}

function normalizeSecondTrialCatalogUrl(url: string): string {
  // Vietnamese has fewer tutors; use English catalog as fallback.
  try {
    const u = new URL(url);
    u.pathname = u.pathname.replace(
      /\/online\/vietnamese-tutors\/?$/i,
      "/online/english-tutors",
    );
    return u.toString();
  } catch {
    return url.replace(/\/online\/vietnamese-tutors\b/i, "/online/english-tutors");
  }
}

function resolvePreplyStudentDisplayName(
  explicit: string | undefined,
  _email: string,
): string {
  const t = explicit?.trim();
  if (t && t.length > 0) return t;
  return pickRandomPreplyFirstName();
}

const GOOGLE_AUTHENTICATOR_2FA_OPTION =
  /get a verification code from the google authenticator app/i;
const GOOGLE_AUTHENTICATOR_2FA_LOOSE = /google authenticator/i;

async function isGoogle2faMethodSelectionScreen(
  page: import("playwright-core").Page,
): Promise<boolean> {
  if (/challenge\/selection/i.test(page.url())) return true;
  const heading = page.getByText(/choose how you want to sign in/i).first();
  if (await heading.isVisible({ timeout: 800 }).catch(() => false)) return true;
  const authRow = page
    .locator('[role="link"], [role="button"], [role="listitem"], li')
    .filter({ hasText: GOOGLE_AUTHENTICATOR_2FA_LOOSE })
    .first();
  return authRow.isVisible({ timeout: 800 }).catch(() => false);
}

function isGoogleTotpEntryScreen(page: import("playwright-core").Page): boolean {
  if (/challenge\/(totp|otp)/i.test(page.url())) return true;
  return false;
}

async function isGoogleTotpInputVisible(
  page: import("playwright-core").Page,
): Promise<boolean> {
  if (isGoogleTotpEntryScreen(page)) return true;
  if (await page.getByLabel(/enter code/i).isVisible().catch(() => false)) {
    return true;
  }
  return page
    .locator('input[name="totpPin"], input[autocomplete="one-time-code"]')
    .first()
    .isVisible()
    .catch(() => false);
}

/** Google sometimes shows a method picker after password instead of the TOTP field. */
async function chooseGoogleAuthenticatorOn2faSelection(
  page: import("playwright-core").Page,
  log: (...args: unknown[]) => void,
): Promise<boolean> {
  const authText = page.getByText(GOOGLE_AUTHENTICATOR_2FA_OPTION).first();
  const candidates: import("playwright-core").Locator[] = [
    page.getByRole("link", { name: GOOGLE_AUTHENTICATOR_2FA_OPTION }).first(),
    page.getByRole("button", { name: GOOGLE_AUTHENTICATOR_2FA_OPTION }).first(),
    page
      .locator('[role="link"]')
      .filter({ hasText: GOOGLE_AUTHENTICATOR_2FA_LOOSE })
      .first(),
    page
      .locator('[role="listitem"], li, div[role="button"]')
      .filter({ hasText: GOOGLE_AUTHENTICATOR_2FA_LOOSE })
      .first(),
    page.locator('[data-challengeid="6"]').first(),
    page.locator('[data-challengetype="6"]').first(),
    page.locator('[data-challengetype="13"]').first(),
    page
      .locator("[data-challengeid], [data-challengetype]")
      .filter({ hasText: GOOGLE_AUTHENTICATOR_2FA_LOOSE })
      .first(),
    authText
      .locator(
        "xpath=ancestor::*[@role='link' or @role='button' or @data-challengeid][1]",
      )
      .first(),
    authText,
  ];

  for (const loc of candidates) {
    if (!(await loc.isVisible({ timeout: 2_500 }).catch(() => false))) continue;
    log("2FA: clicking Google Authenticator option on selection screen");
    try {
      await loc.scrollIntoViewIfNeeded().catch(() => {});
      await humanPause(page, 200, 600);
      try {
        await approachClickLocator(page, loc, { timeout: 14_000 });
      } catch {
        await loc.click({ timeout: 10_000, force: true }).catch(() => {});
      }
      await humanPause(page, 500, 1_400);
      if (
        (await isGoogleTotpInputVisible(page)) ||
        /challenge\/(totp|otp)/i.test(page.url())
      ) {
        return true;
      }
      await page
        .waitForURL(/challenge\/(totp|otp)/i, {
          timeout: 12_000,
          waitUntil: "domcontentloaded",
        })
        .catch(() => {});
      if (await isGoogleTotpInputVisible(page)) return true;
    } catch (err) {
      log("2FA: authenticator option click failed, trying next selector", err);
    }
  }
  return false;
}

/** Wait for TOTP screen; on method picker, click Google Authenticator until code field appears. */
async function ensureGoogleAuthenticatorTotpScreen(
  page: import("playwright-core").Page,
  log: (...args: unknown[]) => void,
  typingFast: boolean,
): Promise<void> {
  const deadline = Date.now() + (typingFast ? 50_000 : 80_000);
  let selectionClicks = 0;

  while (Date.now() < deadline) {
    if (await isGoogleTotpInputVisible(page)) {
      log("2FA: TOTP entry ready", page.url());
      return;
    }

    if (
      /challenge\/selection/i.test(page.url()) ||
      (await isGoogle2faMethodSelectionScreen(page))
    ) {
      selectionClicks += 1;
      log("2FA: method picker visible (attempt", selectionClicks, ")");
      const picked = await chooseGoogleAuthenticatorOn2faSelection(page, log);
      if (!picked && selectionClicks >= 4) {
        throw new Error(
          'Google 2-Step Verification: could not open "Get a verification code from the Google Authenticator app". Click that row manually in Dolphin, then rerun.',
        );
      }
      await humanPause(page, typingFast ? 500 : 900, typingFast ? 1_200 : 2_000);
      continue;
    }

    await page.waitForTimeout(typingFast ? 450 : 750);
  }

  throw new Error(
    "Timed out waiting for Google Authenticator code entry after password.",
  );
}

async function waitForPostPassword2faStep(
  page: import("playwright-core").Page,
  typingFast: boolean,
): Promise<"selection" | "totp" | "unknown"> {
  const timeout = typingFast ? 22_000 : 32_000;
  const totpUrlRegex = /challenge\/(totp|otp)/i;
  const enterCodeLabel = page.getByLabel(/enter code/i);

  const kind = await Promise.race([
    page
      .waitForURL(/challenge\/selection/i, {
        timeout,
        waitUntil: "domcontentloaded",
      })
      .then(() => "selection" as const)
      .catch(() => null),
    page
      .waitForURL(totpUrlRegex, {
        timeout,
        waitUntil: "domcontentloaded",
      })
      .then(() => "totp" as const)
      .catch(() => null),
    enterCodeLabel
      .waitFor({ state: "visible", timeout })
      .then(() => "totp" as const)
      .catch(() => null),
    page
      .getByText(/choose how you want to sign in/i)
      .first()
      .waitFor({ state: "visible", timeout })
      .then(() => "selection" as const)
      .catch(() => null),
  ]);

  if (kind) return kind;
  if (await isGoogle2faMethodSelectionScreen(page)) return "selection";
  if (totpUrlRegex.test(page.url())) return "totp";
  if (await enterCodeLabel.isVisible().catch(() => false)) return "totp";
  return "unknown";
}

async function dismissPreplyCookieBanner(
  page: import("playwright-core").Page,
): Promise<void> {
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
    page
      .locator('button[aria-label="Close"], button[aria-label="close"]')
      .first()
      .click({ timeout: 2_000 })
      .catch(() => {}),
    page.waitForTimeout(randomPauseMs(1_400, 3_400)),
  ]).catch(() => {});
}

async function preplyStudentEmailSignup(
  page: import("playwright-core").Page,
  opts: {
    refLink: string;
    displayName: string;
    email: string;
    password: string;
    /** Ref already loaded and Cloudflare cleared (e.g. after proxy swap). */
    skipRefOpenAndCloudflare?: boolean;
  },
  log: (...args: unknown[]) => void,
): Promise<void> {
  const locale = preplyLocaleFromReferralLink(opts.refLink);
  const signupFallbackUrl = `https://preply.com/${locale}/signup`;
  const typingFast = resolveHumanTypingPace() === "fast";

  if (!opts.skipRefOpenAndCloudflare) {
    const cleared = await openPreplyRefAndWaitForCloudflare(
      page,
      opts.refLink,
      log,
    );
    if (!cleared) {
      await waitForCloudflareClear(page, log);
    }
  }

  if (!typingFast && Math.random() < 0.62) {
    await dwellReadPage(page).catch(() => {});
  }

  // No warm-up scrolling: keep flow deterministic.

  let landedUrl = page.url();
  if (/\/restricted-user\b/i.test(landedUrl)) {
    throw new Error(
      `Preply blocked this profile/account (restricted-user). Manual verification required. URL: ${landedUrl}`,
    );
  }

  await dismissPreplyCookieBanner(page);

  // 1) Header "Log in" → login page (same path a human uses before student signup).
  if (!/\/login/i.test(page.url())) {
    if (Math.random() < 0.48) {
      await dwellReadPage(page).catch(() => {});
    }
    await humanPause(page, 500, 1400);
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
      log(
        "Preply email signup: Log in control not clicked (trying direct signup URL)",
      );
      await page.goto(signupFallbackUrl, { waitUntil: "domcontentloaded" });
      await humanPause(page, 700, 1800);
      await dismissPreplyCookieBanner(page);
    } else {
      await page
        .waitForURL(/\/login/i, {
          timeout: 15_000,
          waitUntil: "domcontentloaded",
        })
        .catch(() => {});
    }
  }

  landedUrl = page.url();
  if (/\/restricted-user\b/i.test(landedUrl)) {
    throw new Error(
      `Preply blocked this profile/account (restricted-user). Manual verification required. URL: ${landedUrl}`,
    );
  }

  await dismissPreplyCookieBanner(page);
  await humanPause(page, 550, 1700);

  // 2) "Sign up as a student" from the login funnel.
  const studentLink = page
    .getByRole("link", {
      name: /sign up as a student/i,
    })
    .first();
  const studentBtn = page
    .getByRole("button", {
      name: /sign up as a student/i,
    })
    .first();

  let openedSignup = false;
  if (
    await studentLink
      .isVisible({ timeout: randInt(4_200, 8_200) })
      .catch(() => false)
  ) {
    const decoyTutor = page.getByRole("link", { name: /tutor/i }).first();
    if (await decoyTutor.isVisible({ timeout: 1_200 }).catch(() => false)) {
      await hoverLocatorBrief(page, decoyTutor, { timeout: 4_000 }).catch(
        () => {},
      );
    }
    await approachClickLocator(page, studentLink, {
      timeout: 10_000,
    }).catch(() => {});
    openedSignup = true;
  } else if (
    await studentBtn
      .isVisible({ timeout: randInt(1_400, 3_200) })
      .catch(() => false)
  ) {
    await approachClickLocator(page, studentBtn, {
      timeout: 10_000,
    }).catch(() => {});
    openedSignup = true;
  }

  if (openedSignup) {
    await humanPause(page, 700, 2000);
  }

  const nameInput = page.getByPlaceholder(/your name/i).first();
  let formReady = await nameInput
    .isVisible({ timeout: 6_000 })
    .catch(() => false);

  if (!formReady) {
    log(
      "Preply email signup: student link missed or form not visible; opening",
      signupFallbackUrl,
    );
    await page.goto(signupFallbackUrl, { waitUntil: "domcontentloaded" });
    await humanPause(page, 900, 2200);
    landedUrl = page.url();
    if (/\/restricted-user\b/i.test(landedUrl)) {
      throw new Error(
        `Preply blocked this profile/account (restricted-user). Manual verification required. URL: ${landedUrl}`,
      );
    }
    await dismissPreplyCookieBanner(page);
    formReady = await nameInput
      .isVisible({ timeout: 15_000 })
      .catch(() => false);
    if (!formReady) {
      throw new Error(
        `Preply student signup form not found after ref → Log in → Sign up flow and fallback URL. Last URL: ${page.url()}`,
      );
    }
  }

  const emailInput = page.getByPlaceholder(/your email/i).first();
  const passwordInput = page.getByPlaceholder(/your password/i).first();

  if (Math.random() < 0.68) {
    await wiggleMouseHuman(page).catch(() => {});
  }
  await humanPause(page, 520, 1_400);
  await typeEmailOrDisplayNameHuman(nameInput, opts.displayName, page);

  await humanPause(page, 480, 1_200);
  if (Math.random() < 0.42) {
    await wiggleMouseHuman(page).catch(() => {});
  }
  await typeEmailOrDisplayNameHuman(emailInput, opts.email, page);

  await humanPause(page, 520, 1_400);
  await typePasswordHuman(passwordInput, opts.password, page);

  await humanPause(page, 700, 2_000);

  await waitForPreplyRecaptchaManualSolve(page, log);

  if (!(await hasLeftPreplySignup(page))) {
    const signupBtn = page.getByRole("button", { name: /^sign up$/i }).first();
    await approachClickLocator(page, signupBtn, { timeout: 12_000 }).catch(
      async () => {
        await approachClickLocator(
          page,
          page.getByRole("button", { name: /sign up/i }).first(),
          { timeout: 12_000 },
        );
      },
    );
    await humanPause(page, 1_900, 4_200);
  } else {
    log(
      "Preply email signup: skipping Sign up click (already submitted manually)",
    );
  }

  await waitForPreplySignupComplete(page, log, { timeoutMs: 120_000 });

  const afterUrl = page.url();
  if (/\/restricted-user\b/i.test(afterUrl)) {
    throw new Error(
      `Preply blocked this profile/account (restricted-user). Manual verification required. URL: ${afterUrl}`,
    );
  }

  const verifyHint = page.getByText(
    /verify your email|check your email|confirm your email|we sent (you )?an email|open the link we sent/i,
  );

  await humanPause(page, 600, 1400);

  const finalUrl = page.url();
  if (/\/restricted-user\b/i.test(finalUrl)) {
    throw new Error(
      `Preply blocked this profile/account (restricted-user). Manual verification required. URL: ${finalUrl}`,
    );
  }

  const verifyVisible = await verifyHint
    .first()
    .isVisible()
    .catch(() => false);
  const leftSignup = !/\/signup\b/i.test(finalUrl);

  if (verifyVisible || leftSignup) {
    log(
      "Preply email signup: finished (verification prompt or left signup page)",
      finalUrl,
    );
    return;
  }

  const errBanner = page.locator(
    "text=/invalid|already (registered|exists)|incorrect|try again|something went wrong/i",
  );
  if (
    await errBanner
      .first()
      .isVisible()
      .catch(() => false)
  ) {
    const snippet = await errBanner
      .first()
      .textContent()
      .catch(() => "");
    throw new Error(
      `Preply signup may have failed on-page${snippet ? `: ${snippet.slice(0, 200)}` : ""}. URL: ${finalUrl}`,
    );
  }

  log("Preply email signup: completed without clear success marker", finalUrl);
}

/** Gmail + 2FA only — used after Preply phase (confirm-mail session in profile). */
async function loginGoogleInPage(
  page: import("playwright-core").Page,
  creds: { email: string; password: string; totp: string },
  log: (...args: unknown[]) => void,
  typingFast: boolean,
): Promise<void> {
  await page.goto("https://accounts.google.com/signin", {
    waitUntil: "domcontentloaded",
  });
  await humanPause(page, typingFast ? 200 : 400, typingFast ? 900 : 1_600);
  if (!typingFast && Math.random() < 0.62) {
    await wiggleMouseHuman(page).catch(() => {});
  }
  if (!typingFast && Math.random() < 0.55) {
    await dwellReadPage(page).catch(() => {});
  }

  log("At URL", page.url());
  const emailField = page.locator('input[type="email"]').first();
  await emailField.waitFor({ state: "visible", timeout: 30_000 });
  await humanPause(page, typingFast ? 350 : 900, typingFast ? 1_100 : 2_400);
  if (!typingFast && Math.random() < 0.72) {
    await hoverLocatorBrief(page, emailField).catch(() => {});
    await humanPause(page, 280, 1_100);
  }
  await typeEmailOrDisplayNameHuman(emailField, creds.email, page);
  await humanPause(page, typingFast ? 280 : 720, typingFast ? 900 : 2_200);
  await approachClickLocator(page, page.locator("#identifierNext"), {
    timeout: 15_000,
  });

  // Google renders hidden password inputs (e.g. name="hiddenPassword").
  // Use the canonical visible password field (name="Passwd") first, then fall back.
  const passwordSelectorCandidates = [
    'input[name="Passwd"]',
    'input[type="password"]:not([aria-hidden="true"]):not([tabindex="-1"])',
  ];
  let passwordLocator = page.locator(passwordSelectorCandidates[0]);
  try {
    await passwordLocator.waitFor({ state: "visible", timeout: 30_000 });
  } catch {
    // Might be on an account challenge / recaptcha page.
    const url = page.url();
    log("Password input not visible; URL", url);
    if (/challenge\/recaptcha|challenge\/.+recaptcha/i.test(url)) {
      throw new Error(
        "Google blocked automation with reCAPTCHA (Verify it's you). Open the profile and complete the login manually once, then rerun without auto-login.",
      );
    }
    const verifyHeading = page.locator("text=/Verify it\\s*\\x27?s you/i");
    if ((await verifyHeading.count().catch(() => 0)) > 0) {
      throw new Error(
        "Google requires 'Verify it’s you'. Automation cannot proceed; complete the verification manually inside the Dolphin profile.",
      );
    }
    // Fallback selector for variants
    passwordLocator = page.locator(passwordSelectorCandidates[1]);
    await passwordLocator.waitFor({ state: "visible", timeout: 15_000 });
  }

  if (Math.random() < 0.58) {
    await wiggleMouseHuman(page).catch(() => {});
  }
  await humanPause(page, typingFast ? 300 : 520, typingFast ? 1_000 : 1_850);
  if (!typingFast && Math.random() < 0.68) {
    await hoverLocatorBrief(page, passwordLocator).catch(() => {});
    await humanPause(page, 320, 1_280);
  }
  await typePasswordHuman(passwordLocator, creds.password, page);
  await humanPause(page, typingFast ? 320 : 880, typingFast ? 1_100 : 2_350);
  await approachClickLocator(page, page.locator("#passwordNext"), {
    timeout: 15_000,
  });

  await waitForPostPassword2faStep(page, typingFast).catch(() => {});
  log("2FA: post-password URL", page.url());
  await ensureGoogleAuthenticatorTotpScreen(page, log, typingFast);

  const cleanSecret = creds.totp.replace(/\s+/g, "").toUpperCase();
  if (!cleanSecret) {
    throw new Error(
      "Gmail 2FA requires a TOTP secret in Notes. Use email|password|totp_secret or email|password|recovery|totp_secret (spaces in the secret are OK).",
    );
  }
  const totpSelectors = [
    // Common Google TOTP field
    'input[name="totpPin"]',
    // Some variants use Passcode / code
    'input[name="code"]',
    // Numeric / OTP inputs
    'input[autocomplete="one-time-code"]',
    'input[type="tel"]',
    'input[inputmode="numeric"]',
    // "Enter code" prompt variants
    'input[aria-label*="enter code" i]',
    'input[aria-label*="code" i]',
    'input[aria-label*="verification" i]',
  ].join(", ");

  // ---- 2FA (TOTP) handler: fully logged, no infinite waits ----
  const enterCodeLabel = page.getByLabel(/enter code/i);
  log("2FA: post-ensure URL", page.url());

  if (!(await isGoogleTotpInputVisible(page))) {
    log("2FA: TOTP field not visible — retrying Authenticator pick");
    await ensureGoogleAuthenticatorTotpScreen(page, log, typingFast);
  }
  if (!(await isGoogleTotpInputVisible(page))) {
    throw new Error(
      "Google 2-Step Verification: code field not found after choosing Authenticator.",
    );
  }

  {
    try {
      log("2FA: generating TOTP", { secretLength: cleanSecret.length });
      const totp = new TOTP({
        crypto: new NobleCryptoPlugin(),
        base32: new ScureBase32Plugin(),
      });
      const code = await totp.generate({ secret: cleanSecret });
      log("2FA: generated code", code);

      // Best-effort: tick "Don't ask again on this device" to reduce future prompts.
      // (This is a page element, unlike the browser's "Save password" bubble.)
      try {
        const dontAskAgain = page.getByLabel(/don'?t ask again/i);
        if (await dontAskAgain.isVisible().catch(() => false)) {
          log('2FA: checking "Don\'t ask again on this device"');
          await dontAskAgain.check({ timeout: 3_000 }).catch(() => {});
        }
      } catch (err) {
        log("2FA: could not toggle don't-ask-again checkbox", err);
      }

      // Prefer the explicit "Enter code" label when available (most reliable).
      log("2FA: looking for input primary: getByLabel(/enter code/i)");
      let codeField = enterCodeLabel;
      const primaryVisible = await codeField.isVisible().catch(() => false);
      log("2FA: primary visible?", primaryVisible);

      if (!primaryVisible) {
        log("2FA: trying fallback totpSelectors", totpSelectors);
        codeField = page
          .locator(totpSelectors)
          .filter({
            hasNot: page.locator('[aria-hidden="true"], [tabindex="-1"]'),
          })
          .first();
        await codeField.waitFor({ state: "visible", timeout: 10_000 });
        log("2FA: fallback input visible");
      } else {
        await codeField.waitFor({ state: "visible", timeout: 10_000 });
      }

      log("2FA: typing code");
      if (Math.random() < 0.55) {
        await hoverLocatorBrief(page, codeField).catch(() => {});
        await humanPause(page, 240, 980);
      }
      await typeOtpHuman(codeField, code, page);
      await humanPause(page, 420, 1_400);

      const typed = await codeField
        .inputValue({ timeout: 5_000 })
        .catch(() => "");
      log("2FA: inputValue after type", typed);
      if (!typed || typed.replace(/\s+/g, "") !== code) {
        throw new Error(
          `2FA: code not present in visible input after type (typed="${typed}", expected="${code}")`,
        );
      }

      log("2FA: submitting via Enter");
      await codeField.press("Enter", { timeout: 3_000 }).catch(() => {});

      const notOnTotpChallenge = (u: URL) =>
        !/\/challenge\/(totp|otp)/i.test(u.href);

      try {
        await page.waitForURL(notOnTotpChallenge, {
          timeout: 20_000,
          waitUntil: "domcontentloaded",
        });
        log("2FA: navigated away from TOTP after Enter");
      } catch {
        log(
          "2FA: still on TOTP after Enter, dismissing overlays + trying Next click",
        );
        await page.keyboard.press("Escape").catch(() => {});
        await page.waitForTimeout(randomPauseMs(120, 620));
        await page.keyboard.press("Escape").catch(() => {});

        const nextButton = page
          .getByRole("button", { name: /next|verify/i })
          .first();
        const totpNext = page.locator("#totpNext");

        const btn = (await totpNext.isVisible().catch(() => false))
          ? totpNext
          : nextButton;

        await page
          .waitForFunction(
            (el) => !!el && !(el instanceof HTMLButtonElement && el.disabled),
            await btn.elementHandle(),
            { timeout: 8_000 },
          )
          .catch(() => {});

        try {
          await approachClickLocator(page, btn, { timeout: 8_000 });
        } catch {
          log("2FA: normal click blocked (overlay?), force-click Next");
          await btn.click({ force: true, timeout: 5_000 }).catch(() => {});
        }

        await page
          .waitForURL(notOnTotpChallenge, {
            timeout: 18_000,
            waitUntil: "domcontentloaded",
          })
          .catch(() => {});
      }

      const urlAfterTotp = page.url();
      if (/\/challenge\/(totp|otp)/i.test(urlAfterTotp)) {
        throw new Error(
          "Still on Google 2-Step Verification after submitting the code (Try Escape manually, dismiss any banner, or finish TOTP in the profile once).",
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const stack = err instanceof Error ? err.stack : undefined;
      log("2FA handler error:", msg);
      if (stack) log(stack);
      throw err instanceof Error ? err : new Error(msg);
    }
  }

  // Some accounts land on recovery options after successful 2FA.
  // We don't want to block on these pages — go straight to Gmail.
  const postAuthUrl = page.url();
  if (/gds\.google\.com\/web\/recoveryoptions/i.test(postAuthUrl)) {
    log("Detected recovery options page; attempting to skip");
    await Promise.race([
      page
        .getByRole("button", { name: /skip|not now|cancel/i })
        .first()
        .click({ timeout: 3_000 }),
      page
        .getByRole("link", { name: /skip|not now|cancel/i })
        .first()
        .click({ timeout: 3_000 }),
    ]).catch(() => {});
  }

  // Navigate to Gmail to confirm session is actually persisted in the profile.
  // (This avoids falsely treating "recovery options" or other post-auth pages as success.)
  log("Confirming Google session");
  await page.goto(
    typingFast ? "https://myaccount.google.com/" : "https://mail.google.com/",
    { waitUntil: "domcontentloaded" },
  );
  if (!typingFast && Math.random() < 0.52) {
    await dwellReadPage(page).catch(() => {});
  }

  // After password / 2FA, Google may:
  // - navigate to Gmail/Account (success)
  // - stay on the same page showing "Wrong code"
  // - present another challenge
  const successUrl = (url: URL) =>
    url.host.endsWith("google.com") &&
    (url.host.startsWith("myaccount") ||
      url.host.startsWith("mail") ||
      url.pathname.startsWith("/u/") ||
      /workspace|drive|calendar/.test(url.host));

  const wrongCode = page.locator(
    "text=/Wrong code|Try again|Invalid code|Couldn\\x27?t sign you in/i",
  );

  try {
    log("Waiting for success URL or wrong-code message...", page.url());
    await Promise.race([
      page.waitForURL((u) => successUrl(u), {
        timeout: typingFast ? 35_000 : 60_000,
        waitUntil: "domcontentloaded",
      }),
      wrongCode.waitFor({ state: "visible", timeout: 20_000 }).then(() => {
        throw new Error("Google rejected the 2-Step Verification code.");
      }),
    ]);
  } catch (err) {
    const url = page.url();
    log("Post-login wait failed; URL", url);
    if (/challenge\/recaptcha|challenge\/.+recaptcha/i.test(url)) {
      throw new Error(
        "Google blocked automation with reCAPTCHA (Verify it's you). Complete the challenge manually once inside the Dolphin profile, then rerun.",
      );
    }
    if (/challenge\/totp/i.test(url)) {
      throw new Error(
        "Still on Google 2-Step Verification page after submitting the code. This usually means the code input/submit didn't register (UI variant). Try again, or complete this step manually once inside the profile (check 'Don't ask again on this device').",
      );
    }
    const verifyHeading = page.locator("text=/Verify it\\s*\\x27?s you/i");
    if ((await verifyHeading.count().catch(() => 0)) > 0) {
      throw new Error(
        "Google requires 'Verify it’s you'. Complete the verification manually inside the Dolphin profile, then rerun.",
      );
    }
    if (err instanceof Error) {
      throw new Error(`${err.message} Current URL: ${url}`);
    }
    throw new Error(`Login did not complete. Current URL: ${url}`);
  }
}

type PlaywrightPage = import("playwright-core").Page;
type PlaywrightContext = import("playwright-core").BrowserContext;

/** Preply-only URLs — smail1s.com is never opened in this shared tab (see Phase 2). */
function preplyOnlyAfterSignupUrls(urls: string[]): string[] {
  return urls
    .map((u) => u.trim())
    .filter((u) => u.length > 0 && !isSmail1sReaderUrl(u));
}

function findOpenPreplyPage(context: PlaywrightContext): PlaywrightPage | null {
  for (const page of context.pages()) {
    if (page.isClosed()) continue;
    if (/preply\.com/i.test(page.url())) return page;
  }
  return null;
}

/** Prefer an existing Preply tab — only open a new one when none is available. */
async function reuseOrOpenPreplyPage(
  context: PlaywrightContext,
  preferred?: PlaywrightPage | null,
): Promise<PlaywrightPage> {
  if (preferred && !preferred.isClosed()) return preferred;
  const existing = findOpenPreplyPage(context);
  if (existing) return existing;
  return context.newPage();
}

async function navigatePreplyPostSignupUrls(
  context: PlaywrightContext,
  urls: string[],
  log: (...args: unknown[]) => void,
  opts?: {
    keepTabOpen?: boolean;
    existingPage?: PlaywrightPage | null;
  },
): Promise<PlaywrightPage | null> {
  const preplyUrls = preplyOnlyAfterSignupUrls(urls);
  if (preplyUrls.length === 0) return opts?.existingPage ?? null;

  const reusedExisting =
    opts?.existingPage && !opts.existingPage.isClosed()
      ? opts.existingPage
      : findOpenPreplyPage(context);
  const tab = reusedExisting ?? (await context.newPage());
  const openedNewTab = !reusedExisting;

  log(
    `Preply post-signup: navigating ${preplyUrls.length} url(s) in ${openedNewTab ? "new" : "existing"} tab`,
    preplyUrls,
  );

  try {
    for (const url of preplyUrls) {
      try {
        const isCatalog = isPreplyOnlineTutorCatalogUrl(url);
        tab.setDefaultTimeout(isCatalog ? 60_000 : 30_000);
        log("Preply post-signup navigate", url);
        await tab.goto(url, {
          waitUntil: "domcontentloaded",
          timeout: isCatalog ? 45_000 : 22_000,
        });
      } catch (err) {
        log(
          "Preply post-signup navigate error (non-fatal)",
          url,
          err instanceof Error ? err.message : err,
        );
      }
    }
  } finally {
    if (opts?.keepTabOpen) {
      log("Preply post-signup: tab left open");
    } else if (openedNewTab) {
      await tab.close().catch(() => {});
    }
  }
  return tab;
}

function resolveAfterPreplyUrls(
  _mailProvider: NotesMailProvider,
  afterPreplyUrls: string[],
): string[] {
  return afterPreplyUrls
    .map((u) => u.trim())
    .filter((u) => u.length > 0 && !isSmail1sReaderUrl(u))
    .slice(0, DOLPHIN_LOGIN_AFTER_PREPLY_URLS_MAX);
}

/**
 * Phase 1: Preply — ref/signup, then catalog (price filter) + tutor profile tabs.
 * Phase 2: Gmail login, or Hotmail/Outlook reader tab (smail1s.com) only.
 */
async function runProfileMailOnboarding(
  wsEndpoint: string,
  creds: { email: string; password: string; totp: string },
  opts: {
    profileId: string;
    mailProvider: NotesMailProvider;
    preplyRefLink?: string;
    preplyDisplayName?: string;
    afterPreplyUrls?: string[];
    preplyTutorPublicProfileUrl?: string;
    mailReaderLine?: string;
    checkoutUrl?: string;
    cardNumber?: string;
    cardExpiryDate?: string;
    cardCvv?: string;
    /** If true, book trial lesson on the tutor profile page then fill card on checkout. */
    bookTrialLesson?: boolean;
    /** If true, after paying first trial, book a second trial from the catalog (price_lowest). */
    bookSecondTrialFromCatalog?: boolean;
    /** Just created with new proxy — longer settle pause before Preply. */
    freshProfile?: boolean;
  },
): Promise<void> {
  const log = (...args: unknown[]) => console.log("[login]", ...args);
  const preplyRefLink = opts.preplyRefLink?.trim();
  if (preplyRefLink) {
    const refUrl = new URL(preplyRefLink);
    const refErr = validatePreplyReferralLink(refUrl);
    if (refErr) {
      throw new Error(refErr);
    }
  }
  const afterPreplyUrls = resolveAfterPreplyUrls(
    opts.mailProvider,
    (opts.afterPreplyUrls ?? []).filter(
      (u) => typeof u === "string" && u.trim().length > 0,
    ),
  );

  const browser = await chromium.connectOverCDP(wsEndpoint);
  try {
    const context = browser.contexts()[0] ?? (await browser.newContext());
    const typingFast = resolveHumanTypingPace() === "fast";
    let primaryPreplyTab: PlaywrightPage | null = null;

    log("Profile onboarding start", {
      profileId: opts.profileId,
      mailProvider: opts.mailProvider,
      hasPreplyRef: Boolean(preplyRefLink),
      afterPreplyTabCount: afterPreplyUrls.length,
      hasTutorPublicUrl: Boolean(opts.preplyTutorPublicProfileUrl?.trim()),
      freshProfile: Boolean(opts.freshProfile),
      typingPace: resolveHumanTypingPace(),
    });

    if (opts.freshProfile) {
      const settleMs = proxySettlePauseMs();
      log(
        "Phase 0 — proxy settle (new profile)",
        `${Math.round(settleMs / 1000)}s`,
      );
      await sleepTrustMs(settleMs);
    } else if (preplyRefLink) {
      const pauseMs = trustPhasePauseMs();
      log("Phase 0 — trust pause", `${Math.round(pauseMs / 1000)}s`);
      await sleepTrustMs(pauseMs);
    }

    if (preplyRefLink) {
      const studentDisplayName = resolvePreplyStudentDisplayName(
        opts.preplyDisplayName,
        creds.email,
      );
      log("Phase 1 — Preply: display name", studentDisplayName);

      const preplyTab =
        context.pages().find((p) => !p.isClosed()) ??
        (await context.newPage());
      preplyTab.setDefaultTimeout(60_000);

      const homeUrl = preplyHomepageUrlFromReferralLink(preplyRefLink);
      await warmPreplyHomepageOnPage(preplyTab, {
        homepageUrl: homeUrl,
        log,
      });
      await sleepTrustMs(trustPhasePauseMs());

      log("Phase 1 — Preply: opening referral ref link", preplyRefLink);

      const cfCleared = await openPreplyRefAndWaitForCloudflare(
        preplyTab,
        preplyRefLink,
        log,
      );
      if (!cfCleared) {
        await waitForCloudflareClear(preplyTab, log);
      }

      await preplyStudentEmailSignup(
        preplyTab,
        {
          refLink: preplyRefLink,
          displayName: studentDisplayName,
          email: creds.email,
          password: creds.password,
          skipRefOpenAndCloudflare: true,
        },
        log,
      );

      const tutorPublic = opts.preplyTutorPublicProfileUrl?.trim();
      if (tutorPublic && isPreplyTutorPublicProfileUrl(tutorPublic)) {
        log(
          "Phase 1 — Student: tutor public profile warmup (same tab, no heart)",
          tutorPublic,
        );
        const navOk = await preplyTab
          .goto(tutorPublic, {
            waitUntil: "domcontentloaded",
            timeout: 30_000,
          })
          .then(() => true)
          .catch((err) => {
            log(
              "Preply tutor public profile navigate error (non-fatal)",
              err instanceof Error ? err.message : err,
            );
            return false;
          });
        if (navOk) {
          await warmPreplyTutorPublicProfilePage(preplyTab, log).catch((err) => {
            log(
              "Preply tutor public profile warmup failed (non-fatal)",
              err instanceof Error ? err.message : err,
            );
          });
        }
      }
      primaryPreplyTab = preplyTab;

      await sleepTrustMs(trustPhasePauseMs());
      if (afterPreplyUrls.length > 0) {
        await navigatePreplyPostSignupUrls(context, afterPreplyUrls, log, {
          keepTabOpen: opts.mailProvider === "gmail",
          existingPage: preplyTab,
        });
      }
      log("Phase 1 — Preply: done");
    } else if (afterPreplyUrls.length > 0) {
      primaryPreplyTab = await navigatePreplyPostSignupUrls(
        context,
        afterPreplyUrls,
        log,
        { keepTabOpen: opts.mailProvider === "gmail" },
      );
    }

    await sleepTrustMs(trustPhasePauseMs());

    const hasCard =
      Boolean(opts.cardNumber?.trim()) &&
      Boolean(opts.cardExpiryDate?.trim()) &&
      Boolean(opts.cardCvv?.trim());
    const continueAfterGmailFailure =
      hasCard && Boolean(opts.bookTrialLesson || opts.checkoutUrl?.trim());

    if (opts.mailProvider === "hotmail") {
      const readerLine = opts.mailReaderLine?.trim();
      if (readerLine) {
        log("Phase 2 — Hotmail/Outlook: smail1s (dedicated tab, stays open)");
        await runSmail1sMailboxCheckInContext(context, readerLine, log).catch(
          (err) => {
            log(
              "Hotmail reader error (non-fatal)",
              err instanceof Error ? err.message : err,
            );
          },
        );
      } else {
        log("Phase 2 — Hotmail/Outlook: skipped (no mailReaderLine)");
      }
    } else {
      log("Phase 2 — Gmail: new tab (login for confirm-mail session in profile)");
      const gmailTab = await context.newPage();
      gmailTab.setDefaultTimeout(30_000);
      try {
        await loginGoogleInPage(gmailTab, creds, log, typingFast);
        log("Phase 2 — Gmail: session saved (tab left open on mail/account)");
      } catch (err) {
        log(
          "Phase 2 — Gmail login failed (tab left open — finish manually in Dolphin)",
          err instanceof Error ? err.message : err,
        );
        if (!continueAfterGmailFailure) throw err;
        log(
          "Phase 2 — Gmail failed; continuing to Phase 4 book/checkout (finish Gmail manually in Dolphin)",
        );
      }
      // Do not close gmailTab — closing looked like a no-op login flash; user needs inbox open.
    }

    // Phase 4 — Book trial lesson + fill checkout card.
    if (hasCard) {
      try {
        let resolvedCheckoutUrl = opts.checkoutUrl;
        let paidFirst = false;
        let checkoutFilled = false;

        // Auto-book: click Book trial lesson → pick nearest slot → get checkout URL.
        const tutorPublic = opts.preplyTutorPublicProfileUrl?.trim();
        if (opts.bookTrialLesson && tutorPublic) {
          log("Phase 4 — Book trial: reusing Preply tab");
          const bookTab = await reuseOrOpenPreplyPage(context, primaryPreplyTab);
          bookTab.setDefaultTimeout(60_000);
          resolvedCheckoutUrl =
            (await bookPreplyTrialLesson(bookTab, tutorPublic, log).catch((err) => {
              log(
                "Phase 4 — Book trial error (non-fatal)",
                err instanceof Error ? err.message : err,
              );
              return null;
            })) ?? resolvedCheckoutUrl;
          // If booking succeeded the page is already on checkout — reuse that tab.
          if (resolvedCheckoutUrl?.includes("checkout")) {
            log("Phase 4 — Checkout: filling card on booking tab");
            await fillPreplyCheckoutCard(
              bookTab,
              {
                cardNumber: opts.cardNumber!,
                expiryDate: opts.cardExpiryDate!,
                cvv: opts.cardCvv!,
              },
              log,
            );
            log("Phase 4 — Checkout: filled (manual pay)");
            paidFirst = true;
            checkoutFilled = true;
          }
        }

        // Manual checkout URL path (checkoutUrl provided directly).
        if (resolvedCheckoutUrl && !checkoutFilled) {
          log("Phase 4 — Checkout: navigating to", resolvedCheckoutUrl);
          const checkoutTab = await reuseOrOpenPreplyPage(
            context,
            primaryPreplyTab,
          );
          checkoutTab.setDefaultTimeout(60_000);
          await checkoutTab.goto(resolvedCheckoutUrl, {
            waitUntil: "domcontentloaded",
            timeout: 45_000,
          });
          await fillPreplyCheckoutCard(
            checkoutTab,
            {
              cardNumber: opts.cardNumber!,
              expiryDate: opts.cardExpiryDate!,
              cvv: opts.cardCvv!,
            },
            log,
          );
          log("Phase 4 — Checkout: filled (manual URL path, manual pay)");
          paidFirst = true;
          checkoutFilled = true;
        }

        // Optional: book a 2nd trial from the catalog (price_lowest) after paying the first.
        const catalogUrl = (opts.afterPreplyUrls ?? []).find((u) =>
          /preply\.com\/.+\/online\/.+-tutors/i.test(u),
        );
        if (paidFirst && opts.bookSecondTrialFromCatalog && catalogUrl) {
          const catalogUrlNormalized = normalizeSecondTrialCatalogUrl(catalogUrl);
          const catalogUrlPaged = withRandomCatalogPage(catalogUrlNormalized, {
            maxPage: 5,
          });
          log("Phase 4 — Second trial: opening price_lowest catalog", catalogUrlPaged);
          const catalogTab = await reuseOrOpenPreplyPage(context, primaryPreplyTab);
          catalogTab.setDefaultTimeout(60_000);
          await catalogTab.goto(catalogUrlPaged, {
            waitUntil: "domcontentloaded",
            timeout: 60_000,
          });

          const checkoutUrl2 = await bookPreplyTrialLessonFromCatalog(
            catalogTab,
            log,
          ).catch((err) => {
            log(
              "Phase 4 — Second trial: book-from-catalog error (non-fatal)",
              err instanceof Error ? err.message : err,
            );
            return null;
          });

          if (checkoutUrl2?.includes("checkout")) {
            log("Phase 4 — Second trial: filling card on checkout");
            await fillPreplyCheckoutCard(
              catalogTab,
              {
                cardNumber: opts.cardNumber!,
                expiryDate: opts.cardExpiryDate!,
                cvv: opts.cardCvv!,
              },
              log,
            );
            log("Phase 4 — Second trial: filled (manual pay)");
          } else {
            log("Phase 4 — Second trial: did not reach checkout (manual continue)");
          }

          // Stop here: user will finish payment manually, then continue from this tab.
          return;
        }
      } catch (err) {
        log(
          "Phase 4 — Checkout error (non-fatal)",
          err instanceof Error ? err.message : err,
        );
      }
    }
  } finally {
    // connectOverCDP: never browser.close() — it shuts down the whole Dolphin profile window.
  }
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  const {
    profileId,
    email,
    password,
    totp,
    preplyRefLink,
    preplyDisplayName,
    afterPreplyUrls,
    preplyTutorPublicProfileUrl,
    mailProvider,
    mailReaderLine,
    knownWsEndpoint,
    checkoutUrl,
    cardNumber,
    cardExpiryDate,
    cardCvv,
    bookTrialLesson,
    bookSecondTrialFromCatalog,
    freshProfile,
  } = parsed.data;

  try {
    assertDolphinAutomationHostAllowed();
    await authenticateDolphinLocalApi();
    await materializeDolphinBrowserProfile(profileId);
    const attached = await attachDolphinBrowserProfile(profileId, {
      knownWsEndpoint,
    });
    await runProfileMailOnboarding(
      attached.wsEndpoint,
      { email, password, totp },
      {
        profileId,
        mailProvider,
        preplyRefLink,
        preplyDisplayName,
        afterPreplyUrls,
        preplyTutorPublicProfileUrl,
        mailReaderLine,
        checkoutUrl,
        cardNumber,
        cardExpiryDate,
        cardCvv,
        bookTrialLesson,
        bookSecondTrialFromCatalog,
        freshProfile,
      },
    );

    const cloudSync = await readDolphinProfileCloudSyncStatus(profileId);
    let cloudSyncWarning: string | undefined;
    if (cloudSync.cloudSyncDisabled === true) {
      cloudSyncWarning =
        "Cloud sync is OFF for this profile in Dolphin Anty — session/cookies stay on this PC only. Enable Cloud synchronization in the profile menu (desktop app); Transfer to Dolphin{cloud} is manual and has no API.";
    }

    let profileStoppedForCloudPush = false;
    let cloudPushError: string | undefined;
    if (dolphinPushProfileToCloudAfterLoginEnabled()) {
      if (cloudSync.cloudSyncDisabled === true) {
        cloudPushError = "Skipped cloud push — cloudSyncDisabled is true.";
      } else {
        const pushed = await pushDolphinProfileDatadirToCloud(profileId);
        if (pushed.ok) {
          profileStoppedForCloudPush = true;
        } else {
          cloudPushError = pushed.reason;
        }
      }
    }

    return NextResponse.json({
      ok: true,
      profileId,
      email,
      wsEndpoint: attached.wsEndpoint,
      reusedRunningProfile: attached.reusedRunningProfile,
      recoveredZombieProfile: attached.recoveredZombieProfile,
      cloudSyncDisabled: cloudSync.cloudSyncDisabled,
      ...(cloudSyncWarning ? { cloudSyncWarning } : {}),
      ...(profileStoppedForCloudPush ? { profileStoppedForCloudPush: true } : {}),
      ...(cloudPushError ? { cloudPushError } : {}),
    } satisfies LoginResponse);
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({
      ok: false,
      profileId,
      reason,
    } satisfies LoginResponse);
  }
}
