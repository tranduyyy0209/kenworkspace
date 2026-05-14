import { NextResponse, type NextRequest } from "next/server";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { chromium } from "playwright-core";
import {
  TOTP,
  NobleCryptoPlugin,
  ScureBase32Plugin,
} from "otplib";
import { DOLPHIN_LOGIN_AFTER_PREPLY_URLS_MAX } from "@/lib/dolphin/constants";
import { randInt, randomPauseMs } from "@/lib/dolphin/human-random";
import {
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
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import {
  authenticateDolphinLocalApi,
  materializeDolphinBrowserProfile,
  startDolphinBrowserProfile,
} from "@/lib/dolphin/local-api-start-profile";

export const maxDuration = 180;
export const runtime = "nodejs";

const bodySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
  email: z.string().trim().min(1),
  password: z.string().min(1),
  totp: z.string().trim().min(1),
  preplyRefLink: z.string().url().optional(),
  preplyDisplayName: z.string().trim().min(1).max(120).optional(),
  afterPreplyUrls: z
    .array(z.string().url())
    .max(DOLPHIN_LOGIN_AFTER_PREPLY_URLS_MAX)
    .optional(),
});

type LoginResponse =
  | { ok: true; profileId: string; email: string }
  | { ok: false; profileId: string; reason: string };

async function humanPause(page: import("playwright-core").Page, minMs: number, maxMs: number) {
  await page.waitForTimeout(randomPauseMs(minMs, maxMs));
}

async function humanScroll(page: import("playwright-core").Page) {
  const steps = randInt(2, 6);
  for (let i = 0; i < steps; i++) {
    const by = randInt(120, 620);
    await page.mouse.wheel(0, by).catch(() => {});
    await humanPause(page, 420, 2_100);
  }
}

async function warmUpPreply(page: import("playwright-core").Page) {
  // Simulate a human glancing at the landing page before doing anything.
  // Only scroll + mouse moves — no navigation clicks that would take the
  // browser off the ref-link page and break the login/signup flow.
  if (Math.random() < 0.92) {
    await wiggleMouseHuman(page).catch(() => {});
  }
  await humanPause(page, 1_600, 6_200);
  await humanScroll(page);
  if (Math.random() < 0.55) {
    await humanScroll(page);
  }
  if (Math.random() < 0.88) {
    await wiggleMouseHuman(page).catch(() => {});
  }
  // Move the mouse to a few random spots to look organic.
  const moves = randInt(3, 9);
  for (let i = 0; i < moves; i++) {
    await page.mouse
      .move(randInt(120, 980), randInt(140, 720), {
        steps: randInt(5, 22),
      })
      .catch(() => {});
    await humanPause(page, 320, 2_200);
  }
  // Scroll back up slightly so the header Log-in link is in view.
  await page.mouse.wheel(0, -randInt(60, 420)).catch(() => {});
  await humanPause(page, 520, 2_400);
}

function preplyLocaleFromRef(refUrl: string): string {
  try {
    const u = new URL(refUrl);
    const m = u.pathname.match(/^\/([a-z]{2})(?:\/|$)/i);
    return m?.[1]?.toLowerCase() ?? "en";
  } catch {
    return "en";
  }
}

/** Last-resort fallback first names if the email cannot be parsed at all. */
const PREPLY_RANDOM_FIRST_NAMES = [
  "Alex", "Jordan", "Sam", "Riley", "Casey", "Morgan", "Quinn", "Avery",
  "Taylor", "Jamie", "Drew", "Reese", "Skyler", "Rowan", "Emerson",
  "James", "Maria", "David", "Sofia", "Lucas", "Emma", "Noah", "Maya",
] as const;

function randomPreplyFallbackFirstName(): string {
  return PREPLY_RANDOM_FIRST_NAMES[
    randomInt(PREPLY_RANDOM_FIRST_NAMES.length)
  ]!;
}

/**
 * Derive a Preply "Your name" value from the Gmail address local-part.
 *
 * Examples:
 *   HolmanArquitectura53@gmail.com → "Holman"
 *   janesmith88@gmail.com          → "Jane"
 *   john.doe1990@gmail.com         → "John"
 *
 * Strategy: prefer the first CamelCase word (matches `^[A-Z][a-z]+`); if the
 * local-part is all lowercase, take the first 4 letters and Title-case them.
 */
