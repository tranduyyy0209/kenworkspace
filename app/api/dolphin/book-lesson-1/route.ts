import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { chromium } from "playwright-core";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import {
  attachDolphinBrowserProfile,
  authenticateDolphinLocalApi,
  materializeDolphinBrowserProfile,
  stopDolphinBrowserProfileLoose,
} from "@/lib/dolphin/local-api-start-profile";
import { listDolphinProfilesWithPreplyTutorTag } from "@/lib/dolphin/resolve-dolphin-tutor-profile";
import {
  acquirePreplyCheckoutPage,
  acquireTutorPublicProfilePage,
} from "@/lib/dolphin/preply-automation-page";
import { bookPreplyTrialLesson } from "@/lib/dolphin/preply-book-trial";
import { fillPreplyCheckoutCard } from "@/lib/dolphin/preply-checkout-card";
import { makeTutorProfileVisibleOnDescriptions } from "@/lib/dolphin/preply-tutor-make-profile-visible";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const maxDuration = 300;
export const runtime = "nodejs";

const bodySchema = z.object({
  tutorProfileId: z.string().trim().min(1).max(64),
  buffProfileId: z.string().trim().min(1).max(64),
  cardNumber: z.string().trim().min(1),
  cardExpiryDate: z.string().trim().min(1),
  cardCvv: z.string().trim().min(1),
});

type Ok = { ok: true; tutorProfileId: string; buffProfileId: string };
type Err = { ok: false; reason: string };

function isDolphinCdpStuckError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /already running but automation/i.test(msg);
}

async function attachDolphinProfile(
  profileId: string,
  log: (...args: unknown[]) => void,
  label: string,
  opts?: { profileAlreadyOpen?: boolean },
) {
  await materializeDolphinBrowserProfile(profileId);
  const profileAlreadyOpen = opts?.profileAlreadyOpen ?? false;
  try {
    const attached = await attachDolphinBrowserProfile(profileId, {
      profileAlreadyOpen,
    });
    log(
      `${label} attached`,
      profileId,
      attached.reusedRunningProfile ? "(reused)" : "(started)",
    );
    return attached;
  } catch (err) {
    if (!isDolphinCdpStuckError(err)) throw err;
    log(`${label} CDP stuck — stop once then retry`, profileId);
    await stopDolphinBrowserProfileLoose(profileId);
    await new Promise<void>((r) => setTimeout(r, 1_200));
    const attached = await attachDolphinBrowserProfile(profileId, {});
    log(`${label} attached after stop`, profileId);
    return attached;
  }
}

/** Phase 1 — tutor must be visible before buff can book. */
async function openTutorAndMakeVisible(
  profileId: string,
  log: (...args: unknown[]) => void,
): Promise<void> {
  const attached = await attachDolphinProfile(profileId, log, "tutor");
  const browser = await chromium.connectOverCDP(attached.wsEndpoint);
  try {
    const context = browser.contexts()[0] ?? (await browser.newContext());
    const page =
      context.pages().find((p) => !p.isClosed()) ??
      (await context.newPage());
    const result = await makeTutorProfileVisibleOnDescriptions(page, log, "en", {
      pace: "fast",
    });
    if (!result.madeVisible) {
      throw new Error(
        "Tutor profile still hidden — open Preply home, click Make visible (eye), then retry.",
      );
    }
    log("Phase 1 done — tutor profile visible", profileId);
  } finally {
    // connectOverCDP: never browser.close()
  }
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json(
      { ok: false, reason: "Sign in required." } satisfies Err,
      { status: 401 },
    );
  }
  if (!userHasPreplyFeatureAccess(user.username)) {
    return NextResponse.json(
      { ok: false, reason: "This tool is not available for your account." } satisfies Err,
      { status: 403 },
    );
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return NextResponse.json(
      { ok: false, reason: "Invalid request body." } satisfies Err,
      { status: 400 },
    );
  }

  const { tutorProfileId, buffProfileId, cardNumber, cardExpiryDate, cardCvv } =
    body;
  const log = (...args: unknown[]) => console.log("[book-lesson-1]", ...args);

  try {
    assertDolphinAutomationHostAllowed();
    await authenticateDolphinLocalApi();

    const tutors = await listDolphinProfilesWithPreplyTutorTag();
    const tutorRow = tutors.find((t) => t.row.id === tutorProfileId);
    if (!tutorRow?.tutorPublicUrl?.trim()) {
      return NextResponse.json(
        {
          ok: false,
          reason: "Tutor profile not found or missing Preply tutor URL.",
        } satisfies Err,
        { status: 400 },
      );
    }
    const tutorPublicUrl = tutorRow.tutorPublicUrl.trim();

    log("Phase 1 — tutor Make visible", { tutorProfileId });
    await openTutorAndMakeVisible(tutorProfileId, log);

    log("Phase 2 — start buff profile", { buffProfileId });
    const buffAttached = await attachDolphinProfile(buffProfileId, log, "buff");
    const { wsEndpoint } = buffAttached;

    log("Phase 3 — buff books trial on tutor public profile", {
      buffProfileId,
      tutorPublicUrl,
    });

    const browser = await chromium.connectOverCDP(wsEndpoint);
    try {
      const context = browser.contexts()[0] ?? (await browser.newContext());

      const bookPage = await acquireTutorPublicProfilePage(
        context,
        tutorPublicUrl,
        log,
      );
      await bookPage.bringToFront().catch(() => {});

      const checkoutUrl = await bookPreplyTrialLesson(
        bookPage,
        tutorPublicUrl,
        log,
        { pace: "fast" },
      );

      if (!checkoutUrl && !/\/checkout\//i.test(bookPage.url())) {
        throw new Error(
          "Did not reach Preply checkout — check buff is logged in, tutor is visible, and has open timeslots.",
        );
      }

      const payPage = await acquirePreplyCheckoutPage(context, bookPage, log);
      await payPage.bringToFront().catch(() => {});

      log("Phase 4 — fill card + click Book lesson and pay");
      await fillPreplyCheckoutCard(
        payPage,
        {
          cardNumber,
          expiryDate: cardExpiryDate,
          cvv: cardCvv,
          pace: "fast",
          submitPayment: true,
        },
        log,
      );
      log("Phase 4 done — card filled and payment submitted");
    } finally {
      // Never browser.close() or page.close() — Dolphin tabs must stay open.
    }

    return NextResponse.json({
      ok: true,
      tutorProfileId,
      buffProfileId,
    } satisfies Ok);
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Book lesson 1 failed.";
    log("error", reason);
    return NextResponse.json({ ok: false, reason } satisfies Err, { status: 500 });
  }
}
