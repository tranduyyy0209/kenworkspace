import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { chromium } from "playwright-core";
import { DOLPHIN_WARM_PROFILE_URLS_MAX } from "@/lib/dolphin/constants";
import {
  randomChance,
  randomPauseMs,
} from "@/lib/dolphin/human-random";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import { dwellReadPage } from "@/lib/dolphin/playwright-human-macro";
import {
  authenticateDolphinLocalApi,
  materializeDolphinBrowserProfile,
  startDolphinBrowserProfile,
} from "@/lib/dolphin/local-api-start-profile";
import { wiggleMouseHuman } from "@/lib/dolphin/playwright-human-typing";

/** Long runs: many URLs × long dwells (local / self-hosted). */
export const maxDuration = 300;
export const runtime = "nodejs";

const bodySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
  urls: z
    .array(z.string().url())
    .max(DOLPHIN_WARM_PROFILE_URLS_MAX)
    .optional(),
});

type Ok = { ok: true; profileId: string };
type Err = { ok: false; profileId: string; reason: string };

function shuffleInPlace<T>(arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = t;
  }
}

const DEFAULT_WARM_URLS = [
  "https://www.google.com/",
  "https://preply.com/en/",
] as const;

function isPreplyUrl(url: string): boolean {
  try {
    return new URL(url).hostname.replace(/^www\./, "").endsWith("preply.com");
  } catch {
    return false;
  }
}

function isGoogleUrl(url: string): boolean {
  try {
    const h = new URL(url).hostname.replace(/^www\./, "");
    return h === "google.com" || h.endsWith(".google.com");
  } catch {
    return false;
  }
}

/** Bias toward heavier dwell on Preply; still varied on Google. */
function dwellWeightForUrl(url: string): "light" | "medium" | "heavy" {
  if (isPreplyUrl(url)) {
    const r = Math.random();
    if (r < 0.72) return "heavy";
    if (r < 0.94) return "medium";
    return "light";
  }
  if (isGoogleUrl(url)) {
    const r = Math.random();
    if (r < 0.42) return "heavy";
    if (r < 0.82) return "medium";
    return "light";
  }
  const r = Math.random();
  if (r < 0.55) return "medium";
  if (r < 0.88) return "heavy";
  return "light";
}

/**
 * Slow, high-contact warm: stable order when the client sends URLs (keeps
 * Google → ref → search); longer settles; frequent scroll + mouse; optional
 * second dwell on Preply; occasional revisit tab.
 */
async function warmSession(
  wsEndpoint: string,
  urls: string[],
  hadExplicitUrls: boolean,
): Promise<void> {
  const visit =
    urls.length > 0
      ? urls.slice(0, DOLPHIN_WARM_PROFILE_URLS_MAX)
      : [...DEFAULT_WARM_URLS];
  if (visit.length === 0) return;
  // Only shuffle the tiny default pair — explicit lists keep intentional order.
  if (!hadExplicitUrls && visit.length >= 2 && Math.random() < 0.18) {
    shuffleInPlace(visit);
  }

  const browser = await chromium.connectOverCDP(wsEndpoint);
  try {
    const context = browser.contexts()[0] ?? (await browser.newContext());
    const page = await context.newPage();
    page.setDefaultTimeout(92_000);

    for (let i = 0; i < visit.length; i++) {
      const url = visit[i]!;
      await page
        .goto(url, { waitUntil: "domcontentloaded", timeout: 88_000 })
        .catch(() => {});
      await page.waitForLoadState("load", { timeout: 14_000 }).catch(() => {});
      await page.waitForTimeout(randomPauseMs(1_200, 5_800));

      if (randomChance(0.9, 0.98)) {
        await dwellReadPage(page, { weight: dwellWeightForUrl(url) }).catch(
          () => {},
        );
      }
      if (isPreplyUrl(url) && randomChance(0.48, 0.78)) {
        await dwellReadPage(page, {
          weight: Math.random() < 0.55 ? "medium" : "light",
        }).catch(() => {});
      }
      if (randomChance(0.82, 0.96)) {
        await wiggleMouseHuman(page).catch(() => {});
      }
      await page.waitForTimeout(randomPauseMs(520, 4_800));

      if (randomChance(0.22, 0.48)) {
        await wiggleMouseHuman(page).catch(() => {});
        await page.waitForTimeout(randomPauseMs(380, 2_400));
      }

      if (
        i === visit.length - 1 &&
        visit.length >= 2 &&
        randomChance(0.48, 0.78)
      ) {
        const pick = visit[Math.floor(Math.random() * visit.length)]!;
        const tab = await context.newPage();
        tab.setDefaultTimeout(88_000);
        await tab
          .goto(pick, { waitUntil: "domcontentloaded", timeout: 82_000 })
          .catch(() => {});
        await tab.waitForLoadState("load", { timeout: 12_000 }).catch(() => {});
        await tab.waitForTimeout(randomPauseMs(700, 3_200));
        await dwellReadPage(tab, {
          weight: isPreplyUrl(pick) ? "medium" : "light",
        }).catch(() => {});
        if (randomChance(0.55, 0.88)) {
          await wiggleMouseHuman(tab).catch(() => {});
        }
        await tab.waitForTimeout(randomPauseMs(420, 3_600));
        await tab.close().catch(() => {});
      }
    }

    await page.waitForTimeout(randomPauseMs(400, 2_800));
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
  const { profileId, urls } = parsed.data;
  const raw = urls ?? [];
  const hadExplicit = raw.length > 0;
  const list = hadExplicit
    ? raw.slice(0, DOLPHIN_WARM_PROFILE_URLS_MAX)
    : [];

  try {
    assertDolphinAutomationHostAllowed();
    await authenticateDolphinLocalApi();
    await materializeDolphinBrowserProfile(profileId);
    const { wsEndpoint } = await startDolphinBrowserProfile(profileId);
    await warmSession(wsEndpoint, list, hadExplicit);
    return NextResponse.json({
      ok: true,
      profileId,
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
