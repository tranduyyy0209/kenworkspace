import { chromium } from "playwright-core";
import {
  PREPLY_HELLO_AUTOMATION_MAX_CHARS,
  normalizeMessageForPreplyComposer,
} from "@/lib/dolphin/preply-hello-composer-shared";
import { randomPauseMs } from "@/lib/dolphin/human-random";
import { resolvePreplyAutomationContext } from "@/lib/dolphin/preply-automation-context";
import {
  enterPreplyClassroomWithChat,
  findPreplyClassroomPage,
} from "@/lib/dolphin/preply-classroom-chat";
import {
  type PreplyHelloTypingBehavior,
  runPreplyInLessonBubbleSequence,
  sendPreplyClassroomChatBubble,
} from "@/lib/dolphin/preply-recent-hello-automation";

const MAX_ATTEMPTS = 2;

export type PreplyLessonEntryRole = "tutor" | "student";

export type PreplyInLessonBubble = { atSec: number; text: string };

async function humanWait(minMs: number, maxMs: number): Promise<void> {
  await new Promise<void>((r) => setTimeout(r, randomPauseMs(minMs, maxMs)));
}

function sanitizeLocale(locale: string | undefined): string {
  const raw = (locale ?? "en").replace(/[^a-z]/gi, "").slice(0, 2).toLowerCase();
  return raw.length === 2 ? raw : "en";
}

export function defaultPreplyLessonStartUrl(
  _role: PreplyLessonEntryRole,
  locale: string,
): string {
  const lo = sanitizeLocale(locale);
  /** Tutor + student: same hub where upcoming lesson + Join / Enter live. */
  return `https://preply.com/${lo}/home`;
}

export function defaultPreplyMessagesUrl(locale: string): string {
  return `https://preply.com/${sanitizeLocale(locale)}/messages`;
}

/**
 * Profile already open: refresh the live lesson tab or reuse an existing Preply tab.
 * Does not stop/relaunch Dolphin and avoids Join lesson / Enter classroom clicks.
 */
export async function runPreplyLessonTabRefreshOnly(params: {
  wsEndpoint: string;
  locale?: string;
  lessonEntryStartUrl?: string;
}): Promise<void> {
  const lo = sanitizeLocale(params.locale);
  const startUrl =
    params.lessonEntryStartUrl?.trim() ||
    defaultPreplyLessonStartUrl("tutor", lo);

  const { acquirePreplyLessonPage, findPreplyLessonShellPage } = await import(
    "@/lib/dolphin/preply-automation-page"
  );

  const browser = await chromium.connectOverCDP(params.wsEndpoint);
  try {
    const context = await resolvePreplyAutomationContext(browser);
    const classroom = await findPreplyClassroomPage(context);
    if (classroom) {
      await classroom.reload({
        waitUntil: "domcontentloaded",
        timeout: 92_000,
      });
      return;
    }

    const shell = findPreplyLessonShellPage(context);
    if (shell) {
      await shell.goto(startUrl, {
        waitUntil: "domcontentloaded",
        timeout: 92_000,
      });
      return;
    }

    await acquirePreplyLessonPage(context, startUrl);
  } finally {
    await browser.close().catch(() => {});
  }
}

/**
 * Preply home → Join lesson / Enter classroom (×2) on one tab; chat stays in the
 * live lesson UI (classroom chat panel, not the separate /messages product).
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
  /** Dolphin profile id — passed through for logging / future profile-scoped hooks. */
  dolphinProfileId?: string;
}): Promise<void> {
  const lo = sanitizeLocale(params.locale);
  const startUrl =
    params.lessonEntryStartUrl?.trim() ||
    defaultPreplyLessonStartUrl(params.lessonEntryRole, lo);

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

  const { acquirePreplyLessonPage } = await import(
    "@/lib/dolphin/preply-automation-page"
  );

  let lastError: unknown;
  let lessonPage: import("playwright-core").Page | null = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const browser = await chromium.connectOverCDP(params.wsEndpoint);
    try {
      const context = await resolvePreplyAutomationContext(browser);
      lessonPage = await acquirePreplyLessonPage(context, startUrl, lessonPage);
      lessonPage.setDefaultTimeout(60_000);
      await humanWait(600, 1_400);

      const classroomPage = await enterPreplyClassroomWithChat(lessonPage, {
        locale: lo,
        maxAttempts: 3,
      });

      if (params.openHello) {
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
        } else {
          await sendPreplyClassroomChatBubble(
            classroomPage,
            raw,
            params.typing,
          );
        }
      }
      return;
    } catch (e) {
      lastError = e;
      if (attempt < MAX_ATTEMPTS) {
        await humanWait(1_200, 5_000);
      }
    } finally {
      await browser.close().catch(() => {});
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(String(lastError));
}
