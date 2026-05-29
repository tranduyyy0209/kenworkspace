"use client";

import { useI18n } from "@/components/i18n-provider";
import { playBeep } from "@/lib/beep";
import {
  buildSpeakingExamSegments,
  parsePart2Cue,
  SPEAKING_EXAM_TIMING,
  type ExamSegment,
  type GeneratedSpeakingExam,
} from "@/lib/ielts-speaking-exam-segments";
import {
  acquireMicrophoneStream,
  releaseMicrophoneStream,
  startSegmentRecording,
  uploadSpeakingClip,
} from "@/lib/ielts-speaking-recorder";
import { tryMarkSpeakingDailyTaskIfExamPartComplete } from "@/lib/daily-ielts-speaking-part-mark";
import { saveDraft } from "@/lib/ielts-speaking-storage";
import type { TranslationKey } from "@/lib/i18n";
import { Mic, Timer, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

function formatCountdown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function waitSeconds(
  totalSec: number,
  onTick: (left: number) => void,
  cancelled: () => boolean,
): Promise<void> {
  return new Promise((resolve) => {
    let left = totalSec;
    onTick(left);
    const id = setInterval(() => {
      if (cancelled()) {
        clearInterval(id);
        resolve();
        return;
      }
      left -= 1;
      onTick(left);
      if (left <= 0) {
        clearInterval(id);
        resolve();
      }
    }, 1000);
  });
}

type RunnerStatus =
  | "ready"
  | "running"
  | "uploading"
  | "transition"
  | "complete"
  | "error";

export function SpeakingExamRunner({
  exam,
  onExit,
  onComplete,
}: {
  exam: GeneratedSpeakingExam;
  onExit: () => void;
  onComplete?: () => void;
}) {
  const { t } = useI18n();
  const segments = buildSpeakingExamSegments(exam);
  const total = segments.length;

  const [status, setStatus] = useState<RunnerStatus>("ready");
  const [segmentIndex, setSegmentIndex] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [uploadedCount, setUploadedCount] = useState(0);

  const cancelledRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);

  const segment = segments[segmentIndex] ?? null;

  const exitRunner = useCallback(() => {
    cancelledRef.current = true;
    releaseMicrophoneStream(streamRef.current);
    streamRef.current = null;
    onExit();
  }, [onExit]);

  /* eslint-disable react-hooks/preserve-manual-memoization -- async exam recorder; segments identity is intentional */
  const runExam = useCallback(async () => {
    cancelledRef.current = false;
    setError(null);
    setUploadedCount(0);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(t("voiceNotSupported"));
      setStatus("error");
      return;
    }

    try {
      streamRef.current = await acquireMicrophoneStream();
    } catch (err: unknown) {
      const name =
        err instanceof DOMException
          ? err.name
          : err && typeof err === "object" && "name" in err
            ? String((err as { name: string }).name)
            : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setError(t("micPermissionDenied"));
      } else if (name === "NotFoundError") {
        setError(t("micNotFound"));
      } else {
        setError(t("couldNotStartMic"));
      }
      setStatus("error");
      return;
    }

    let saved = 0;

    for (let i = 0; i < segments.length; i++) {
      if (cancelledRef.current) break;

      const seg = segments[i]!;
      setSegmentIndex(i);
      setStatus("running");

      let stopRecording:
        | (() => Promise<{ blob: Blob; blobMime: string; fileExt: string }>)
        | null =
        null;

      if (seg.recordsAudio) {
        void playBeep(880, 90, 0.02);
        try {
          const session = startSegmentRecording(streamRef.current!);
          stopRecording = () =>
            session.stop().then(({ blob, blobMime, fileExt }) => ({ blob, blobMime, fileExt }));
        } catch {
          setError(t("couldNotStartMic"));
          setStatus("error");
          releaseMicrophoneStream(streamRef.current);
          streamRef.current = null;
          return;
        }
      } else {
        void playBeep(440, 60, 0.02);
      }

      await waitSeconds(
        seg.durationSec,
        setSecondsLeft,
        () => cancelledRef.current,
      );
      if (cancelledRef.current) break;

      if (seg.recordsAudio && stopRecording) {
        setStatus("uploading");
        try {
          const { blob, blobMime, fileExt } = await stopRecording();
          void playBeep(660, 90, 0.02);
          const uploaded = await uploadSpeakingClip({
            blob,
            blobMime,
            fileExt,
            questionId: seg.question.id,
            questionText: seg.question.text,
            part: seg.question.part,
            topicName: seg.question.topicName,
          });
          await saveDraft(seg.question.id, uploaded.transcript, {
            lastAudioPath: uploaded.audioPath,
            shareId: uploaded.shareId,
          });
          void tryMarkSpeakingDailyTaskIfExamPartComplete(exam, seg.question.part);
          saved += 1;
          setUploadedCount(saved);
        } catch (e) {
          console.error("exam segment upload", e);
          setError(t("speakingExamRunnerUploadFailed"));
          setStatus("error");
          releaseMicrophoneStream(streamRef.current);
          streamRef.current = null;
          return;
        }
      }

      if (i < segments.length - 1 && !cancelledRef.current) {
        setStatus("transition");
        await waitSeconds(
          SPEAKING_EXAM_TIMING.transitionSec,
          setSecondsLeft,
          () => cancelledRef.current,
        );
      }
    }

    if (cancelledRef.current) {
      releaseMicrophoneStream(streamRef.current);
      streamRef.current = null;
      return;
    }

    releaseMicrophoneStream(streamRef.current);
    streamRef.current = null;
    setStatus("complete");
    onComplete?.();
  }, [onComplete, segments, t]);
  /* eslint-enable react-hooks/preserve-manual-memoization */

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      releaseMicrophoneStream(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  function segmentStatusKey(seg: ExamSegment): TranslationKey {
    if (seg.kind === "part2_prep") return "speakingExamRunnerPrep";
    return "speakingExamRunnerRecording";
  }

  const part2Cue =
    segment?.kind === "part2_prep" || segment?.kind === "part2_speak"
      ? parsePart2Cue(segment.question.text)
      : null;

  const p1Count = segments.filter((s) => s.kind === "part1").length;
  const p3Count = segments.filter((s) => s.kind === "part3").length;

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-zinc-950 text-zinc-100">
      <header className="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
            {t("speakingExamContinuous")}
          </p>
          {(status === "running" ||
            status === "uploading" ||
            status === "transition") &&
          segment ? (
            <p className="text-sm font-semibold">
              {t("speakingExamRunnerProgress")
                .replace("{current}", String(segmentIndex + 1))
                .replace("{total}", String(total))}
              {" · "}
              {segment.progressLabel}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={exitRunner}
          className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          aria-label={t("ariaClose")}
        >
          <X className="h-5 w-5" />
        </button>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-4 py-8">
        {status === "ready" && (
          <div className="max-w-md text-center">
            <Mic className="mx-auto h-12 w-12 text-zinc-400 dark:text-zinc-500" strokeWidth={1.5} />
            <h2 className="mt-4 text-xl font-semibold">{t("mockExamTitle")}</h2>
            <p className="mt-2 text-sm text-zinc-400">{t("speakingExamRunnerIntro")}</p>
            <ul className="mt-4 space-y-1 text-left text-sm text-zinc-400">
              <li>
                · Part 1: {p1Count} × {SPEAKING_EXAM_TIMING.part1AnswerSec}s
              </li>
              <li>
                · Part 2: prep {SPEAKING_EXAM_TIMING.part2PrepSec}s + speak{" "}
                {SPEAKING_EXAM_TIMING.part2SpeakSec}s
              </li>
              <li>
                · Part 3: {p3Count} × {SPEAKING_EXAM_TIMING.part3AnswerSec}s
              </li>
            </ul>
            <p className="mt-3 text-xs text-zinc-500">{t("speakingExamRunnerHandsFree")}</p>
            <button
              type="button"
              onClick={() => void runExam()}
              className="mt-8 inline-flex items-center gap-2 rounded-xl bg-zinc-100 px-6 py-3 text-sm font-semibold text-zinc-900 hover:bg-white dark:bg-zinc-200 dark:text-zinc-900"
            >
              <Mic className="h-4 w-4" />
              {t("speakingExamRunnerStart")}
            </button>
          </div>
        )}

        {(status === "running" || status === "uploading" || status === "transition") &&
          segment && (
            <div className="w-full max-w-lg space-y-6 text-center">
              <p
                className={`text-sm font-semibold uppercase tracking-wide ${
                  status === "uploading"
                    ? "text-zinc-400"
                    : status === "transition"
                      ? "text-zinc-400"
                      : segment.recordsAudio
                        ? "text-red-400"
                        : "text-amber-400"
                }`}
              >
                {status === "uploading"
                  ? t("speakingExamRunnerUploading")
                  : status === "transition"
                    ? t("speakingExamRunnerNext").replace("{n}", String(secondsLeft))
                    : t(segmentStatusKey(segment))}
              </p>

              <p className="flex items-center justify-center gap-2 font-mono text-5xl font-bold tabular-nums">
                <Timer className="h-10 w-10 shrink-0 opacity-80" />
                {formatCountdown(secondsLeft)}
              </p>

              {status !== "transition" ? (
                <div className="rounded-xl border border-zinc-700 bg-zinc-900/80 p-4 text-left text-sm leading-relaxed">
                  <p className="text-xs font-medium text-zinc-500">
                    {segment.progressLabel}
                  </p>
                  {part2Cue && part2Cue.points.length > 0 ? (
                    <>
                      <p className="mt-2 font-medium text-zinc-100">
                        {part2Cue.question}
                      </p>
                      <ol className="mt-2 list-inside list-decimal space-y-1 text-zinc-300">
                        {part2Cue.points.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ol>
                    </>
                  ) : (
                    <p className="mt-2 text-zinc-200">{segment.question.text}</p>
                  )}
                </div>
              ) : null}

              {segment.recordsAudio && status === "running" ? (
                <p className="flex items-center justify-center gap-2 text-xs text-red-300/90">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
                  </span>
                  {t("speakNowRecording")}
                </p>
              ) : null}

              {segment.kind === "part2_prep" && status === "running" ? (
                <p className="text-xs text-amber-300/80">{t("prepTime1MinDesc")}</p>
              ) : null}
            </div>
          )}

        {status === "complete" && (
          <div className="max-w-md text-center">
            <h2 className="text-xl font-semibold text-emerald-400">
              {t("speakingExamRunnerComplete")}
            </h2>
            <p className="mt-2 text-sm text-zinc-400">
              {t("speakingExamRunnerSaved").replace("{n}", String(uploadedCount))}
            </p>
            <button
              type="button"
              onClick={onExit}
              className="mt-6 rounded-xl bg-zinc-100 px-6 py-2.5 text-sm font-semibold text-zinc-900 hover:bg-white"
            >
              {t("close")}
            </button>
          </div>
        )}

        {status === "error" && error && (
          <div className="max-w-md text-center">
            <p className="text-sm text-red-400">{error}</p>
            <button
              type="button"
              onClick={exitRunner}
              className="mt-4 text-sm text-zinc-400 underline"
            >
              {t("speakingExamRunnerExit")}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
