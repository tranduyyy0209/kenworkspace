import {
  attachMicAnalyser,
  readSilenceRms,
  SILENCE_RMS,
} from "@/lib/ielts-speaking-silence-detector";

export type TurnEndReason = "silence" | "max_time" | "manual" | "cancelled";

export type WaitForCandidateTurnOptions = {
  stream: MediaStream;
  maxSec: number;
  /** Consecutive silence after speech before ending turn. */
  silenceMs?: number;
  /** Minimum speech before silence can end the turn. */
  minSpeechMs?: number;
  /** After turn starts, ignore silence-based end until this grace elapses. */
  thinkGraceMs?: number;
  pollMs?: number;
  onTick?: (secondsLeft: number) => void;
  cancelled: () => boolean;
  shouldFinishEarly?: () => boolean;
};

const DEFAULT_SILENCE_MS = 2500;
const DEFAULT_MIN_SPEECH_MS = 700;

/**
 * Wait until the candidate finishes a turn: silence after speech, max time, or manual skip.
 */
export function waitForCandidateTurn(
  opts: WaitForCandidateTurnOptions,
): Promise<TurnEndReason> {
  const silenceMs = opts.silenceMs ?? DEFAULT_SILENCE_MS;
  const minSpeechMs = opts.minSpeechMs ?? DEFAULT_MIN_SPEECH_MS;
  const thinkGraceMs = opts.thinkGraceMs ?? 0;
  const pollMs = opts.pollMs ?? 100;
  const analyserKit = attachMicAnalyser(opts.stream);

  return new Promise((resolve) => {
    const startedAt = Date.now();
    let speechStartedAt: number | null = null;
    let silentSince: number | null = null;
    let lastTickSec = opts.maxSec;

    opts.onTick?.(opts.maxSec);

    const id = window.setInterval(() => {
      if (opts.cancelled()) {
        clearInterval(id);
        analyserKit.dispose();
        resolve("cancelled");
        return;
      }
      if (opts.shouldFinishEarly?.()) {
        clearInterval(id);
        analyserKit.dispose();
        resolve("manual");
        return;
      }

      const elapsedMs = Date.now() - startedAt;
      const secLeft = Math.max(0, opts.maxSec - Math.floor(elapsedMs / 1000));
      if (secLeft !== lastTickSec) {
        lastTickSec = secLeft;
        opts.onTick?.(secLeft);
      }
      if (elapsedMs >= opts.maxSec * 1000) {
        clearInterval(id);
        analyserKit.dispose();
        resolve("max_time");
        return;
      }

      const rms = readSilenceRms(analyserKit.analyser, analyserKit.buf);
      const isSilent = rms <= SILENCE_RMS;
      const now = Date.now();

      if (!isSilent) {
        if (speechStartedAt == null) speechStartedAt = now;
        silentSince = null;
        return;
      }

      if (elapsedMs < thinkGraceMs) {
        silentSince = null;
        return;
      }

      if (speechStartedAt == null) return;
      const speechDur = now - speechStartedAt;
      if (speechDur < minSpeechMs) return;

      if (silentSince == null) silentSince = now;
      else if (now - silentSince >= silenceMs) {
        clearInterval(id);
        analyserKit.dispose();
        resolve("silence");
      }
    }, pollMs);
  });
}

/** Prep / non-interactive segments — timer only. */
export function waitSegmentTimer(
  totalSec: number,
  onTick: (left: number) => void,
  cancelled: () => boolean,
  shouldFinishEarly?: () => boolean,
): Promise<TurnEndReason> {
  return new Promise((resolve) => {
    let left = totalSec;
    onTick(left);
    const id = setInterval(() => {
      if (cancelled()) {
        clearInterval(id);
        resolve("cancelled");
        return;
      }
      if (shouldFinishEarly?.()) {
        clearInterval(id);
        resolve("manual");
        return;
      }
      left -= 1;
      onTick(left);
      if (left <= 0) {
        clearInterval(id);
        resolve("max_time");
      }
    }, 1000);
  });
}
