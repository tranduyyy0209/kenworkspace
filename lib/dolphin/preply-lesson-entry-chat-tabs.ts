import { chromium, type Page } from "playwright-core";
import {
  PREPLY_HELLO_AUTOMATION_MAX_CHARS,
  normalizeMessageForPreplyComposer,
} from "@/lib/dolphin/preply-hello-composer-shared";
import { randInt, randomPauseMs } from "@/lib/dolphin/human-random";
import {
  approachClickLocator,
  dwellReadPage,
} from "@/lib/dolphin/playwright-human-macro";
import { wiggleMouseHuman } from "@/lib/dolphin/playwright-human-typing";
import {
  type PreplyHelloTypingBehavior,
  runPreplyFlowOnce,
  runPreplyInLessonBubbleSequence,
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
 * Preply home lesson card CTA — wording is not role-stable: tutors sometimes see
 * "Join lesson", students sometimes "Enter classroom" first, etc. Match either.
 */
function lessonHubLiveCta(page: Page) {
  const name = /join lesson|enter classroom/i;
  return page
    .getByRole("button", { name })
    .or(page.getByRole("link", { name }))
    .first();
}

async function tapLessonHubLiveTwice(page: Page): Promise<void> {
  await approachClickLocator(page, lessonHubLiveCta(page), {
    timeout: 52_000,
  });
  await humanWait(
    randInt(1_400, 2_200),
    randInt(4_800, 7_500),
  );
  if (Math.random() < 0.62) {
    await wiggleMouseHuman(page).catch(() => {});
  }
  await approachClickLocator(page, lessonHubLiveCta(page), {
    timeout: 72_000,
  });
}

/**
 * Tab 1: Preply home (`/{locale}/home`) → two taps on the live-lesson CTA
 * (Join lesson or Enter classroom — whichever Preply shows; tutor vs student
 * use the same resilient sequence). Tab 2: Messages (left open).
 * Optionally runs one DM (`runPreplyFlowOnce`) or a timed in-lesson bubble list
 * (`runPreplyInLessonBubbleSequence`, compressed timeline for serverless).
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
}): Promise<void> {
  const lo = sanitizeLocale(params.locale);
  const messagesUrl =
    params.messagesUrl?.trim() || defaultPreplyMessagesUrl(lo);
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

  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const browser = await chromium.connectOverCDP(params.wsEndpoint);
    try {
      const context = browser.contexts()[0] ?? (await browser.newContext());
      const lessonPage = await context.newPage();
      lessonPage.setDefaultTimeout(120_000);
      await lessonPage.goto(startUrl, {
        waitUntil: "domcontentloaded",
        timeout: 92_000,
      });
      await humanWait(randInt(1_100, 2_400), randInt(2_800, 4_200));
      if (Math.random() < 0.55) {
        await dwellReadPage(lessonPage, { weight: "light" }).catch(() => {});
      }

      await tapLessonHubLiveTwice(lessonPage);

      const chatPage = await context.newPage();
      chatPage.setDefaultTimeout(120_000);
      await chatPage.goto(messagesUrl, {
        waitUntil: "domcontentloaded",
        timeout: 88_000,
      });
      await humanWait(700, 2_400);

      if (params.openHello) {
        if (
          useInLesson &&
          params.preplyInLessonBubbles &&
          params.preplyLessonDurationSec &&
          params.preplyLessonTimelineAnchorMs != null
        ) {
          await runPreplyInLessonBubbleSequence(
            chatPage,
            messagesUrl,
            params.preplyLessonTimelineAnchorMs,
            params.preplyLessonDurationSec,
            params.preplyInLessonBubbles,
            params.typing,
          );
        } else {
          await runPreplyFlowOnce(chatPage, raw, messagesUrl, params.typing);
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
