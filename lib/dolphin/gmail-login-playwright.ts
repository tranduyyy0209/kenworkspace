import type { Page } from "playwright-core";
import { TOTP, NobleCryptoPlugin, ScureBase32Plugin } from "otplib";
import { randomPauseMs } from "@/lib/dolphin/human-random";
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
  looksLikeRecoveryEmail,
  type GmailVerificationMode,
} from "@/lib/dolphin/parse-profile-login-creds";

async function humanPause(page: Page, minMs: number, maxMs: number) {
  await page.waitForTimeout(randomPauseMs(minMs, maxMs));
}

/** Google wraps Next in a div (#identifierNext) — click the inner button only (never getByRole Next: strict mode hits div + button). */
async function clickGoogleSignInNext(
  page: Page,
  containerId: string,
  opts?: { timeout?: number; enterFallbackField?: import("playwright-core").Locator },
): Promise<void> {
  const timeout = opts?.timeout ?? 15_000;
  const inner = page
    .locator(`#${containerId} button[type="button"]`)
    .first()
    .or(page.locator(`#${containerId} button`).first());
  if (await inner.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await approachClickLocator(page, inner, { timeout });
    return;
  }
  const outer = page.locator(`#${containerId}`).first();
  if (await outer.isVisible({ timeout: 1_500 }).catch(() => false)) {
    await approachClickLocator(page, outer, { timeout });
    return;
  }
  if (opts?.enterFallbackField) {
    await opts.enterFallbackField.press("Enter", { timeout: 3_000 }).catch(() => {});
    return;
  }
  await page.keyboard.press("Enter").catch(() => {});
}

function googleEmailFieldLocator(page: Page) {
  return page
    .locator(
      '#identifierId, input[name="identifier"], input[type="email"], input[name="email"], input[autocomplete="username"], input[autocomplete="email"]',
    )
    .first();
}

async function isGoogleEmailFieldVisible(
  page: Page,
  timeoutMs = 2_500,
): Promise<boolean> {
  return googleEmailFieldLocator(page)
    .isVisible({ timeout: timeoutMs })
    .catch(() => false);
}

async function isGoogleGmailInboxLoaded(page: Page): Promise<boolean> {
  if (!/mail\.google\.com/i.test(page.url())) return false;
  const compose = page
    .locator(
      '[gh="cm"], [data-tooltip="Compose"], div[role="button"][aria-label*="Compose" i]',
    )
    .first();
  if (await compose.isVisible({ timeout: 1_500 }).catch(() => false)) return true;
  return page
    .locator('input[aria-label*="Search" i], input[name="q"]')
    .first()
    .isVisible({ timeout: 1_500 })
    .catch(() => false);
}

async function prepareGoogleSignInEmailStep(
  page: Page,
  log: (...args: unknown[]) => void,
  startAtGmail: boolean,
  typingFast: boolean,
): Promise<{ emailField: import("playwright-core").Locator; alreadySignedIn: boolean }> {
  if (await isGoogleGmailInboxLoaded(page)) {
    log("Gmail inbox already open — skipping sign-in form");
    return { emailField: page.locator("body"), alreadySignedIn: true };
  }

  if (!(await isGoogleEmailFieldVisible(page, startAtGmail ? 4_000 : 8_000))) {
    log("Email field not visible at", page.url());
    if (startAtGmail) {
      const signIn = page
        .getByRole("link", { name: /sign in/i })
        .first()
        .or(page.getByRole("button", { name: /sign in/i }).first())
        .or(page.locator('a[href*="accounts.google.com"]').first());
      if (await signIn.isVisible({ timeout: 2_000 }).catch(() => false)) {
        log("Clicking Sign in from Gmail landing");
        await approachClickLocator(page, signIn, { timeout: 10_000 }).catch(() =>
          signIn.click({ timeout: 8_000 }).catch(() => {}),
        );
        await humanPause(page, typingFast ? 350 : 700, typingFast ? 1_200 : 2_200);
      }
      if (!(await isGoogleEmailFieldVisible(page, 3_000))) {
        log("Navigating to accounts.google.com/signin");
        await page.goto("https://accounts.google.com/signin", {
          waitUntil: "domcontentloaded",
        });
        await humanPause(page, typingFast ? 300 : 500, typingFast ? 1_000 : 1_800);
      }
    }
  }

  const useAnother = page
    .getByRole("link", { name: /use another account|another account/i })
    .first();
  if (await useAnother.isVisible({ timeout: 1_500 }).catch(() => false)) {
    if (!(await isGoogleEmailFieldVisible(page, 800))) {
      log("Account chooser — selecting Use another account");
      await approachClickLocator(page, useAnother, { timeout: 8_000 }).catch(() =>
        useAnother.click({ timeout: 6_000 }).catch(() => {}),
      );
      await humanPause(page, typingFast ? 300 : 600, typingFast ? 1_000 : 1_800);
    }
  }

  const emailField = googleEmailFieldLocator(page);
  await emailField.waitFor({ state: "visible", timeout: 45_000 });
  return { emailField, alreadySignedIn: false };
}

