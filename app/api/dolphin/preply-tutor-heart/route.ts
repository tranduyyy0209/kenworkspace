import { NextResponse } from "next/server";
import { z } from "zod";
import { chromium } from "playwright-core";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import {
  attachDolphinBrowserProfile,
  authenticateDolphinLocalApi,
  materializeDolphinBrowserProfile,
} from "@/lib/dolphin/local-api-start-profile";
import { saveTutorHeartOnPublicProfilePage } from "@/lib/dolphin/preply-catalog-save-tutors";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";
export const maxDuration = 180;

const bodySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
  tutorPublicUrl: z.string().url(),
  knownWsEndpoint: z.string().min(1).optional(),
  profileAlreadyOpen: z.boolean().optional().default(false),
});

type Ok = { ok: true; profileId: string; saved: boolean; reusedRunningProfile?: boolean; recoveredZombieProfile?: boolean };
type Err = { ok: false; profileId: string; reason: string };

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
      { ok: false, profileId: "", reason: "Invalid request body." } satisfies Err,
      { status: 400 },
    );
  }

  const { profileId, tutorPublicUrl, knownWsEndpoint, profileAlreadyOpen } = parsed.data;

  try {
    assertDolphinAutomationHostAllowed();
    await authenticateDolphinLocalApi();
    await materializeDolphinBrowserProfile(profileId);
    const { wsEndpoint, reusedRunningProfile, recoveredZombieProfile } =
      await attachDolphinBrowserProfile(profileId, {
        knownWsEndpoint,
        profileAlreadyOpen,
      });

    const browser = await chromium.connectOverCDP(wsEndpoint);
    try {
      const context = browser.contexts()[0] ?? (await browser.newContext());
      // Never reuse the classroom/home tab — student must stay in lesson chat.
      const tutorTab = await context.newPage();
      tutorTab.setDefaultTimeout(45_000);
      try {
        await tutorTab.goto(tutorPublicUrl, {
          waitUntil: "domcontentloaded",
          timeout: 92_000,
        });
        const log = (...args: unknown[]) => console.log("[preply-heart]", ...args);
        const result = await saveTutorHeartOnPublicProfilePage(tutorTab, log);
        return NextResponse.json({
          ok: true,
          profileId,
          saved: result.saved,
          ...(reusedRunningProfile ? { reusedRunningProfile: true as const } : {}),
          ...(recoveredZombieProfile ? { recoveredZombieProfile: true as const } : {}),
        } satisfies Ok);
      } finally {
        await tutorTab.close().catch(() => {});
      }
    } finally {
      await browser.close().catch(() => {});
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, profileId, reason } satisfies Err);
  }
}

