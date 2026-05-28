import { NextResponse } from "next/server";
import { z } from "zod";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import {
  defaultPreplyLessonStartUrl,
  defaultPreplyMessagesUrl,
} from "@/lib/dolphin/preply-lesson-entry-chat-tabs";
import {
  PREPLY_HELLO_AUTOMATION_MAX_CHARS,
  normalizeMessageForPreplyComposer,
} from "@/lib/dolphin/preply-hello-composer-shared";
import { runPreplyInLessonPairedInterleaved } from "@/lib/dolphin/preply-recent-hello-automation";
import {
  authenticateDolphinLocalApi,
  materializeDolphinBrowserProfile,
  startDolphinBrowserProfilePair,
  startDolphinBrowserProfilePairSequential,
  stopDolphinBrowserProfileLoose,
} from "@/lib/dolphin/local-api-start-profile";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const maxDuration = 600;
export const runtime = "nodejs";

const timelineBubbleSchema = z.object({
  role: z.enum(["teacher", "student"]),
  atSec: z.number().nonnegative(),
  text: z.string().min(1).max(12_000),
});

const bodySchema = z.object({
  tutorProfileId: z.string().trim().min(1).max(64),
  studentProfileId: z.string().trim().min(1).max(64),
  preplyLocale: z.string().length(2).optional(),
  preplyHelloTypingTypoSim: z.boolean().optional(),
  preplyHelloTypingPasteSim: z.boolean().optional(),
  preplyInLessonTimeline: z.array(timelineBubbleSchema).min(1).max(96),
  preplyLessonDurationSec: z.number().int().min(60).max(12_000),
  preplyLessonTimelineAnchorMs: z.number().int(),
  /** Tutor (or both) may already be running — do not stop profiles before start. */
  staggeredProfileOpens: z.boolean().optional(),
  /** Client already opened both profiles via Local API — run automation only. */
  profilesAlreadyRunning: z.boolean().optional(),
  tutorWsEndpoint: z.string().min(1).optional(),
  studentWsEndpoint: z.string().min(1).optional(),
}).refine(
  (data) =>
    !data.profilesAlreadyRunning ||
    (Boolean(data.tutorWsEndpoint) && Boolean(data.studentWsEndpoint)),
  {
    message:
      "profilesAlreadyRunning requires tutorWsEndpoint and studentWsEndpoint.",
  },
);

type Ok = {
  ok: true;
  tutorProfileId: string;
  studentProfileId: string;
  tutorWsEndpoint: string;
  studentWsEndpoint: string;
  cdpReleasedAfterAutomation: true;
};
type Err = { ok: false; reason: string };

export async function POST(req: Request) {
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

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, reason: "Invalid JSON body." } satisfies Err,
      { status: 400 },
    );
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, reason: "Invalid request payload." } satisfies Err,
      { status: 400 },
    );
  }
  const {
    tutorProfileId,
    studentProfileId,
    preplyLocale,
    preplyHelloTypingTypoSim,
    preplyHelloTypingPasteSim,
    preplyInLessonTimeline,
    preplyLessonDurationSec,
    preplyLessonTimelineAnchorMs,
  } = parsed.data;

  if (tutorProfileId === studentProfileId) {
    return NextResponse.json(
      {
        ok: false,
        reason: "Tutor and student must use two different Dolphin profile ids.",
      } satisfies Err,
      { status: 400 },
    );
  }

  for (const row of preplyInLessonTimeline) {
    const len = normalizeMessageForPreplyComposer(row.text).length;
    if (len > PREPLY_HELLO_AUTOMATION_MAX_CHARS) {
      return NextResponse.json(
        {
          ok: false,
          reason: `In-lesson message too long for automation (${len} > ${PREPLY_HELLO_AUTOMATION_MAX_CHARS}).`,
        } satisfies Err,
        { status: 400 },
      );
    }
  }

  const lo = (preplyLocale ?? "en").replace(/[^a-z]/gi, "").slice(0, 2).toLowerCase();
  const locale = lo.length === 2 ? lo : "en";
  const messagesUrl = defaultPreplyMessagesUrl(locale);
  const tutorStartUrl = defaultPreplyLessonStartUrl("tutor", locale);
  const studentStartUrl = defaultPreplyLessonStartUrl("student", locale);

  const typoResolved =
    preplyHelloTypingTypoSim !== undefined
      ? Boolean(preplyHelloTypingTypoSim)
      : false;
  const pasteResolved =
    preplyHelloTypingPasteSim !== undefined
      ? Boolean(preplyHelloTypingPasteSim)
      : false;

  try {
    assertDolphinAutomationHostAllowed();
    await authenticateDolphinLocalApi();

    await Promise.all([
      materializeDolphinBrowserProfile(tutorProfileId),
      materializeDolphinBrowserProfile(studentProfileId),
    ]);

    const { tutorWsEndpoint, studentWsEndpoint } = parsed.data
      .profilesAlreadyRunning
      ? {
          tutorWsEndpoint: parsed.data.tutorWsEndpoint!,
          studentWsEndpoint: parsed.data.studentWsEndpoint!,
        }
      : parsed.data.staggeredProfileOpens
        ? await startDolphinBrowserProfilePairSequential({
            tutorProfileId,
            studentProfileId,
          })
        : await startDolphinBrowserProfilePair({
            tutorProfileId,
            studentProfileId,
          });

    try {
      await runPreplyInLessonPairedInterleaved({
        tutorWsEndpoint,
        studentWsEndpoint,
        tutorProfileId,
        studentProfileId,
        tutorStartUrl,
        studentStartUrl,
        messagesUrl,
        anchorEpochMs: preplyLessonTimelineAnchorMs,
        durationSec: preplyLessonDurationSec,
        timeline: preplyInLessonTimeline,
        typing: {
          simulateTypoCorrections: typoResolved,
          simulatePasteLikeBurst: pasteResolved,
        },
      });
    } catch (automationErr) {
      if (
        !parsed.data.profilesAlreadyRunning &&
        !parsed.data.staggeredProfileOpens
      ) {
        await Promise.all([
          stopDolphinBrowserProfileLoose(tutorProfileId),
          stopDolphinBrowserProfileLoose(studentProfileId),
        ]);
      }
      throw automationErr;
    }

    return NextResponse.json({
      ok: true,
      tutorProfileId,
      studentProfileId,
      tutorWsEndpoint,
      studentWsEndpoint,
      /** Playwright disconnects after automation; do not treat ws URLs as live CDP handles. */
      cdpReleasedAfterAutomation: true,
    } satisfies Ok);
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, reason } satisfies Err, {
      status: 502,
    });
  }
}