export type GmailLoginCreds = {
  email: string;
  password: string;
  mode?: GmailVerificationMode;
  totp?: string;
  recoveryEmail?: string;
  /** Mail-only tool: open mail.google.com instead of accounts.google.com/signin. */
  startAtGmail?: boolean;
};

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

const GOOGLE_RECOVERY_EMAIL_OPTION =
  /confirm (your )?recovery email|verify (your )?recovery email|xác minh mail khôi phục|recovery email/i;
const GOOGLE_RECOVERY_EMAIL_LOOSE =
  /recovery email|mail khôi phục|email khôi phục/i;

function resolveGmailLoginMode(creds: GmailLoginCreds): GmailVerificationMode {
  if (creds.mode === "totp" || creds.mode === "recovery_email") {
    return creds.mode;
  }
  const recovery = creds.recoveryEmail?.trim() ?? "";
  if (recovery) return "recovery_email";
  const third = creds.totp?.trim() ?? "";
  if (third && looksLikeRecoveryEmail(third)) return "recovery_email";
  return "totp";
}

async function chooseGoogleRecoveryEmailOnSelection(
  page: Page,
  log: (...args: unknown[]) => void,
): Promise<boolean> {
  const recoveryText = page.getByText(GOOGLE_RECOVERY_EMAIL_OPTION).first();
  const candidates: import("playwright-core").Locator[] = [
    page.getByRole("link", { name: GOOGLE_RECOVERY_EMAIL_OPTION }).first(),
    page.getByRole("button", { name: GOOGLE_RECOVERY_EMAIL_OPTION }).first(),
    page
      .locator('[role="link"], [role="button"], [role="listitem"], li, div[role="button"]')
      .filter({ hasText: GOOGLE_RECOVERY_EMAIL_LOOSE })
      .first(),
    page.locator('[data-challengeid="12"]').first(),
    page.locator('[data-challengeid="13"]').first(),
    recoveryText
      .locator(
        "xpath=ancestor::*[@role='link' or @role='button' or @data-challengeid][1]",
      )
      .first(),
    recoveryText,
  ];

  for (const loc of candidates) {
    if (!(await loc.isVisible({ timeout: 2_500 }).catch(() => false))) continue;
    log("Recovery email: clicking verify-recovery option on selection screen");
    try {
      await loc.scrollIntoViewIfNeeded().catch(() => {});
      await humanPause(page, 200, 650);
      try {
        await approachClickLocator(page, loc, { timeout: 14_000 });
      } catch {
        await loc.click({ timeout: 10_000, force: true }).catch(() => {});
      }
      await humanPause(page, 500, 1_500);
      return true;
    } catch (err) {
      log("Recovery email: option click failed, trying next selector", err);
    }
  }
  return false;
}

async function isGoogleRecoveryEmailInputVisible(page: Page): Promise<boolean> {
  if (/challenge\/(kpe|ipe|rm)/i.test(page.url())) return true;
  const named = page.locator('input[name="knowledgePreregisteredEmailResponse"]');
  if (await named.isVisible().catch(() => false)) return true;
  const labeled = page.getByLabel(/recovery email|email khôi phục|confirm.*email/i);
  if (await labeled.isVisible().catch(() => false)) return true;
  return page
    .locator('input[type="email"]')
    .first()
    .isVisible()
    .catch(() => false);
}

