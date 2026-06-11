import { chromium, type Page } from "playwright-core";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import {
  attachDolphinBrowserProfile,
  authenticateDolphinLocalApi,
  isDolphinCdpStuckError,
  stopDolphinBrowserProfileLoose,
} from "@/lib/dolphin/local-api-start-profile";
import { ensureDolphinProfileCloudEditable } from "@/lib/dolphin/dolphin-profile-cloud-companion";
import { randomPauseMs } from "@/lib/dolphin/human-random";
import { acquirePreplyAutomationPage } from "@/lib/dolphin/preply-automation-page";
import {
  clearPreplyLoginFormFields,
  clickPreplyLoginSubmitButton,
  ensurePreplyLoginFormReady,
  isPreplyLoggedInUrl,
  isPreplyProbablyLoggedIn,
  openPreplyLoginTabFast,
  preplyLoginEmailFieldVisible,
} from "@/lib/dolphin/preply-homepage-warm";
import { typePreplyLoginField } from "@/lib/dolphin/playwright-human-typing";

export type PreplyLoginCreds = { email: string; password: string };

export async function attachDolphinPreplyPage(
  profileId: string,
  knownWsEndpoint?: string,
): Promise<{ wsEndpoint: string; page: Page }> {
  assertDolphinAutomationHostAllowed();
  await authenticateDolphinLocalApi();
  let attached;
  try {
    attached = await attachDolphinBrowserProfile(profileId, {
      knownWsEndpoint,
      profileAlreadyOpen: Boolean(knownWsEndpoint),
      fastAttach: true,
    });
  } catch (err) {
    if (!isDolphinCdpStuckError(err)) throw err;
    await stopDolphinBrowserProfileLoose(profileId);
    await new Promise<void>((r) => setTimeout(r, 1_200));
    attached = await attachDolphinBrowserProfile(profileId, { fastAttach: true });
  }
  const browser = await chromium.connectOverCDP(attached.wsEndpoint);
  const context = browser.contexts()[0] ?? (await browser.newContext());
  const page = await acquirePreplyAutomationPage(context);
  return { wsEndpoint: attached.wsEndpoint, page };
}

/** Launch Dolphin + navigate straight to /login (no homepage warm). */
export async function openPreplyLoginTabForProfile(
  profileId: string,
  opts?: { knownWsEndpoint?: string; preplyLocale?: string },
): Promise<{ wsEndpoint: string; alreadyLoggedIn: boolean; page: Page }> {
  const log = (...args: unknown[]) => console.log("[preply-login:open-tab]", ...args);
  try {
    const repaired = await ensureDolphinProfileCloudEditable(profileId);
    if (repaired.repaired) {
      log(`repaired cloud profile record for ${profileId}`);
    }
  } catch (err) {
    log(
      "cloud profile repair skipped:",
      err instanceof Error ? err.message : err,
    );
  }
  const { wsEndpoint, page } = await attachDolphinPreplyPage(
    profileId,
    opts?.knownWsEndpoint,
  );

  if (await preplyLoginEmailFieldVisible(page, 800)) {
    log("Preply login: reusing open tab (form visible)");
    return {
      wsEndpoint,
      alreadyLoggedIn: false,
      page,
    };
  }
  if (await isPreplyProbablyLoggedIn(page, { markerTimeoutMs: 2_500 })) {
    log("Preply login: reusing open tab (already signed in)");
    return { wsEndpoint, alreadyLoggedIn: true, page };
  }

  await openPreplyLoginTabFast(page, { locale: opts?.preplyLocale, log });

  const alreadyLoggedIn =
    (await isPreplyProbablyLoggedIn(page, { markerTimeoutMs: 400 })) &&
    !(await preplyLoginEmailFieldVisible(page, 500));
  return { wsEndpoint, alreadyLoggedIn, page };
}

/** Type credentials slowly and submit — call after login tab is visible. */
export async function fillAndSubmitPreplyLogin(
  page: Page,
  creds: PreplyLoginCreds,
  locale?: string,
  opts?: { loginTabOpen?: boolean },
): Promise<void> {
  const log = (...args: unknown[]) => console.log("[preply-login]", ...args);

  if (
    (await isPreplyProbablyLoggedIn(page, { markerTimeoutMs: 400 })) &&
    !(await preplyLoginEmailFieldVisible(page, 500))
  ) {
    return;
  }

  if (!opts?.loginTabOpen) {
    await ensurePreplyLoginFormReady(page, { locale, log });
    await clearPreplyLoginFormFields(page, log);
  }

  const email = page
    .locator('input[type="email"], input[name="email"], input[autocomplete="email"]')
    .first();
  const password = page
    .locator(
      'input[type="password"], input[name="password"], input[autocomplete="current-password"]',
    )
    .first();

  await email.waitFor({ state: "visible", timeout: 15_000 });
  await page.bringToFront().catch(() => {});
  await typePreplyLoginField(email, creds.email, page);
  await page.waitForTimeout(randomPauseMs(120, 280));
  await password.waitFor({ state: "visible", timeout: 8_000 });
  await typePreplyLoginField(password, creds.password, page);
  await page.waitForTimeout(randomPauseMs(150, 320));

  await clickPreplyLoginSubmitButton(page, log);

  const loginError = page.locator(
    "text=/incorrect|invalid|try again|something went wrong|captcha|verify/i",
  );
  await Promise.race([
    page
      .waitForURL((u) => isPreplyLoggedInUrl(u.href), {
        timeout: 45_000,
        waitUntil: "domcontentloaded",
      })
      .catch(() => {}),
    loginError.first().waitFor({ state: "visible", timeout: 12_000 }).catch(() => {}),
    page.waitForTimeout(12_000),
  ]);
}

/** Attach via cached CDP + type/submit when /login tab is already open (submit step). */
export async function submitPreplyLoginOnOpenTab(
  profileId: string,
  creds: PreplyLoginCreds,
  opts: { knownWsEndpoint: string; preplyLocale?: string },
): Promise<{ wsEndpoint: string; page: Page }> {
  const { wsEndpoint, page } = await attachDolphinPreplyPage(
    profileId,
    opts.knownWsEndpoint,
  );
  await fillAndSubmitPreplyLogin(page, creds, opts.preplyLocale, {
    loginTabOpen: true,
  });
  return { wsEndpoint, page };
}
