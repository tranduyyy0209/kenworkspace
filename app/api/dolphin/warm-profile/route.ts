import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { chromium } from "playwright-core";
import { randInt, randomPauseMs } from "@/lib/dolphin/human-random";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import {
  attachDolphinBrowserProfile,
  authenticateDolphinLocalApi,
  materializeDolphinBrowserProfile,
} from "@/lib/dolphin/local-api-start-profile";

/** Single homepage scroll — local / self-hosted. */
export const maxDuration = 120;
export const runtime = "nodejs";

const DEFAULT_HOMEPAGE_URL = "https://preply.com/en/";

const bodySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
  /** Optional override; only one homepage is opened (no multi-tab warm). */
  homepageUrl: z.string().url().optional(),
  knownWsEndpoint: z.string().min(1).optional(),
});

type Ok = {
  ok: true;
  profileId: string;
  wsEndpoint: string;
  reusedRunningProfile?: boolean;
  recoveredZombieProfile?: boolean;
};
type Err = { ok: false; profileId: string; reason: string };

/**
 * One tab, one homepage: passive scroll + idle only (no clicks, no extra tabs).
 */
async function warmSession(
  wsEndpoint: string,
  homepageUrl: string,
): Promise<void> {
  const browser = await chromium.connectOverCDP(wsEndpoint);
  try {
    const context = browser.contexts()[0] ?? (await browser.newContext());
    const page =
      context.pages().find((p) => !p.isClosed()) ?? (await context.newPage());
    page.setDefaultTimeout(60_000);

    await page
      .goto(homepageUrl, {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      })
      .catch(() => {});
    await page.waitForLoadState("load", { timeout: 12_000 }).catch(() => {});
    await page.waitForTimeout(randomPauseMs(900, 2_400));

    const scrollPasses = randInt(3, 6);
    for (let i = 0; i < scrollPasses; i++) {
      await page.mouse.wheel(0, randInt(140, 480)).catch(() => {});
      await page.waitForTimeout(randomPauseMs(700, 2_600));
      if (Math.random() < 0.22) {
        await page.mouse.wheel(0, -randInt(90, 280)).catch(() => {});
        await page.waitForTimeout(randomPauseMs(500, 1_800));
      }
    }

    await page.waitForTimeout(randomPauseMs(500, 1_600));
  } finally {
    await browser.close().catch(() => {});
  }
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, profileId: "", reason: "invalid_body" } satisfies Err,
      { status: 400 },
    );
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, profileId: "", reason: "invalid_body" } satisfies Err,
      { status: 400 },
    );
  }
  const { profileId, homepageUrl, knownWsEndpoint } = parsed.data;
  const url = homepageUrl?.trim() || DEFAULT_HOMEPAGE_URL;

  try {
    assertDolphinAutomationHostAllowed();
    await authenticateDolphinLocalApi();
    await materializeDolphinBrowserProfile(profileId);
    const { wsEndpoint, reusedRunningProfile, recoveredZombieProfile } =
      await attachDolphinBrowserProfile(profileId, { knownWsEndpoint });
    await warmSession(wsEndpoint, url);
    return NextResponse.json({
      ok: true,
      profileId,
      wsEndpoint,
      ...(reusedRunningProfile ? { reusedRunningProfile: true } : {}),
      ...(recoveredZombieProfile ? { recoveredZombieProfile: true } : {}),
    } satisfies Ok);
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({
      ok: false,
      profileId,
      reason,
    } satisfies Err);
  }
}
