import { NextResponse, type NextRequest } from "next/server";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { chromium } from "playwright-core";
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
import { loginGoogleInPage } from "@/lib/dolphin/gmail-login-playwright";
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
  stopDolphinBrowserProfileLoose,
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
  confirmPreplyEmailFromGmail,
  tryResendPreplyConfirmationEmail,
} from "@/lib/dolphin/preply-gmail-email-confirm";
import {
  hasLeftPreplySignup,
  waitForPreplyRecaptchaManualSolve,
  waitForPreplySignupComplete,
} from "@/lib/dolphin/preply-recaptcha-wait";
import { removeNotesMailPoolLine } from "@/lib/dolphin/notes-mail-pool-db";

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
  /** Exact pool line to remove after successful signup/login. */
  poolConsumeLine: z.string().trim().min(1).optional(),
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
  /** Get ref flow: signup + Gmail confirm only — no catalog/tutor/checkout. */
  signupConfirmOnly: z.boolean().optional().default(false),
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
      profileStoppedAfterPhase1?: boolean;
      cloudPushError?: string;
      poolCount?: number;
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
    /** Stop after Preply signup only — no Gmail / Phase 2 (Get ref tab). */
    signupConfirmOnly?: boolean;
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

      await tryResendPreplyConfirmationEmail(preplyTab, log).catch(() => {});

      const tutorPublic = opts.signupConfirmOnly
        ? undefined
        : opts.preplyTutorPublicProfileUrl?.trim();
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
        if (navOk && !opts.bookTrialLesson) {
          await warmPreplyTutorPublicProfilePage(preplyTab, log).catch((err) => {
            log(
              "Preply tutor public profile warmup failed (non-fatal)",
              err instanceof Error ? err.message : err,
            );
          });
        } else if (navOk && opts.bookTrialLesson) {
          log(
            "Preply tutor public profile: skip warmup (bookTrialLesson will run in Phase 4)",
          );
        }
      }
      primaryPreplyTab = preplyTab;

      await sleepTrustMs(trustPhasePauseMs());
      if (!opts.signupConfirmOnly && afterPreplyUrls.length > 0) {
        await navigatePreplyPostSignupUrls(context, afterPreplyUrls, log, {
          keepTabOpen: opts.mailProvider === "gmail",
          existingPage: preplyTab,
        });
      }
      log("Phase 1 — Preply: done");
      if (opts.signupConfirmOnly) {
        log("signupConfirmOnly: done after Phase 1 (Preply signup only)");
        return;
      }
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
        if (opts.signupConfirmOnly) {
          if (primaryPreplyTab) {
            await tryResendPreplyConfirmationEmail(
              primaryPreplyTab,
              log,
            ).catch(() => {});
          }
          await confirmPreplyEmailFromGmail(gmailTab, log).catch(() => {});
        }
      } catch (err) {
        log(
          "Phase 2 — Gmail login failed (tab left open — finish manually in Dolphin)",
          err instanceof Error ? err.message : err,
        );
        if (!continueAfterGmailFailure && !opts.signupConfirmOnly) throw err;
        if (opts.signupConfirmOnly) {
          log(
            "Phase 2 — signupConfirmOnly: Gmail failed; finish confirm manually",
          );
        } else {
          log(
            "Phase 2 — Gmail failed; continuing to Phase 4 book/checkout (finish Gmail manually in Dolphin)",
          );
        }
      }
      // Do not close gmailTab — closing looked like a no-op login flash; user needs inbox open.
    }

    if (opts.signupConfirmOnly) {
      log("signupConfirmOnly: done (signup + email confirm)");
      return;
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
            (await bookPreplyTrialLesson(bookTab, tutorPublic, log, {
              pace: "fast",
            }).catch((err) => {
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
                submitPayment: true,
              },
              log,
            );
            log("Phase 4 — Checkout: filled and payment submitted");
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
              submitPayment: true,
            },
            log,
          );
          log("Phase 4 — Checkout: filled and payment submitted (manual URL path)");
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
                submitPayment: true,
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
    poolConsumeLine,
    knownWsEndpoint,
    checkoutUrl,
    cardNumber,
    cardExpiryDate,
    cardCvv,
    bookTrialLesson,
    bookSecondTrialFromCatalog,
    freshProfile,
    signupConfirmOnly,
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
        signupConfirmOnly,
      },
    );

    const cloudSync = await readDolphinProfileCloudSyncStatus(profileId);
    let cloudSyncWarning: string | undefined;
    if (cloudSync.cloudSyncDisabled === true) {
      cloudSyncWarning =
        "Cloud sync is OFF for this profile in Dolphin Anty — session/cookies stay on this PC only. Enable Cloud synchronization in the profile menu (desktop app); Transfer to Dolphin{cloud} is manual and has no API.";
    }

    let profileStoppedForCloudPush = false;
    let profileStoppedAfterPhase1 = false;
    let cloudPushError: string | undefined;
    if (signupConfirmOnly) {
      await stopDolphinBrowserProfileLoose(profileId);
      profileStoppedAfterPhase1 = true;
    } else if (dolphinPushProfileToCloudAfterLoginEnabled()) {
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

    let poolCount: number | undefined;
    const consumeLine = poolConsumeLine?.trim() || mailReaderLine?.trim();
    if (consumeLine) {
      try {
        poolCount = await removeNotesMailPoolLine(mailProvider, consumeLine);
      } catch (poolErr) {
        console.warn(
          "[login] mail pool consume failed:",
          poolErr instanceof Error ? poolErr.message : poolErr,
        );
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
      ...(profileStoppedAfterPhase1 ? { profileStoppedAfterPhase1: true } : {}),
      ...(cloudPushError ? { cloudPushError } : {}),
      ...(poolCount !== undefined ? { poolCount } : {}),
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
