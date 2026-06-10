import { NextResponse } from "next/server";
import { z } from "zod";
import { chromium } from "playwright-core";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import {
  attachDolphinBrowserProfile,
  authenticateDolphinLocalApi,
  materializeDolphinBrowserProfile,
} from "@/lib/dolphin/local-api-start-profile";
import { randomPauseMs } from "@/lib/dolphin/human-random";
import {
  isPreplyLoggedInUrl,
  openPreplyLoginViaHomepageWarm,
  ensurePreplyLoginFormReady,
  clearPreplyLoginFormFields,
  clickPreplyLoginSubmitButton,
} from "@/lib/dolphin/preply-homepage-warm";
import { acquirePreplyAutomationPage } from "@/lib/dolphin/preply-automation-page";
import {
  typeEmailOrDisplayNameHuman,
  typePasswordHuman,
} from "@/lib/dolphin/playwright-human-typing";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";
export const maxDuration = 180;

const bodySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
  email: z.string().trim().min(1),
  password: z.string().min(1),
  knownWsEndpoint: z.string().min(1).optional(),
  preplyLocale: z.string().length(2).optional(),
});

type Ok = { ok: true; profileId: string; wsEndpoint: string };
type Err = { ok: false; profileId: string; reason: string; preplyUrl?: string };

async function loginPreplyEmailPassword(
  page: import("playwright-core").Page,
  creds: { email: string; password: string },
  locale?: string,
) {
  const log = (...args: unknown[]) => console.log("[preply-login]", ...args);

  await openPreplyLoginViaHomepageWarm(page, { locale, log, skipWarm: true });

  if (isPreplyLoggedInUrl(page.url())) return;

  await ensurePreplyLoginFormReady(page, { locale, log });

  await clearPreplyLoginFormFields(page, log);

  const email = page
    .locator('input[type="email"], input[name="email"], input[autocomplete="email"]')
    .first();
  const password = page
    .locator(
      'input[type="password"], input[name="password"], input[autocomplete="current-password"]',
    )
    .first();

  await email.waitFor({ state: "visible", timeout: 25_000 });
  await typeEmailOrDisplayNameHuman(email, creds.email, page);
  await page.waitForTimeout(randomPauseMs(280, 720));
  await password.waitFor({ state: "visible", timeout: 25_000 });
  await typePasswordHuman(password, creds.password, page);
  await page.waitForTimeout(randomPauseMs(320, 880));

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

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json(
      { ok: false, profileId: "", reason: "Sign in required." } satisfies Err,
      { status: 401 },
    );
  }
  if (!userHasPreplyFeatureAccess(user.username)) {
    return NextResponse.json(
      { ok: false, profileId: "", reason: "This tool is not available for your account." } satisfies Err,
      { status: 403 },
    );
  }

  const body: unknown = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, profileId: "", reason: "Invalid payload." } satisfies Err,
      { status: 400 },
    );
  }

  const { profileId, email, password, knownWsEndpoint, preplyLocale } = parsed.data;

  try {
    assertDolphinAutomationHostAllowed();
    await authenticateDolphinLocalApi();
    await materializeDolphinBrowserProfile(profileId);
    const attached = await attachDolphinBrowserProfile(profileId, {
      knownWsEndpoint,
    });
    const wsEndpoint = attached.wsEndpoint;

    const browser = await chromium.connectOverCDP(wsEndpoint);
    try {
      const context = browser.contexts()[0] ?? (await browser.newContext());
      const page = await acquirePreplyAutomationPage(context);
      await loginPreplyEmailPassword(page, { email, password }, preplyLocale);

      if (!isPreplyLoggedInUrl(page.url())) {
        const url = page.url();
        return NextResponse.json(
          {
            ok: false,
            profileId,
            reason:
              "Preply login did not complete (possible CAPTCHA / Verify it’s you). Finish login manually in Dolphin, then retry.",
            preplyUrl: url,
          } satisfies Err,
          { status: 409 },
        );
      }
    } finally {
      // connectOverCDP: never browser.close() — it shuts down the whole Dolphin profile window.
    }

    return NextResponse.json({ ok: true, profileId, wsEndpoint } satisfies Ok);
  } catch (e) {
    return NextResponse.json(
      { ok: false, profileId, reason: e instanceof Error ? e.message : "Unknown error" } satisfies Err,
      { status: 500 },
    );
  }
}