function derivePreplyDisplayNameFromEmail(email: string): string {
  const localPart = email.split("@")[0]?.trim() ?? "";
  if (!localPart) return "";
  const camelMatch = localPart.match(/^([A-Z][a-z]+)/);
  if (camelMatch && camelMatch[1]) {
    return camelMatch[1];
  }
  const alphaMatch = localPart.match(/^([A-Za-z]+)/);
  if (alphaMatch && alphaMatch[1]) {
    const word = alphaMatch[1].slice(0, 4);
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }
  return "";
}

function resolvePreplyStudentDisplayName(
  explicit: string | undefined,
  email: string,
): string {
  const t = explicit?.trim();
  if (t && t.length > 0) return t;
  const fromEmail = derivePreplyDisplayNameFromEmail(email);
  if (fromEmail.length > 0) return fromEmail;
  return randomPreplyFallbackFirstName();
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

async function preplyStudentEmailSignupAfterGoogle(
  page: import("playwright-core").Page,
  opts: {
    refLink: string;
    displayName: string;
    email: string;
    password: string;
  },
  log: (...args: unknown[]) => void,
): Promise<void> {
  const locale = preplyLocaleFromRef(opts.refLink);
  const signupFallbackUrl = `https://preply.com/${locale}/signup`;

  log("Preply email signup: opening ref link in new tab", opts.refLink);
  await page
    .goto(opts.refLink, { waitUntil: "domcontentloaded" })
    .catch(() => {});

  if (Math.random() < 0.62) {
    await dwellReadPage(page).catch(() => {});
  }

  await warmUpPreply(page).catch(() => {});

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
    const tryLogIn = async (
      fn: () => Promise<void>,
    ): Promise<boolean> => {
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
      log("Preply email signup: Log in control not clicked (trying direct signup URL)");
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
  const studentLink = page.getByRole("link", {
    name: /sign up as a student/i,
  }).first();
  const studentBtn = page.getByRole("button", {
    name: /sign up as a student/i,
  }).first();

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
  let formReady = await nameInput.isVisible({ timeout: 6_000 }).catch(() => false);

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
    formReady = await nameInput.isVisible({ timeout: 15_000 }).catch(() => false);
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

  const afterUrl = page.url();
  if (/\/restricted-user\b/i.test(afterUrl)) {
    throw new Error(
      `Preply blocked this profile/account (restricted-user). Manual verification required. URL: ${afterUrl}`,
    );
  }

  const verifyHint = page.getByText(
    /verify your email|check your email|confirm your email|we sent (you )?an email|open the link we sent/i,
  );

  await Promise.race([
    page.waitForURL((u) => !/\/signup\b/i.test(u.pathname), {
      timeout: 28_000,
      waitUntil: "domcontentloaded",
    }),
    verifyHint.first().waitFor({ state: "visible", timeout: 28_000 }),
  ]).catch(() => {});

  await humanPause(page, 600, 1400);

  const finalUrl = page.url();
  if (/\/restricted-user\b/i.test(finalUrl)) {
    throw new Error(
      `Preply blocked this profile/account (restricted-user). Manual verification required. URL: ${finalUrl}`,
    );
  }

  const verifyVisible = await verifyHint.first().isVisible().catch(() => false);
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
  if (await errBanner.first().isVisible().catch(() => false)) {
    const snippet = await errBanner.first().textContent().catch(() => "");
    throw new Error(
      `Preply signup may have failed on-page${snippet ? `: ${snippet.slice(0, 200)}` : ""}. URL: ${finalUrl}`,
    );
  }

  log("Preply email signup: completed without clear success marker", finalUrl);
}

async function loginGmail(
  wsEndpoint: string,
  creds: { email: string; password: string; totp: string },
  opts: {
    preplyRefLink?: string;
    preplyDisplayName?: string;
    /** Opened in new tabs after Preply (or after Gmail if no Preply ref). */
    afterPreplyUrls?: string[];
  } = {},
): Promise<void> {
  const log = (...args: unknown[]) => console.log("[login]", ...args);
  const preplyRefLink = opts.preplyRefLink?.trim();
  const afterPreplyUrls = (opts.afterPreplyUrls ?? []).filter(
    (u) => typeof u === "string" && u.trim().length > 0,
  );

  const browser = await chromium.connectOverCDP(wsEndpoint);
  try {
    const context =
      browser.contexts()[0] ?? (await browser.newContext());
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);

    log("Starting Gmail login", { wsEndpoint, hasPreplyRef: Boolean(preplyRefLink) });

    await page.goto("https://accounts.google.com/signin", {
      waitUntil: "domcontentloaded",
    });
    await humanPause(page, 400, 1_600);
    if (Math.random() < 0.62) {
      await wiggleMouseHuman(page).catch(() => {});
    }
    if (Math.random() < 0.55) {
      await dwellReadPage(page).catch(() => {});
    }

    log("At URL", page.url());
    const emailField = page.locator('input[type="email"]').first();
    await emailField.waitFor({ state: "visible", timeout: 30_000 });
    await humanPause(page, 650, 1_800);
    await typeEmailOrDisplayNameHuman(emailField, creds.email, page);
    await humanPause(page, 520, 1_450);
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
      const verifyHeading = page.locator('text=/Verify it\\s*\\x27?s you/i');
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
    await page.waitForTimeout(randomPauseMs(380, 1_450));
    await typePasswordHuman(passwordLocator, creds.password, page);
    await humanPause(page, 620, 1_600);
    await approachClickLocator(page, page.locator("#passwordNext"), {
      timeout: 15_000,
    });

    // Some accounts land on a 2-Step method selection screen first.
    // We want the "Google Authenticator app" (TOTP) path.
    const selectionUrlRegex = /challenge\/selection/i;
    if (selectionUrlRegex.test(page.url())) {
      log("2FA: on selection screen; choosing Google Authenticator option", page.url());
      const authenticatorOption = page
        .getByRole("button", {
          name: /google authenticator|verification code from the google authenticator/i,
        })
        .first();
      const securityCodeOption = page
        .getByRole("button", {
          name: /use your phone.*security code|get a security code/i,
        })
        .first();
      const fallbackByText = page
        .locator(
          'text=/Get a verification code from the Google Authenticator app/i',
        )
        .first();

      await Promise.race([
        authenticatorOption.click({ timeout: 8_000 }),
        fallbackByText.click({ timeout: 8_000 }),
        // Some UIs don't label the authenticator option well; pick "security code" then "authenticator" on next page.
        securityCodeOption.click({ timeout: 8_000 }),
      ]).catch((err) => {
        log("2FA: could not click selection option", err);
      });

      // Wait briefly for navigation into the TOTP challenge.
      await page
        .waitForURL(/challenge\/(totp|otp)/i, {
          timeout: 12_000,
          waitUntil: "domcontentloaded",
        })
        .catch(() => {
          log("2FA: selection did not navigate to /challenge/totp (continuing)", page.url());
        });
    }

    const cleanSecret = creds.totp.replace(/\s+/g, "").toUpperCase();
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
    const totpStartUrl = page.url();
    log("Post-password URL", totpStartUrl);
    log("2FA: waiting for TOTP challenge (URL or input)...");
    const totpUrlRegex = /challenge\/totp/i;
    const enterCodeLabel = page.getByLabel(/enter code/i);
    const totpFallbackLocator = page.locator(totpSelectors);

    const totpDetected = await Promise.race([
      page
        .waitForURL(totpUrlRegex, { timeout: 15_000, waitUntil: "domcontentloaded" })
        .then(() => true)
        .catch(() => false),
      enterCodeLabel
        .waitFor({ state: "visible", timeout: 15_000 })
        .then(() => true)
        .catch(() => false),
      totpFallbackLocator
        .first()
        .waitFor({ state: "visible", timeout: 15_000 })
        .then(() => true)
        .catch(() => false),
    ]);

    log("2FA detected?", totpDetected, "URL:", page.url());

    if (totpDetected) {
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
        log('2FA: looking for input primary: getByLabel(/enter code/i)');
        let codeField = enterCodeLabel;
        const primaryVisible = await codeField
          .isVisible()
          .catch(() => false);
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
        await typeOtpHuman(codeField, code, page);

        const typed = await codeField.inputValue({ timeout: 5_000 }).catch(() => "");
        log("2FA: inputValue after type", typed);
        if (!typed || typed.replace(/\s+/g, "") !== code) {
          throw new Error(
            `2FA: code not present in visible input after type (typed="${typed}", expected="${code}")`,
          );
        }

        log("2FA: submitting via Enter");
        await codeField.press("Enter", { timeout: 3_000 }).catch(() => {});

        const notOnTotpChallenge = (u: URL) => !totpUrlRegex.test(u.href);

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
              (el) =>
                !!el &&
                !(el instanceof HTMLButtonElement && el.disabled),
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
        if (/\/restricted-user\b/i.test(urlAfterTotp)) {
          throw new Error(
            `Preply blocked this profile/account (restricted-user). Manual verification required. URL: ${urlAfterTotp}`,
          );
        }
        if (totpUrlRegex.test(urlAfterTotp)) {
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
    } else {
      log("2FA: not detected within 15s; continuing");
    }

    // Some accounts land on recovery options after successful 2FA.
    // We don't want to block on these pages — go straight to Gmail.
    const postAuthUrl = page.url();
    if (/gds\.google\.com\/web\/recoveryoptions/i.test(postAuthUrl)) {
      log("Detected recovery options page; attempting to skip");
      await Promise.race([
        page.getByRole("button", { name: /skip|not now|cancel/i }).first().click({ timeout: 3_000 }),
        page.getByRole("link", { name: /skip|not now|cancel/i }).first().click({ timeout: 3_000 }),
      ]).catch(() => {});
    }

    // Navigate to Gmail to confirm session is actually persisted in the profile.
    // (This avoids falsely treating "recovery options" or other post-auth pages as success.)
    log("Navigating to Gmail inbox");
    await page.goto("https://mail.google.com/", { waitUntil: "domcontentloaded" });
    if (Math.random() < 0.52) {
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
      'text=/Wrong code|Try again|Invalid code|Couldn\\x27?t sign you in/i',
    );

    try {
      log("Waiting for success URL or wrong-code message...", page.url());
      await Promise.race([
        page.waitForURL((u) => successUrl(u), {
          timeout: 60_000,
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
      const verifyHeading = page.locator('text=/Verify it\\s*\\x27?s you/i');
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

    if (preplyRefLink) {
      const studentDisplayName = resolvePreplyStudentDisplayName(
        opts.preplyDisplayName,
        creds.email,
      );
      log("Preply email signup: display name", studentDisplayName);
      const preplyPage = await page.context().newPage();
      preplyPage.setDefaultTimeout(30_000);
      log(
        "Preply email signup: new browser tab (first tab stays on Google/Gmail)",
      );
      await preplyStudentEmailSignupAfterGoogle(
        preplyPage,
        {
          refLink: preplyRefLink,
          displayName: studentDisplayName,
          email: creds.email,
          password: creds.password,
        },
        log,
      );
    }

    if (afterPreplyUrls.length > 0) {
      const ctx = page.context();
      for (const url of afterPreplyUrls) {
        try {
          const tab = await ctx.newPage();
          tab.setDefaultTimeout(30_000);
          log("Post-login extra tab", url);
          await tab.goto(url, { waitUntil: "domcontentloaded" }).catch(() => {});
          await humanPause(tab, 350, 900).catch(() => {});
        } catch (err) {
          log("Extra tab error (non-fatal), continuing", url, err instanceof Error ? err.message : err);
        }
      }
    }
  } finally {
    await browser.close().catch(() => {});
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
  } = parsed.data;

  try {
    assertDolphinAutomationHostAllowed();
    await authenticateDolphinLocalApi();
    await materializeDolphinBrowserProfile(profileId);
    const { wsEndpoint } = await startDolphinBrowserProfile(profileId);
    await loginGmail(wsEndpoint, { email, password, totp }, {
      preplyRefLink,
      preplyDisplayName,
      afterPreplyUrls,
    });
    return NextResponse.json({
      ok: true,
      profileId,
      email,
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
