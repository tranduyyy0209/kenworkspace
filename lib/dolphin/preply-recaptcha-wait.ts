import type { Page } from "playwright-core";

const DEFAULT_MANUAL_SOLVE_TIMEOUT_MS = 300_000;

const VERIFY_EMAIL_RE =
  /verify your email|check your email|confirm your email|we sent (you )?an email|open the link we sent/i;

export function isOnPreplySignupUrl(url: string): boolean {
  try {
    return /\/signup\b/i.test(new URL(url).pathname);
  } catch {
    return /\/signup\b/i.test(url);
  }
}

/** Signup succeeded or verification step — safe to open post-login tabs. */
export async function hasLeftPreplySignup(page: Page): Promise<boolean> {
  if (!isOnPreplySignupUrl(page.url())) {
    return true;
  }
  return page
    .getByText(VERIFY_EMAIL_RE)
    .first()
    .isVisible({ timeout: 600 })
    .catch(() => false);
}

/** Hidden field Preply/Google set when the widget is passed (v2 checkbox or challenge). */
export async function isPreplyRecaptchaSolved(page: Page): Promise<boolean> {
  return page
    .evaluate(() => {
      const ta = document.querySelector(
        'textarea[name="g-recaptcha-response"], textarea#g-recaptcha-response',
      ) as HTMLTextAreaElement | null;
      return Boolean(ta?.value && ta.value.trim().length > 20);
    })
    .catch(() => false);
}

/** Widget visible on student signup (checkbox iframe or sitekey container). */
export async function isPreplyRecaptchaPresent(page: Page): Promise<boolean> {
  const solved = await isPreplyRecaptchaSolved(page);
  if (solved) return false;

  const iframeVisible = await page
    .locator(
      'iframe[title*="reCAPTCHA" i], iframe[src*="google.com/recaptcha"], iframe[src*="recaptcha.net"]',
    )
    .first()
    .isVisible({ timeout: 1_500 })
    .catch(() => false);
  if (iframeVisible) return true;

  const widgetVisible = await page
    .locator(".g-recaptcha, [data-sitekey]")
    .first()
    .isVisible({ timeout: 800 })
    .catch(() => false);
  if (widgetVisible) return true;

  return page
    .getByText(/i\s*'?m not a robot|not a robot/i)
    .first()
    .isVisible({ timeout: 800 })
    .catch(() => false);
}

async function racePreplySignupProgress(
  page: Page,
  timeoutMs: number,
): Promise<"captcha" | "left" | "verify"> {
  return Promise.race([
    page
      .waitForFunction(
        () => {
          const ta = document.querySelector(
            'textarea[name="g-recaptcha-response"], textarea#g-recaptcha-response',
          ) as HTMLTextAreaElement | null;
          return Boolean(ta?.value && ta.value.trim().length > 20);
        },
        { timeout: timeoutMs },
      )
      .then(() => "captcha" as const),
    page
      .waitForURL((u) => !/\/signup\b/i.test(u.pathname), {
        timeout: timeoutMs,
        waitUntil: "domcontentloaded",
      })
      .then(() => "left" as const),
    page
      .getByText(VERIFY_EMAIL_RE)
      .first()
      .waitFor({ state: "visible", timeout: timeoutMs })
      .then(() => "verify" as const),
  ]);
}

/**
 * Pause until reCAPTCHA is done **or** the operator finished signup manually
 * (left `/signup` / verify-email screen).
 */
export async function waitForPreplyRecaptchaManualSolve(
  page: Page,
  log: (...args: unknown[]) => void,
  opts?: { timeoutMs?: number },
): Promise<void> {
  const timeoutMs = opts?.timeoutMs ?? DEFAULT_MANUAL_SOLVE_TIMEOUT_MS;

  if (await hasLeftPreplySignup(page)) {
    log("Preply signup: already past signup (manual or previous step)");
    return;
  }

  if (!(await isPreplyRecaptchaPresent(page))) {
    return;
  }

  if (await isPreplyRecaptchaSolved(page)) {
    log("Preply reCAPTCHA: already completed");
    return;
  }

  log(
    'Preply reCAPTCHA: tick "I\'m not a robot" (or finish Sign up manually) — script continues when done',
  );

  try {
    const outcome = await racePreplySignupProgress(page, timeoutMs);
    if (outcome === "captcha") {
      log("Preply reCAPTCHA: verified");
    } else {
      log("Preply signup: continued after manual completion", page.url());
    }
  } catch {
    throw new Error(
      `Preply signup not completed within ${Math.round(timeoutMs / 60_000)} minutes. Finish reCAPTCHA and/or Sign up in the Dolphin tab, then rerun login.`,
    );
  }
}

/** After Sign up click — wait until Preply leaves the signup funnel. */
export async function waitForPreplySignupComplete(
  page: Page,
  log: (...args: unknown[]) => void,
  opts?: { timeoutMs?: number },
): Promise<void> {
  const timeoutMs = opts?.timeoutMs ?? DEFAULT_MANUAL_SOLVE_TIMEOUT_MS;

  if (await hasLeftPreplySignup(page)) {
    return;
  }

  log(
    "Preply signup: waiting until you leave the signup page (submit manually if needed)",
  );

  try {
    await racePreplySignupProgress(page, timeoutMs);
    log("Preply signup: finished", page.url());
  } catch {
    throw new Error(
      `Preply signup did not finish within ${Math.round(timeoutMs / 60_000)} minutes. Complete Sign up in the Dolphin tab, then rerun login.`,
    );
  }
}
