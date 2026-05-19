import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { chromium } from "playwright-core";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import {
  attachDolphinBrowserProfile,
  authenticateDolphinLocalApi,
  materializeDolphinBrowserProfile,
} from "@/lib/dolphin/local-api-start-profile";
import {
  isPreplyOnlineTutorCatalogUrl,
  runPreplyCatalogHeartsAndMessages,
} from "@/lib/dolphin/preply-catalog-save-tutors";
import { PREPLY_HELLO_AUTOMATION_MAX_CHARS } from "@/lib/dolphin/preply-hello-composer-shared";

export const maxDuration = 300;
export const runtime = "nodejs";

const bodySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
  catalogUrl: z.string().url(),
  message: z.string().trim().min(1).max(PREPLY_HELLO_AUTOMATION_MAX_CHARS),
  knownWsEndpoint: z.string().min(1).optional(),
});

type Ok = {
  ok: true;
  profileId: string;
  wsEndpoint: string;
  saved: number;
  messagesSent: number;
  targetHearts: number;
  targetMessages: number;
  reusedRunningProfile?: boolean;
  recoveredZombieProfile?: boolean;
};
type Err = { ok: false; profileId: string; reason: string };

async function runCatalogOutreach(
  wsEndpoint: string,
  catalogUrl: string,
  message: string,
): Promise<Omit<Ok, "ok" | "profileId" | "wsEndpoint">> {
  const browser = await chromium.connectOverCDP(wsEndpoint);
  try {
    const context = browser.contexts()[0] ?? (await browser.newContext());
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);

    const log = (...args: unknown[]) => {
      console.info("[preply-catalog-outreach]", ...args);
    };

    await page
      .goto(catalogUrl, { waitUntil: "domcontentloaded", timeout: 60_000 })
      .catch(() => {});
    if (!isPreplyOnlineTutorCatalogUrl(page.url())) {
      throw new Error(`Not on Preply tutor catalog (url=${page.url()})`);
    }

    const result = await runPreplyCatalogHeartsAndMessages(page, log, {
      messageText: message,
    });
    return {
      saved: result.saved,
      messagesSent: result.messagesSent,
      targetHearts: result.targetHearts,
      targetMessages: result.targetMessages,
    };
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
  const { profileId, catalogUrl, message, knownWsEndpoint } = parsed.data;

  if (!isPreplyOnlineTutorCatalogUrl(catalogUrl)) {
    return NextResponse.json(
      {
        ok: false,
        profileId,
        reason: "catalog_url_not_preply_online_tutors",
      } satisfies Err,
      { status: 400 },
    );
  }

  try {
    assertDolphinAutomationHostAllowed();
    await authenticateDolphinLocalApi();
    await materializeDolphinBrowserProfile(profileId);
    const { wsEndpoint, reusedRunningProfile, recoveredZombieProfile } =
      await attachDolphinBrowserProfile(profileId, { knownWsEndpoint });
    const outreach = await runCatalogOutreach(wsEndpoint, catalogUrl, message);
    return NextResponse.json({
      ok: true,
      profileId,
      wsEndpoint,
      ...outreach,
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
