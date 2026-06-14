import { chromium } from "playwright-core";
import {
  PREPLY_HELLO_AUTOMATION_MAX_CHARS,
  normalizeMessageForPreplyComposer,
} from "@/lib/dolphin/preply-hello-composer-shared";
import { resolvePreplyAutomationContext } from "@/lib/dolphin/preply-automation-context";
import { acquirePreplyClassroomChatPage } from "@/lib/dolphin/preply-classroom-chat";
import {
  type PreplyHelloTypingBehavior,
  runPreplyInLessonBubbleSequence,
  sendPreplyClassroomChatBubble,
} from "@/lib/dolphin/preply-recent-hello-automation";

export type PreplyLessonEntryRole = "tutor" | "student";

export type PreplyInLessonBubble = { atSec: number; text: string };

function sanitizeLocale(locale: string | undefined): string {
  const raw = (locale ?? "en").replace(/[^a-z]/gi, "").slice(0, 2).toLowerCase();
  return raw.length === 2 ? raw : "en";
}

export function defaultPreplyLessonStartUrl(
  _role: PreplyLessonEntryRole,
  locale: string,
): string {
  const lo = sanitizeLocale(locale);
  return `https://preply.com/${lo}/home`;
}

export function defaultPreplyMessagesUrl(locale: string): string {
  return `https://preply.com/${sanitizeLocale(locale)}/messages`;
}

/**
 * Verify in-classroom chat is open (composer visible). User must join lesson and
 * open chat manually — no Join lesson / Enter classroom automation.
 */
export async function runPreplyEnterClassroomOnly(params: {
  wsEndpoint: string;
  locale?: string;
  lessonEntryStartUrl?: string;
  lessonEntryRole?: PreplyLessonEntryRole;
  dolphinProfileId?: string;
}): Promise<void> {
  const role = params.lessonEntryRole ?? "tutor";
  const log = (...args: unknown[]) =>
    console.log(
      `[preply-lesson-chat-ready:${role}]`,
      params.dolphinProfileId ?? "",
      ...args,
    );

  const browser = await chromium.connectOverCDP(params.wsEndpoint);
  try {
    const page = await acquirePreplyClassroomChatPage(browser);
    log("chat composer ready", page.url());
  } finally {
    // connectOverCDP: never browser.close() — shuts down the Dolphin profile window.
  }
}

export async function runPreplyLessonTabRefreshOnly(params: {
  wsEndpoint: string;
  locale?: string;
  lessonEntryStartUrl?: string;
}): Promise<void> {
  const lo = sanitizeLocale(params.locale);
  const startUrl =
    params.lessonEntryStartUrl?.trim() ||
    defaultPreplyLessonStartUrl("tutor", lo);
  const { openOrRefreshPreplyHomeTab } = await import(
    "@/lib/dolphin/preply-automation-page"
  );

  const browser = await chromium.connectOverCDP(params.wsEndpoint);
  try {
    const context = await resolvePreplyAutomationContext(browser);
    const page = await openOrRefreshPreplyHomeTab(context, startUrl);
    console.log("[preply-home-warm]", startUrl, "→", page.url());
  } finally {
    // connectOverCDP: never browser.close() — shuts down the Dolphin profile window.
  }
}

/**
 * In-classroom chat only — user opens chat on the live lesson tab first.
 */
export async function runPreplyLessonTabsAndOptionalHello(params: {
  wsEndpoint: string;
  lessonEntryRole: PreplyLessonEntryRole;
  lessonEntryStartUrl?: string;
  locale?: string;
  messagesUrl?: string;
  openHello: boolean;
  /** Fallback single message when not using in-lesson bubbles. */
  message: string;
  typing?: PreplyHelloTypingBehavior;
  preplyInLessonBubbles?: readonly PreplyInLessonBubble[];
  preplyLessonDurationSec?: number;
  preplyLessonTimelineAnchorMs?: number;
  dolphinProfileId?: string;
}): Promise<void> {
  const raw = normalizeMessageForPreplyComposer(params.message);
  const useInLesson =
    Boolean(params.preplyInLessonBubbles?.length) &&
    typeof params.preplyLessonDurationSec === "number" &&
    params.preplyLessonDurationSec > 0 &&
    typeof params.preplyLessonTimelineAnchorMs === "number";

  if (
    params.openHello &&
    !useInLesson &&
    raw.length > PREPLY_HELLO_AUTOMATION_MAX_CHARS
  ) {
    throw new Error(
      `Message too long for automation (${raw.length} > ${PREPLY_HELLO_AUTOMATION_MAX_CHARS}).`,
    );
  }

  if (params.openHello && useInLesson) {
    for (const b of params.preplyInLessonBubbles!) {
      const len = normalizeMessageForPreplyComposer(b.text).length;
      if (len > PREPLY_HELLO_AUTOMATION_MAX_CHARS) {
        throw new Error(
          `In-lesson message too long for automation (${len} > ${PREPLY_HELLO_AUTOMATION_MAX_CHARS}).`,
        );
      }
    }
  }

  const browser = await chromium.connectOverCDP(params.wsEndpoint);
  try {
    const classroomPage = await acquirePreplyClassroomChatPage(browser);

    if (!params.openHello) return;

    if (
      useInLesson &&
      params.preplyInLessonBubbles &&
      params.preplyLessonDurationSec &&
      params.preplyLessonTimelineAnchorMs != null
    ) {
      await runPreplyInLessonBubbleSequence(
        classroomPage,
        undefined,
        params.preplyLessonTimelineAnchorMs,
        params.preplyLessonDurationSec,
        params.preplyInLessonBubbles,
        params.typing,
      );
      return;
    }

    await sendPreplyClassroomChatBubble(classroomPage, raw, params.typing);
  } finally {
    // connectOverCDP: never browser.close() — shuts down the Dolphin profile window.
  }
}
