import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { chromium } from "playwright-core";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import {
  attachDolphinBrowserProfile,
  authenticateDolphinLocalApi,
  materializeDolphinBrowserProfile,
} from "@/lib/dolphin/local-api-start-profile";
import { warmPreplyHomepageOnPage } from "@/lib/dolphin/preply-homepage-warm";

/** Homepage warm can idle up to ~90s. */
export const maxDuration = 180;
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

async function warmSession(
  wsEndpoint: string,
  homepageUrl: string,
): Promise<void> {
  const browser = await chromium.connectOverCDP(wsEndpoint);
  try {
    const context = browser.contexts()[0] ?? (await browser.newContext());
    const page =
      context.pages().find((p) => !p.isClosed()) ?? (await context.newPage());
    await warmPreplyHomepageOnPage(page, { homepageUrl });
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
