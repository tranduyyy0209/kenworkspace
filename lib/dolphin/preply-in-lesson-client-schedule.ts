export type PreplyInLessonScheduledBubble = {
  role: "teacher" | "student";
  atSec: number;
  text: string;
};

export type SchedulePreplyInLessonTimelineParams = {
  lessonStartMs: number;
  timeline: readonly PreplyInLessonScheduledBubble[];
  sendBubble: (bubble: PreplyInLessonScheduledBubble) => Promise<void>;
  /** Minimum gap between sends when catching up late (ms). */
  catchUpGapMs?: number;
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
  const sorted = [...params.timeline].sort((a, b) => a.atSec - b.atSec);
  if (sorted.length === 0) {
    return () => {};
  }

  let cancelled = false;
  let completed = false;
  let nextIndex = 0;
  /** One bubble at a time — parallel CDP typing garbles Preply's React composer. */
  let sendChain = Promise.resolve();
  let pollId: ReturnType<typeof setInterval> | null = null;

  function targetMsFor(bubble: PreplyInLessonScheduledBubble): number {
    return lessonStartMs + Math.max(0, bubble.atSec) * 1000;
  }

  function dispatchBubble(bubble: PreplyInLessonScheduledBubble, late: boolean) {
    sendChain = sendChain.then(async () => {
      if (late) {
        await new Promise((r) => setTimeout(r, catchUpGapMs));
      }
      await params.sendBubble(bubble);
    });
  }

  function tick() {
    if (cancelled || nextIndex >= sorted.length) {
      if (pollId != null) {
        clearInterval(pollId);
        pollId = null;
      }
      return;
    }

    const now = Date.now();
    while (nextIndex < sorted.length) {
      const bubble = sorted[nextIndex]!;
      const targetMs = targetMsFor(bubble);
      if (now < targetMs - 400) break;
      const late = targetMs < now - 800;
      dispatchBubble(bubble, late);
      nextIndex += 1;
    }

    if (nextIndex >= sorted.length && pollId != null) {
      clearInterval(pollId);
      pollId = null;
      if (!cancelled && !completed) {
        completed = true;
        params.onComplete?.();
      }
    }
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
