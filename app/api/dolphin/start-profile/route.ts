import { NextResponse } from "next/server";
import { z } from "zod";
import { chromium } from "playwright-core";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import { makeTutorProfileVisibleOnDescriptions } from "@/lib/dolphin/preply-tutor-make-profile-visible";
import {
  defaultPreplyMessagesUrl,
  runPreplyEnterClassroomOnly,
  runPreplyLessonTabRefreshOnly,
  runPreplyLessonTabsAndOptionalHello,
} from "@/lib/dolphin/preply-lesson-entry-chat-tabs";
import { runPreplyRecentThreadHello } from "@/lib/dolphin/preply-recent-hello-automation";
import {
  attachDolphinBrowserProfile,
  authenticateDolphinLocalApi,
  isDolphinCdpStuckError,
  materializeDolphinBrowserProfile,
  stopDolphinBrowserProfileLoose,
} from "@/lib/dolphin/local-api-start-profile";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

/**
 * Open profile: pre-trial path is Messages + hello only (`runPreplyRecentThreadHello`).
 * Preply lesson chats passes `preplyLessonEntryRole` for home → classroom (in-lesson chat).
 * Lesson chats: tutor + student open together; home tab warmup then Join lesson.
 */
export const maxDuration = 300;
export const runtime = "nodejs";

const bodySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
  /** Open Dolphin window only (no Preply automation). Used to stagger tutor/student opens. */
  browserOnly: z.boolean().optional().default(false),
  /** When true: Preply Messages → recent thread (with jitter) → type message → Enter. */
  openRecentPreplyHello: z.boolean().optional().default(false),
  /** Override default "Hello" (pre-trial pool messages can be long). */
  preplyHelloMessage: z.string().trim().min(1).max(12_000).optional(),
  /** Low-risk adjacent-key mistype + immediate backspace during typing. */
  preplyHelloTypingTypoSim: z.boolean().optional(),
  /** Fast burst mid-string to mimic paste + occasional micro-fix (no OS clipboard). */
  preplyHelloTypingPasteSim: z.boolean().optional(),
  /**
   * When set: Preply home → Join lesson / Enter classroom (×2) → in-classroom chat.
   * Optional hello / in-lesson bubbles when `openRecentPreplyHello` is true.
   */
  preplyLessonEntryRole: z.enum(["tutor", "student"]).optional(),
  /** Home tab only (new tab on `…/{locale}/home`) — no Join lesson yet. */
  preplyLessonHomeWarmup: z.boolean().optional().default(false),
  /** Override default `…/{locale}/home` (tutor + student). */
  preplyLessonEntryStartUrl: z.string().url().optional(),
  /** Two-letter locale for default URLs (`en`, `vi`, …). */
  preplyLocale: z.string().length(2).optional(),
  preplyMessagesUrl: z.string().url().optional(),
  preplyInLessonBubbles: z
    .array(
      z.object({
        atSec: z.number().nonnegative(),
        text: z.string().min(1).max(12_000),
      }),
    )
    .max(64)
    .optional(),
  preplyLessonDurationSec: z.number().int().min(60).max(12_000).optional(),
  preplyLessonTimelineAnchorMs: z.number().int().optional(),
  /** Cached CDP URL from a prior run in this browser (when Dolphin profile is already open). */
  knownWsEndpoint: z.string().min(1).optional(),
  /** Re-open Preply tabs / send hello even when reusing a running profile (default: skip duplicates). */
  forcePreplyAutomation: z.boolean().optional().default(false),
  /** Dolphin window already open — attach CDP only, do not call Local API /start again. */
  profileAlreadyOpen: z.boolean().optional().default(false),
  /**
   * Launch Dolphin pretrial: attach to an already-open profile and send Messages hello only
   * (no Dolphin /start relaunch, no lesson tabs).
   */
  messagesOnly: z.boolean().optional().default(false),
  /** Bulk create step 1: tutor `…/tutor/descriptions` → Make visible only (no Messages/lesson). */
  preplyTutorMakeVisibleOnly: z.boolean().optional().default(false),
  /** Lesson chats: lobby Enter classroom / home Join only — no chat bubbles. */
  preplyEnterClassroomOnly: z.boolean().optional().default(false),
});

type Ok = {
  ok: true;
  profileId: string;
  wsEndpoint: string;
  browserOnly?: boolean;
  preplyHelloSent?: boolean;
  preplyLessonTabsOpened?: boolean;
  /** Profile was already running — connected to existing browser. */
  reusedRunningProfile?: boolean;
  /** Running state was stale — auto stop + relaunch once. */
  recoveredZombieProfile?: boolean;
  preplyTutorMadeVisible?: boolean;
};
type Err = {
  ok: false;
  profileId: string;
  reason: string;
  code?: "preply_login_required";
  preplyUrl?: string;
};

