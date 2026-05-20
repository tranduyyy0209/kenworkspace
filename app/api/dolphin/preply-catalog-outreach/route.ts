import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { chromium } from "playwright-core";
import { SUBJECT_VALUES } from "@/lib/preply-chat-scenario";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import {
  attachDolphinBrowserProfile,
  authenticateDolphinLocalApi,
  materializeDolphinBrowserProfile,
} from "@/lib/dolphin/local-api-start-profile";
import {
  auditCatalogSendTargets,
  isPreplyOnlineTutorCatalogUrl,
  runPreplyCatalogHeartsAndMessages,
  type CatalogSendTargetAudit,
} from "@/lib/dolphin/preply-catalog-save-tutors";
import { PREPLY_HELLO_AUTOMATION_MAX_CHARS } from "@/lib/dolphin/preply-hello-composer-shared";
import {
  catalogUrlMatchesSubject,
  preplyCatalogOutreachUrl,
} from "@/lib/dolphin/preply-tutor-urls";

export const maxDuration = 300;
export const runtime = "nodejs";

const subjectSchema = z.enum(SUBJECT_VALUES);

const bodySchema = z
  .object({
    profileId: z.string().trim().min(1).max(64),
    /** Build `…/online/{slug}-tutors?priceRange=…&cf=1` from subject (all 14 subjects). */
    subject: subjectSchema,
    preplyLocale: z.string().trim().min(2).max(5).optional(),
    /** Optional override; must match `subject` slug when set. */
    catalogUrl: z.string().url().optional(),
    message: z
      .string()
      .trim()
      .max(PREPLY_HELLO_AUTOMATION_MAX_CHARS)
      .optional(),
    knownWsEndpoint: z.string().min(1).optional(),
    dryRun: z.boolean().optional(),
  })
  .refine(
    (d) => d.dryRun === true || Boolean(d.message?.trim().length),
    { message: "message required unless dryRun is true" },
  );

type Ok = {
  ok: true;
  profileId: string;
  wsEndpoint: string;
  catalogUrl?: string;
  subject?: (typeof SUBJECT_VALUES)[number];
  saved?: number;
  messagesSent?: number;
  targetHearts?: number;
  targetMessages?: number;
  messagedTutorKeys?: string[];
  dryRun?: boolean;
  audit?: CatalogSendTargetAudit[];
  reusedRunningProfile?: boolean;
  recoveredZombieProfile?: boolean;
};
type Err = { ok: false; profileId: string; reason: string };

async function runCatalogDryRun(
  wsEndpoint: string,
  catalogUrl: string,
): Promise<CatalogSendTargetAudit[]> {
  const browser = await chromium.connectOverCDP(wsEndpoint);
  try {
    const context = browser.contexts()[0] ?? (await browser.newContext());
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    await page
      .goto(catalogUrl, { waitUntil: "domcontentloaded", timeout: 60_000 })
      .catch(() => {});
    if (!isPreplyOnlineTutorCatalogUrl(page.url())) {
      throw new Error(`Not on Preply tutor catalog (url=${page.url()})`);
    }
    return auditCatalogSendTargets(page);
  } finally {
    await browser.close().catch(() => {});
  }
}

async function runCatalogOutreach(
  wsEndpoint: string,
  catalogUrl: string,
  message: string,
): Promise<
  Pick<
    Ok,
    "saved" | "messagesSent" | "targetHearts" | "targetMessages" | "messagedTutorKeys"
  >
> {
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
      messagedTutorKeys: result.messagedTutorKeys,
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
  const { profileId, subject, message, knownWsEndpoint, dryRun } = parsed.data;
  const preplyLocale =
    parsed.data.preplyLocale?.trim().toLowerCase() === "vi" ? "vi" : "en";
  const catalogUrl =
    parsed.data.catalogUrl?.trim() ||
    preplyCatalogOutreachUrl(preplyLocale, subject);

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

  if (
    parsed.data.catalogUrl?.trim() &&
    !catalogUrlMatchesSubject(catalogUrl, subject)
  ) {
    return NextResponse.json(
      {
        ok: false,
        profileId,
        reason: "catalog_url_subject_mismatch",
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
    if (dryRun) {
      const audit = await runCatalogDryRun(wsEndpoint, catalogUrl);
      return NextResponse.json({
        ok: true,
        profileId,
        wsEndpoint,
        catalogUrl,
        subject,
        dryRun: true,
        audit,
        ...(reusedRunningProfile ? { reusedRunningProfile: true } : {}),
        ...(recoveredZombieProfile ? { recoveredZombieProfile: true } : {}),
      } satisfies Ok);
    }

    const outreach = await runCatalogOutreach(
      wsEndpoint,
      catalogUrl,
      message!.trim(),
    );
    return NextResponse.json({
      ok: true,
      profileId,
      wsEndpoint,
      catalogUrl,
      subject,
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
