import { chromium } from "playwright-core";
import {
  PREPLY_HELLO_AUTOMATION_MAX_CHARS,
  normalizeMessageForPreplyComposer,
} from "@/lib/dolphin/preply-hello-composer-shared";
import { randomPauseMs } from "@/lib/dolphin/human-random";
import { resolvePreplyAutomationContext } from "@/lib/dolphin/preply-automation-context";
import {
  clickPreplyClassroomCancelIfVisible,
  ensurePreplyClassroomJoined,
  findPreplyClassroomPage,
  isPreplyClassroomChatReady,
} from "@/lib/dolphin/preply-classroom-chat";
import {
  type PreplyHelloTypingBehavior,
  runPreplyInLessonBubbleSequence,
  sendPreplyClassroomChatBubble,
} from "@/lib/dolphin/preply-recent-hello-automation";

const MAX_ATTEMPTS = 1;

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
 * Profile already open: navigate the active Preply tab to home (no Join lesson yet).
 */
/** Home → Join lesson → Enter classroom → live shell (no chat). */
export async function runPreplyEnterClassroomOnly(params: {
  wsEndpoint: string;
  locale?: string;
  lessonEntryStartUrl?: string;
  lessonEntryRole?: PreplyLessonEntryRole;
  dolphinProfileId?: string;
}): Promise<void> {
  const lo = sanitizeLocale(params.locale);
  const role = params.lessonEntryRole ?? "tutor";
  const startUrl =
    params.lessonEntryStartUrl?.trim() ||
    defaultPreplyLessonStartUrl(role, lo);
  const log = (...args: unknown[]) =>
    console.log(
      `[preply-lesson-enter:${role}]`,
      params.dolphinProfileId ?? "",
      ...args,
    );
  const { acquirePreplyLessonPage, findPreplyClassroomTab } = await import(
    "@/lib/dolphin/preply-automation-page"
  );
  const {
    isPreplyClassroomLiveLesson,
    preplyEnterClassroomInDom,
  } = await import("@/lib/dolphin/preply-classroom-chat");

  const browser = await chromium.connectOverCDP(params.wsEndpoint);
  try {
    const context = await resolvePreplyAutomationContext(browser);
    const live = await findPreplyClassroomPage(context);
    if (live && (await isPreplyClassroomLiveLesson(live))) {
      log("already live", live.url());
      await live.bringToFront().catch(() => {});
      await ensurePreplyClassroomJoined(live, { locale: lo, fast: true });
      return;
    }

    const lobbyTab = findPreplyClassroomTab(context);
    if (lobbyTab && (await preplyEnterClassroomInDom(lobbyTab))) {
      log("lobby tab", lobbyTab.url());
      await lobbyTab.bringToFront().catch(() => {});
      await ensurePreplyClassroomJoined(lobbyTab, { locale: lo, fast: true });
      return;
    }

    log("home → join → enter", startUrl);
    const page = await acquirePreplyLessonPage(context, startUrl, null, {
      preferNewTab: false,
    });
    page.setDefaultTimeout(60_000);
    await page.bringToFront().catch(() => {});
    await ensurePreplyClassroomJoined(page, { locale: lo, fast: true });
    log("joined", page.url());
  } finally {
    // connectOverCDP: never browser.close() — shuts down the Dolphin profile window.
  }
}

export async function runPreplyLessonTabRefreshOnly(params: {
  wsEndpoint: string;
  locale?: string;
  lessonEntryStartUrl?: string;
  /** Open a fresh home tab (Join lesson button). Default true. */
  preferNewTab?: boolean;
}): Promise<void> {
  const lo = sanitizeLocale(params.locale);
  const startUrl =
    params.lessonEntryStartUrl?.trim() ||
    defaultPreplyLessonStartUrl("tutor", lo);
  const { acquirePreplyLessonPage } = await import(
    "@/lib/dolphin/preply-automation-page"
  );

  const browser = await chromium.connectOverCDP(params.wsEndpoint);
  try {
    const context = await resolvePreplyAutomationContext(browser);
    await acquirePreplyLessonPage(context, startUrl, null, {
      preferNewTab: params.preferNewTab === true,
    });
  } finally {
    // connectOverCDP: never browser.close() — shuts down the Dolphin profile window.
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
  const browser = await chromium.connectOverCDP(params.wsEndpoint);
  try {
    const context = await resolvePreplyAutomationContext(browser);
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const existingClassroom = await findPreplyClassroomPage(context);
        if (
          existingClassroom &&
          (await isPreplyClassroomChatReady(existingClassroom))
        ) {
          const { ensurePreplyClassroomChatOpen } = await import(
            "@/lib/dolphin/preply-classroom-chat"
          );
          try {
            await ensurePreplyClassroomChatOpen(existingClassroom);
            if (!params.openHello) return;
            if (
              useInLesson &&
              params.preplyInLessonBubbles &&
              params.preplyLessonDurationSec &&
              params.preplyLessonTimelineAnchorMs != null
            ) {
              await runPreplyInLessonBubbleSequence(
                existingClassroom,
                undefined,
                params.preplyLessonTimelineAnchorMs,
                params.preplyLessonDurationSec,
                params.preplyInLessonBubbles,
                params.typing,
              );
            } else {
              await sendPreplyClassroomChatBubble(
                existingClassroom,
                raw,
                params.typing,
              );
            }
            return;
          } catch {
            /* stale classroom tab — fall through to join once */
          }
        }

        lessonPage = await acquirePreplyLessonPage(context, startUrl, lessonPage);
        lessonPage.setDefaultTimeout(60_000);

        const classroomPage = await ensurePreplyClassroomJoined(lessonPage, {
          locale: lo,
          fast: true,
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
        if (lessonPage) {
          await clickPreplyClassroomCancelIfVisible(lessonPage).catch(() => {});
        }
        break;
      }
    }
  } finally {
    // connectOverCDP: never browser.close() — shuts down the Dolphin profile window.
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(String(lastError));
}