async function detectPreplyLoginPageUrl(
  wsEndpoint: string,
): Promise<string | null> {
  try {
    const browser = await chromium.connectOverCDP(wsEndpoint);
    try {
      const context = browser.contexts()[0] ?? (await browser.newContext());
      const pages = context.pages().filter((p) => !p.isClosed());
      const anyPreply = pages.find((p) => /preply\.com/i.test(p.url()));
      const url = anyPreply?.url();
      if (url && /\/login\b|\/auth\b/i.test(url)) {
        return url;
      }
      return null;
    } finally {
      // connectOverCDP: never browser.close() — shuts down the Dolphin profile window.
    }
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  let profileIdForErr = "";
  try {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json(
      { ok: false, profileId: "", reason: "Sign in required." } satisfies Err,
      { status: 401 },
    );
  }
  if (!userHasPreplyFeatureAccess(user.username)) {
    return NextResponse.json(
      {
        ok: false,
        profileId: "",
        reason: "This tool is not available for your account.",
      } satisfies Err,
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, profileId: "", reason: "Invalid JSON body." } satisfies Err,
      { status: 400 },
    );
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, profileId: "", reason: "Invalid profile id." } satisfies Err,
      { status: 400 },
    );
  }
  const {
    profileId,
    browserOnly,
    openRecentPreplyHello,
    preplyHelloMessage,
    preplyHelloTypingTypoSim,
    preplyHelloTypingPasteSim,
    preplyLessonEntryRole,
    preplyLessonHomeWarmup,
    preplyLessonEntryStartUrl,
    preplyLocale,
    preplyMessagesUrl,
    preplyInLessonBubbles,
    preplyLessonDurationSec,
    preplyLessonTimelineAnchorMs,
    knownWsEndpoint,
    forcePreplyAutomation,
    profileAlreadyOpen,
    messagesOnly,
    preplyTutorMakeVisibleOnly,
    preplyEnterClassroomOnly,
  } = parsed.data;
  profileIdForErr = profileId;

  const typoResolved =
    preplyHelloTypingTypoSim !== undefined
      ? Boolean(preplyHelloTypingTypoSim)
      : true;
  const pasteResolved =
    preplyHelloTypingPasteSim !== undefined
      ? Boolean(preplyHelloTypingPasteSim)
      : true;

  let wsEndpoint: string | null = null;
  try {
    assertDolphinAutomationHostAllowed();
    await authenticateDolphinLocalApi();
    await materializeDolphinBrowserProfile(profileId);
    let attached;
    try {
      attached = await attachDolphinBrowserProfile(profileId, {
        knownWsEndpoint,
        profileAlreadyOpen: profileAlreadyOpen && Boolean(knownWsEndpoint),
        fastAttach: true,
      });
    } catch (err) {
      if (!isDolphinCdpStuckError(err)) throw err;
      await stopDolphinBrowserProfileLoose(profileId);
      await new Promise<void>((r) => setTimeout(r, 1_200));
      attached = await attachDolphinBrowserProfile(profileId, {
        fastAttach: true,
      });
    }
    wsEndpoint = attached.wsEndpoint;
    const { reusedRunningProfile, recoveredZombieProfile } = attached;

    const profileFlags = {
      ...(reusedRunningProfile ? { reusedRunningProfile: true as const } : {}),
      ...(recoveredZombieProfile ? { recoveredZombieProfile: true as const } : {}),
    };

    if (preplyTutorMakeVisibleOnly) {
      const log = (...args: unknown[]) =>
        console.log("[start-profile tutor-visible]", ...args);
      const browser = await chromium.connectOverCDP(wsEndpoint);
      let madeVisible = false;
      try {
        const context = browser.contexts()[0] ?? (await browser.newContext());
        const page =
          context.pages().find((p) => !p.isClosed()) ??
          (await context.newPage());
        const result = await makeTutorProfileVisibleOnDescriptions(
          page,
          log,
          preplyLocale ?? "en",
        );
        madeVisible = result.madeVisible;
      } finally {
        // connectOverCDP: never browser.close() — shuts down the Dolphin profile window.
      }
      return NextResponse.json({
        ok: true,
        profileId,
        wsEndpoint,
        preplyTutorMadeVisible: madeVisible,
        ...profileFlags,
      } satisfies Ok);
    }

    if (browserOnly) {
      await runPreplyLessonTabRefreshOnly({
        wsEndpoint,
        locale: preplyLocale,
        lessonEntryStartUrl: preplyLessonEntryStartUrl,
      });
      return NextResponse.json({
        ok: true,
        profileId,
        wsEndpoint,
        browserOnly: true,
        ...profileFlags,
      } satisfies Ok);
    }

    if (preplyEnterClassroomOnly) {
      await runPreplyEnterClassroomOnly({
        wsEndpoint,
        locale: preplyLocale,
        lessonEntryStartUrl: preplyLessonEntryStartUrl,
        lessonEntryRole: preplyLessonEntryRole,
        dolphinProfileId: profileId,
      });
      return NextResponse.json({
        ok: true,
        profileId,
        wsEndpoint,
        preplyLessonTabsOpened: true,
        ...profileFlags,
      } satisfies Ok);
    }

    if (messagesOnly) {
      if (openRecentPreplyHello && !preplyLessonEntryRole) {
        const messagesUrl =
          preplyMessagesUrl?.trim() ||
          defaultPreplyMessagesUrl(preplyLocale ?? "en");
        await runPreplyRecentThreadHello({
          wsEndpoint,
          dolphinProfileId: profileId,
          message: preplyHelloMessage ?? "Hello",
          messagesUrl,
          typing: {
            simulateTypoCorrections: typoResolved,
            simulatePasteLikeBurst: pasteResolved,
          },
        });
        return NextResponse.json({
          ok: true,
          profileId,
          wsEndpoint,
          preplyHelloSent: true,
          ...profileFlags,
        } satisfies Ok);
      }
      return NextResponse.json({
        ok: true,
        profileId,
        wsEndpoint,
        ...profileFlags,
      } satisfies Ok);
    }

    const reuseAttachOnly =
      (reusedRunningProfile || recoveredZombieProfile || profileAlreadyOpen) &&
      !forcePreplyAutomation;

    const skipPreplyAutomation =
      reuseAttachOnly &&
      !openRecentPreplyHello &&
      !preplyLessonEntryRole &&
      !preplyLessonHomeWarmup &&
      (preplyInLessonBubbles?.length ?? 0) === 0;

    if (skipPreplyAutomation) {
      return NextResponse.json({
        ok: true,
        profileId,
        wsEndpoint,
        ...profileFlags,
      } satisfies Ok);
    }

    let preplyHelloSent = false;
    let preplyLessonTabsOpened = false;

    if (preplyLessonHomeWarmup) {
      await runPreplyLessonTabRefreshOnly({
        wsEndpoint,
        locale: preplyLocale,
        lessonEntryStartUrl: preplyLessonEntryStartUrl,
      });
      preplyLessonTabsOpened = true;
    } else if (preplyLessonEntryRole) {
      const useInLesson =
        (preplyInLessonBubbles?.length ?? 0) > 0 &&
        preplyLessonDurationSec != null &&
        preplyLessonTimelineAnchorMs != null;

      await runPreplyLessonTabsAndOptionalHello({
        wsEndpoint,
        dolphinProfileId: profileId,
        lessonEntryRole: preplyLessonEntryRole,
        lessonEntryStartUrl: preplyLessonEntryStartUrl,
        locale: preplyLocale,
        messagesUrl: preplyMessagesUrl,
        openHello: openRecentPreplyHello,
        message: preplyHelloMessage ?? "Hello",
        typing: {
          simulateTypoCorrections: typoResolved,
          simulatePasteLikeBurst: pasteResolved,
        },
        ...(useInLesson
          ? {
              preplyInLessonBubbles,
              preplyLessonDurationSec,
              preplyLessonTimelineAnchorMs,
            }
          : {}),
      });
      preplyLessonTabsOpened = true;
      preplyHelloSent = openRecentPreplyHello;
    } else if (openRecentPreplyHello) {
      const messagesUrl =
        preplyMessagesUrl?.trim() ||
        defaultPreplyMessagesUrl(preplyLocale ?? "en");
      await runPreplyRecentThreadHello({
        wsEndpoint,
        dolphinProfileId: profileId,
        message: preplyHelloMessage ?? "Hello",
        messagesUrl,
        typing: {
          simulateTypoCorrections: typoResolved,
          simulatePasteLikeBurst: pasteResolved,
        },
      });
      preplyHelloSent = true;
    }

    const loginPageUrl = await detectPreplyLoginPageUrl(wsEndpoint);
    if (loginPageUrl) {
      return NextResponse.json({
        ok: false,
        profileId,
        reason:
          "Preply login required — profile landed on the login page. Auto-login will retry from Dolphin Notes.",
        code: "preply_login_required" as const,
        preplyUrl: loginPageUrl,
      } satisfies Err);
    }

    return NextResponse.json({
      ok: true,
      profileId,
      wsEndpoint,
      ...(preplyHelloSent ? { preplyHelloSent: true } : {}),
      ...(preplyLessonTabsOpened ? { preplyLessonTabsOpened: true } : {}),
      ...profileFlags,
    } satisfies Ok);
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unknown error";
    const preplyUrl =
      wsEndpoint != null
        ? await detectPreplyLoginPageUrl(wsEndpoint)
        : null;
    const loginRequired = Boolean(preplyUrl);

    return NextResponse.json({
      ok: false,
      profileId,
      reason,
      ...(loginRequired ? { code: "preply_login_required" as const } : {}),
      ...(preplyUrl ? { preplyUrl } : {}),
    } satisfies Err);
  }
  } catch (fatal) {
    console.error("[start-profile] unhandled", fatal);
    const reason =
      fatal instanceof Error ? fatal.message : "Unexpected server error.";
    return NextResponse.json(
      {
        ok: false,
        profileId: profileIdForErr,
        reason,
      } satisfies Err,
      { status: 500 },
    );
  }
}
