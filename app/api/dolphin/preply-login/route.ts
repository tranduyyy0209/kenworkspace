import { NextResponse } from "next/server";
import { z } from "zod";
import { chromium } from "playwright-core";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import {
  attachDolphinBrowserProfile,
  authenticateDolphinLocalApi,
  materializeDolphinBrowserProfile,
} from "@/lib/dolphin/local-api-start-profile";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";
export const maxDuration = 180;

const bodySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
  email: z.string().trim().min(1),
  password: z.string().min(1),
  knownWsEndpoint: z.string().min(1).optional(),
});

type Ok = { ok: true; profileId: string; wsEndpoint: string };
type Err = { ok: false; profileId: string; reason: string; preplyUrl?: string };

function isPreplyLoggedInUrl(url: string): boolean {
  return /preply\.com/i.test(url) && !/\/(login|auth)\b/i.test(url);
}

async function dismissCookieBanner(page: import("playwright-core").Page) {
  await Promise.race([
    page
      .getByRole("button", { name: /accept all|allow all|accept cookies|i agree|agree/i })
      .first()
      .click({ timeout: 1500 })
      .catch(() => {}),
    page.waitForTimeout(900),
  ]).catch(() => {});
}

async function loginPreplyEmailPassword(
  page: import("playwright-core").Page,
  creds: { email: string; password: string },
) {
  page.setDefaultTimeout(30_000);
  await page.goto("https://preply.com/en/login", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await page.waitForTimeout(700);
  await dismissCookieBanner(page);

  // If already logged in, bail out early.
  if (isPreplyLoggedInUrl(page.url())) return;

  const email = page
    .locator('input[type="email"], input[name="email"], input[autocomplete="email"]')
    .first();
  const password = page
    .locator(
      'input[type="password"], input[name="password"], input[autocomplete="current-password"]',
    )
    .first();

  await email.waitFor({ state: "visible", timeout: 25_000 });
  await email.click({ timeout: 5_000 }).catch(() => {});
  await email.fill(creds.email, { timeout: 10_000 });
  await page.waitForTimeout(250);
  await password.waitFor({ state: "visible", timeout: 25_000 });
  await password.click({ timeout: 5_000 }).catch(() => {});
  await password.fill(creds.password, { timeout: 10_000 });
  await page.waitForTimeout(350);

  const submit = page
    .getByRole("button", { name: /^log in$/i })
    .first()
    .or(page.locator('button[type="submit"]').first());
  await submit.click({ timeout: 12_000 }).catch(() => {});

  // Wait for navigation off /login or for an inline error.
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

  const { profileId, email, password, knownWsEndpoint } = parsed.data;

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
      const page =
        context.pages().find((p) => !p.isClosed()) ?? (await context.newPage());
      await loginPreplyEmailPassword(page, { email, password });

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
      await browser.close().catch(() => {});
    }

    return NextResponse.json({ ok: true, profileId, wsEndpoint } satisfies Ok);
  } catch (e) {
    return NextResponse.json(
      { ok: false, profileId, reason: e instanceof Error ? e.message : "Unknown error" } satisfies Err,
      { status: 500 },
    );
  }
}