async function completeGoogleRecoveryEmailChallenge(
  page: Page,
  recoveryEmail: string,
  log: (...args: unknown[]) => void,
  typingFast: boolean,
): Promise<void> {
  const email = recoveryEmail.trim();
  if (!email) {
    throw new Error(
      "Gmail recovery mode needs Email Recovery in Notes: email|password|recovery@email.com",
    );
  }

  await humanPause(page, typingFast ? 400 : 800, typingFast ? 1_200 : 2_200);
  log("Recovery email: post-password URL", page.url());

  if (
    /challenge\/selection/i.test(page.url()) ||
    (await isGoogle2faMethodSelectionScreen(page))
  ) {
    const picked = await chooseGoogleRecoveryEmailOnSelection(page, log);
    if (!picked) {
      throw new Error(
        'Could not click "Xác minh mail khôi phục" / Confirm recovery email. Finish manually in Dolphin, then rerun.',
      );
    }
  }

  const deadline = Date.now() + (typingFast ? 45_000 : 70_000);
  while (Date.now() < deadline) {
    if (await isGoogleRecoveryEmailInputVisible(page)) break;
    if (
      /challenge\/selection/i.test(page.url()) ||
      (await isGoogle2faMethodSelectionScreen(page))
    ) {
      await chooseGoogleRecoveryEmailOnSelection(page, log);
    }
    await page.waitForTimeout(typingFast ? 450 : 750);
  }

  if (!(await isGoogleRecoveryEmailInputVisible(page))) {
    throw new Error(
      "Recovery email input not found after choosing verify recovery email.",
    );
  }

  const emailField =
    (await page
      .locator('input[name="knowledgePreregisteredEmailResponse"]')
      .first()
      .isVisible()
      .catch(() => false))
      ? page.locator('input[name="knowledgePreregisteredEmailResponse"]').first()
      : page.getByLabel(/recovery email|email khôi phục|enter.*email|confirm.*email/i).first()
          .or(page.locator('input[type="email"]').first());

  await emailField.waitFor({ state: "visible", timeout: 15_000 });
  if (Math.random() < 0.55) {
    await hoverLocatorBrief(page, emailField).catch(() => {});
    await humanPause(page, 240, 980);
  }
  await typeEmailOrDisplayNameHuman(emailField, email, page);
  await humanPause(page, typingFast ? 320 : 720, typingFast ? 1_100 : 2_000);

  const recoveryNextId = "knowledge-preregistered-email-response-next";
  const recoveryNextInner = page.locator(`#${recoveryNextId} button`).first();
  const recoveryNext =
    (await recoveryNextInner.isVisible({ timeout: 800 }).catch(() => false))
      ? recoveryNextInner
      : page.locator(`#${recoveryNextId}`).first();
  await approachClickLocator(page, recoveryNext, { timeout: 12_000 }).catch(
    async () => {
      await emailField.press("Enter", { timeout: 3_000 }).catch(() => {});
    },
  );

  await humanPause(page, typingFast ? 500 : 900, typingFast ? 1_400 : 2_400);
  log("Recovery email: submitted", email.slice(0, 3) + "…");
}

