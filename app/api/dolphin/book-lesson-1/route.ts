import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  runBookLesson1BookTrial,
  runBookLesson1Pay,
  runBookLesson1TutorVisible,
  type BookLesson1Step,
} from "@/lib/dolphin/book-lesson-1-phases";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import { authenticateDolphinLocalApi } from "@/lib/dolphin/local-api-start-profile";
import { listDolphinProfilesWithPreplyTutorTag } from "@/lib/dolphin/resolve-dolphin-tutor-profile";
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
  /** Run one phase only (client chains 3 calls for live progress). */
  step: z.enum(["tutor-visible", "book-trial", "pay", "all"]).optional(),
  skipTutorVisible: z.boolean().optional(),
});

type Ok = {
  ok: true;
  tutorProfileId: string;
  buffProfileId: string;
  step?: BookLesson1Step | "all";
};
type Err = { ok: false; reason: string };

async function resolveTutorPublicUrl(
  tutorProfileId: string,
): Promise<string | null> {
  const tutors = await listDolphinProfilesWithPreplyTutorTag();
  const tutorRow = tutors.find((t) => t.row.id === tutorProfileId);
  return tutorRow?.tutorPublicUrl?.trim() || null;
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

  const {
    tutorProfileId,
    buffProfileId,
    cardNumber,
    cardExpiryDate,
    cardCvv,
    skipTutorVisible = false,
  } = body;
  const step = body.step ?? "all";
  const log = (...args: unknown[]) => console.log("[book-lesson-1]", ...args);

  try {
    assertDolphinAutomationHostAllowed();
    await authenticateDolphinLocalApi();

    const tutorPublicUrl = await resolveTutorPublicUrl(tutorProfileId);
    if (!tutorPublicUrl) {
      return NextResponse.json(
        {
          ok: false,
          reason: "Tutor profile not found or missing Preply tutor URL.",
        } satisfies Err,
        { status: 400 },
      );
    }

    const runTutorVisible =
      (step === "all" || step === "tutor-visible") && !skipTutorVisible;
    const runBookTrial = step === "all" || step === "book-trial";
    const runPay = step === "all" || step === "pay";

    if (runTutorVisible) {
      log("Phase tutor-visible", { tutorProfileId });
      await runBookLesson1TutorVisible(tutorProfileId, log);
    } else if (step === "tutor-visible") {
      log("Phase tutor-visible skipped (skipTutorVisible)");
    }

    if (runBookTrial) {
      log("Phase book-trial", { buffProfileId, tutorPublicUrl });
      await runBookLesson1BookTrial(buffProfileId, tutorPublicUrl, log);
    }

    if (runPay) {
      log("Phase pay", { buffProfileId });
      await runBookLesson1Pay(
        buffProfileId,
        { cardNumber, cardExpiryDate, cardCvv },
        log,
      );
    }

    return NextResponse.json({
      ok: true,
      tutorProfileId,
      buffProfileId,
      step,
    } satisfies Ok);
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Book lesson 1 failed.";
    log("error", reason);
    return NextResponse.json({ ok: false, reason } satisfies Err, { status: 500 });
  }
}
