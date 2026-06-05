export type PreplyInLessonScheduledBubble = {
  role: "teacher" | "student";
  atSec: number;
  text: string;
};

export type SchedulePreplyInLessonTimelineParams = {
  lessonStartMs: number;
  timeline: readonly PreplyInLessonScheduledBubble[];
  sendBubble: (bubble: PreplyInLessonScheduledBubble) => Promise<void>;
  /** Floor gap between sends when catching up late (ms). */
  catchUpGapMs?: number;
  /** Skip bubbles at or before this lesson second (F5 resume). */
  skipBeforeAtSec?: number;
  /** Called once after the last bubble has been dispatched. */
  onComplete?: () => void;
};

const POLL_MS_VISIBLE = 1_000;
const POLL_MS_HIDDEN = 5_000;

/**
 * Schedule in-lesson chat on the lesson wall clock.
 * Uses polling + visibility flush so background browser tabs still deliver
 * (Chrome heavily throttles one-shot setTimeout far in the future).
 */
export function schedulePreplyInLessonTimeline(
  params: SchedulePreplyInLessonTimelineParams,
): () => void {
  const lessonStartMs = params.lessonStartMs;
  if (!Number.isFinite(lessonStartMs)) {
    return () => {};
  }

  const catchUpGapMs = params.catchUpGapMs ?? 12_000;
  const skipBeforeAtSec = params.skipBeforeAtSec ?? -1;
  const sorted = [...params.timeline]
    .sort((a, b) => a.atSec - b.atSec)
    .filter((b) => b.atSec > skipBeforeAtSec);
  if (sorted.length === 0) {
    if (params.onComplete) {
      queueMicrotask(() => params.onComplete?.());
    }
    return () => {};
  }

  let cancelled = false;
  let completed = false;
  let nextIndex = 0;
  /** One bubble at a time — parallel CDP typing garbles Preply's React composer. */
  let sendChain = Promise.resolve();
  let pollId: ReturnType<typeof setInterval> | null = null;
  /** Last bubble that finished sending — used to preserve lesson spacing when late. */
  let lastSentAtSec: number | null = null;

  function targetMsFor(bubble: PreplyInLessonScheduledBubble): number {
    return lessonStartMs + Math.max(0, bubble.atSec) * 1000;
  }

  /** When late, wait at least the preview mm:ss gap — not a fixed 12–18s burst. */
  function lateWaitMs(bubble: PreplyInLessonScheduledBubble): number {
    if (lastSentAtSec == null) return 0;
    const deltaSec = Math.max(0, bubble.atSec - lastSentAtSec);
    if (deltaSec === 0) return catchUpGapMs;
    return Math.max(catchUpGapMs, deltaSec * 1000);
  }

  function dispatchBubble(bubble: PreplyInLessonScheduledBubble, late: boolean) {
    sendChain = sendChain.then(async () => {
      if (cancelled) return;
      if (late) {
        const waitMs = lateWaitMs(bubble);
        if (waitMs > 0) {
          await new Promise((r) => setTimeout(r, waitMs));
        }
      }
      if (cancelled) return;
      await params.sendBubble(bubble);
      lastSentAtSec = bubble.atSec;
    });
  }

  function finishIfDone() {
    if (nextIndex >= sorted.length && pollId != null) {
      clearInterval(pollId);
      pollId = null;
      if (!cancelled && !completed) {
        completed = true;
        void sendChain.finally(() => {
          if (!cancelled) params.onComplete?.();
        });
      }
    }
  }

  function tick() {
    if (cancelled) {
      if (pollId != null) {
        clearInterval(pollId);
        pollId = null;
      }
      return;
    }

    if (nextIndex >= sorted.length) {
      finishIfDone();
      return;
    }

    const now = Date.now();
    const bubble = sorted[nextIndex]!;
    const targetMs = targetMsFor(bubble);
    if (now < targetMs - 400) return;

    const late = targetMs < now - 800;
    dispatchBubble(bubble, late);
    nextIndex += 1;
    finishIfDone();
  }

  function startPoll() {
    if (pollId != null || cancelled) return;
    const ms =
      typeof document !== "undefined" &&
      document.visibilityState === "hidden"
        ? POLL_MS_HIDDEN
        : POLL_MS_VISIBLE;
    pollId = setInterval(tick, ms);
  }

  function onVisibility() {
    if (cancelled) return;
    if (pollId != null) {
      clearInterval(pollId);
      pollId = null;
    }
    tick();
    startPoll();
  }

  tick();
  startPoll();

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibility);
  }

  return () => {
    cancelled = true;
    if (pollId != null) {
      clearInterval(pollId);
      pollId = null;
    }
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", onVisibility);
    }
  };
}