async function completeGoogleTotpChallenge(
  page: Page,
  totpSecret: string,
  log: (...args: unknown[]) => void,
  typingFast: boolean,
): Promise<void> {
  await waitForPostPassword2faStep(page, typingFast).catch(() => {});
  log("2FA: post-password URL", page.url());
  await ensureGoogleAuthenticatorTotpScreen(page, log, typingFast);

  const cleanSecret = totpSecret.replace(/\s+/g, "").toUpperCase();
  if (!cleanSecret) {
    throw new Error(
      "Gmail 2FA requires a TOTP secret in Notes. Use email|password|totp_secret (spaces in the secret are OK).",
    );
  }
  const totpSelectors = [
    'input[name="totpPin"]',
    'input[name="code"]',
    'input[autocomplete="one-time-code"]',
    'input[type="tel"]',
    'input[inputmode="numeric"]',
    'input[aria-label*="enter code" i]',
    'input[aria-label*="code" i]',
    'input[aria-label*="verification" i]',
  ].join(", ");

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

  try {
    log("2FA: generating TOTP", { secretLength: cleanSecret.length });
    const totp = new TOTP({
      crypto: new NobleCryptoPlugin(),
      base32: new ScureBase32Plugin(),
    });
    const code = await totp.generate({ secret: cleanSecret });
    log("2FA: generated code", code);

    try {
      const dontAskAgain = page.getByLabel(/don'?t ask again/i);
      if (await dontAskAgain.isVisible().catch(() => false)) {
        log('2FA: checking "Don\'t ask again on this device"');
        await dontAskAgain.check({ timeout: 3_000 }).catch(() => {});
      }
    } catch (err) {
      log("2FA: could not toggle don't-ask-again checkbox", err);
    }

    let codeField = enterCodeLabel;
    const primaryVisible = await codeField.isVisible().catch(() => false);
    if (!primaryVisible) {
      codeField = page
        .locator(totpSelectors)
        .filter({
          hasNot: page.locator('[aria-hidden="true"], [tabindex="-1"]'),
        })
        .first();
      await codeField.waitFor({ state: "visible", timeout: 10_000 });
    } else {
      await codeField.waitFor({ state: "visible", timeout: 10_000 });
    }

    if (Math.random() < 0.55) {
      await hoverLocatorBrief(page, codeField).catch(() => {});
      await humanPause(page, 240, 980);
    }
    await typeOtpHuman(codeField, code, page);
    await humanPause(page, 420, 1_400);

    const typed = await codeField.inputValue({ timeout: 5_000 }).catch(() => "");
    if (!typed || typed.replace(/\s+/g, "") !== code) {
      throw new Error(
        `2FA: code not present in visible input after type (typed="${typed}", expected="${code}")`,
      );
    }

    await codeField.press("Enter", { timeout: 3_000 }).catch(() => {});

    const notOnTotpChallenge = (u: URL) => !/\/challenge\/(totp|otp)/i.test(u.href);
    try {
      await page.waitForURL(notOnTotpChallenge, {
        timeout: 20_000,
        waitUntil: "domcontentloaded",
      });
    } catch {
      await page.keyboard.press("Escape").catch(() => {});
      await page.waitForTimeout(randomPauseMs(120, 620));
      const totpNextInner = page.locator("#totpNext button").first();
      const btn = (await totpNextInner.isVisible().catch(() => false))
        ? totpNextInner
        : page.locator("#totpNext").first();
      await approachClickLocator(page, btn, { timeout: 8_000 }).catch(() =>
        btn.click({ force: true, timeout: 5_000 }).catch(() => {}),
      );
      await page
        .waitForURL(notOnTotpChallenge, {
          timeout: 18_000,
          waitUntil: "domcontentloaded",
        })
        .catch(() => {});
    }

    if (/\/challenge\/(totp|otp)/i.test(page.url())) {
      throw new Error(
        "Still on Google 2-Step Verification after submitting the code.",
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log("2FA handler error:", msg);
    throw err instanceof Error ? err : new Error(msg);
  }
}

async function confirmGoogleSessionInGmail(
  page: Page,
  log: (...args: unknown[]) => void,
  typingFast: boolean,
): Promise<void> {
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

  if (!/mail\.google\.com/i.test(page.url())) {
    log("Confirming Google session");
    await page.goto(
      typingFast ? "https://myaccount.google.com/" : "https://mail.google.com/",
      { waitUntil: "domcontentloaded" },
    );
    if (!typingFast && Math.random() < 0.52) {
      await dwellReadPage(page).catch(() => {});
    }
  }

  const successUrl = (url: URL) =>
    url.host.endsWith("google.com") &&
    (url.host.startsWith("myaccount") ||
      url.host.startsWith("mail") ||
      url.pathname.startsWith("/u/") ||
      /workspace|drive|calendar/.test(url.host));

  const wrongCode = page.locator(
    "text=/Wrong code|Try again|Invalid code|Couldn\\x27?t sign you in|couldn\\x27?t verify/i",
  );

  try {
    log("Waiting for success URL...", page.url());
    await Promise.race([
      page.waitForURL((u) => successUrl(u), {
        timeout: typingFast ? 35_000 : 60_000,
        waitUntil: "domcontentloaded",
      }),
      wrongCode.waitFor({ state: "visible", timeout: 20_000 }).then(() => {
        throw new Error("Google rejected the verification step.");
      }),
    ]);
  } catch (err) {
    const url = page.url();
    log("Post-login wait failed; URL", url);
    if (/challenge\/recaptcha|challenge\/.+recaptcha/i.test(url)) {
      throw new Error(
        "Google blocked automation with reCAPTCHA. Complete manually in Dolphin once, then rerun.",
      );
    }
    if (/challenge\/totp/i.test(url)) {
      throw new Error("Still on Google 2-Step Verification page after submit.");
    }
    if (err instanceof Error) {
      throw new Error(`${err.message} Current URL: ${url}`);
    }
    throw new Error(`Login did not complete. Current URL: ${url}`);
  }
}

/** Gmail login — 2FA (TOTP) or recovery-email verification. */
export async function loginGoogleInPage(
  page: Page,
  creds: GmailLoginCreds,
  log: (...args: unknown[]) => void,
  typingFast: boolean,
): Promise<void> {
  const mode = resolveGmailLoginMode(creds);
  const totpSecret =
    creds.totp?.trim() && !looksLikeRecoveryEmail(creds.totp)
      ? creds.totp.replace(/\s+/g, "").toUpperCase()
      : "";
  const recoveryEmail =
    creds.recoveryEmail?.trim() ||
    (mode === "recovery_email" && looksLikeRecoveryEmail(creds.totp ?? "")
      ? (creds.totp ?? "").trim()
      : "");

  const startUrl = creds.startAtGmail
    ? "https://mail.google.com/"
    : "https://accounts.google.com/signin";
  await page.goto(startUrl, { waitUntil: "domcontentloaded" });
  await humanPause(page, typingFast ? 200 : 400, typingFast ? 900 : 1_600);
  if (!typingFast && Math.random() < 0.62) {
    await wiggleMouseHuman(page).catch(() => {});
  }
  if (!typingFast && Math.random() < 0.55) {
    await dwellReadPage(page).catch(() => {});
  }

  log("At URL", page.url(), "mode", mode);
  const { emailField, alreadySignedIn } = await prepareGoogleSignInEmailStep(
    page,
    log,
    Boolean(creds.startAtGmail),
    typingFast,
  );
  if (alreadySignedIn) {
    await confirmGoogleSessionInGmail(page, log, typingFast);
    return;
  }
  await humanPause(page, typingFast ? 350 : 900, typingFast ? 1_100 : 2_400);
  if (!typingFast && Math.random() < 0.72) {
    await hoverLocatorBrief(page, emailField).catch(() => {});
    await humanPause(page, 280, 1_100);
  }
  await typeEmailOrDisplayNameHuman(emailField, creds.email, page);
  await humanPause(page, typingFast ? 280 : 720, typingFast ? 900 : 2_200);
  await clickGoogleSignInNext(page, "identifierNext", {
    timeout: 15_000,
    enterFallbackField: emailField,
  });

  const passwordSelectorCandidates = [
    'input[name="Passwd"]',
    'input[type="password"]:not([aria-hidden="true"]):not([tabindex="-1"])',
  ];
  let passwordLocator = page.locator(passwordSelectorCandidates[0]);
  try {
    await passwordLocator.waitFor({ state: "visible", timeout: 30_000 });
  } catch {
    const url = page.url();
    log("Password input not visible; URL", url);
    if (/challenge\/recaptcha|challenge\/.+recaptcha/i.test(url)) {
      throw new Error(
        "Google blocked automation with reCAPTCHA. Complete login manually in Dolphin once.",
      );
    }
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
  await clickGoogleSignInNext(page, "passwordNext", {
    timeout: 15_000,
    enterFallbackField: passwordLocator,
  });

  if (mode === "recovery_email") {
    await completeGoogleRecoveryEmailChallenge(
      page,
      recoveryEmail,
      log,
      typingFast,
    );
  } else {
    await completeGoogleTotpChallenge(page, totpSecret, log, typingFast);
  }

  await confirmGoogleSessionInGmail(page, log, typingFast);
}
