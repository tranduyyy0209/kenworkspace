"use client";

import { useI18n } from "@/components/i18n-provider";
import { SpeakingMockResults } from "@/components/ielts-speaking/speaking-mock-results";
import {
  buildSpeakingExamSegments,
  parsePart2Cue,
  SPEAKING_EXAM_TIMING,
  type ExamSegment,
  type GeneratedSpeakingExam,
} from "@/lib/ielts-speaking-exam-segments";
import {
  runSpeakingExamMachine,
  scoreMockQuestionsWithProgress,
  type SpeakingExamPhase,
} from "@/lib/ielts-speaking-exam-machine";
import { uniqueMockQuestionsFromSegments } from "@/lib/ielts-speaking-mock-score";
import {
  resolveExaminerVoiceMode,
  stopExaminerSpeech,
  type ExaminerVoiceMode,
} from "@/lib/ielts-speaking-examiner-tts";
import type { MockScoreAggregate } from "@/lib/ielts-speaking-mock-score";
import type { TranslationKey } from "@/lib/i18n";
import {
  acquireBoostedMicrophoneStream,
  type BoostedMicSession,
} from "@/lib/ielts-speaking-recorder";
import {
  appendSpeakingExamSpeech,
  beginSpeakingExamSegment,
  createSpeakingExamTranscriptLog,
  endSpeakingExamSegment,
  segmentTranscriptText,
  type SpeakingExamTranscriptLog,
} from "@/lib/ielts-speaking-exam-transcript";
import { useBrowserSpeechInput } from "@/lib/use-browser-speech-input";
import { Mic, Timer, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

function formatCountdown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function SpeakingExamRunner({
  exam,
  onExit,
  onComplete,
  variant = "embedded",
}: {
  exam: GeneratedSpeakingExam;
  onExit: () => void;
  onComplete?: () => void;
  /** embedded = inline card (sidebar stays); fullscreen = legacy overlay */
  variant?: "embedded" | "fullscreen";
}) {
  const { t, locale } = useI18n();
  const segments = buildSpeakingExamSegments(exam);
  const total = segments.length;
  const recordingTotal = uniqueMockQuestionsFromSegments(segments).length;

  const [examinerVoice, setExaminerVoice] = useState<ExaminerVoiceMode>("browser");
  const [examinerVoiceResolved, setExaminerVoiceResolved] = useState(false);

  const examinerVoiceActive = examinerVoice !== "off";

  const [phase, setPhase] = useState<SpeakingExamPhase>("ready");
  const [segmentIndex, setSegmentIndex] = useState(0);
  const [recordingQuestionIndex, setRecordingQuestionIndex] = useState<
    number | null
  >(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [uploadedCount, setUploadedCount] = useState(0);
  const [uploadSkippedCount, setUploadSkippedCount] = useState(0);
  const [mockResult, setMockResult] = useState<MockScoreAggregate | null>(null);
  const [scoringTotal, setScoringTotal] = useState(0);
  const [scoringDone, setScoringDone] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState("");

  const cancelledRef = useRef(false);
  const micBoostRef = useRef<BoostedMicSession | null>(null);
  const transcriptLogRef = useRef<SpeakingExamTranscriptLog>(
    createSpeakingExamTranscriptLog(),
  );
  const speechCaptureActiveRef = useRef(false);
  const speechStartedRef = useRef(false);
  const activeRecordingSegmentKeyRef = useRef<string | null>(null);

  const syncLiveTranscript = useCallback(() => {
    setLiveTranscript(transcriptLogRef.current.fullText);
  }, []);

  const speech = useBrowserSpeechInput({
    lang: "en-US",
    beeps: false,
    onAppendFinal: (chunk) => {
      if (!speechCaptureActiveRef.current) return;
      if (appendSpeakingExamSpeech(transcriptLogRef.current, chunk)) {
        syncLiveTranscript();
      }
    },
  });

  const releaseMic = useCallback(() => {
    micBoostRef.current?.dispose();
    micBoostRef.current = null;
  }, []);

  const segment = segments[segmentIndex] ?? null;

  const exitRunner = useCallback(() => {
    if (phase === "scoring") {
      const ok = window.confirm(t("speakingExamRunnerExitScoringConfirm"));
      if (!ok) return;
    }
    cancelledRef.current = true;
    stopExaminerSpeech();
    releaseMic();
    onExit();
  }, [onExit, phase, releaseMic, t]);

  const finishResults = useCallback(() => {
    onComplete?.();
    onExit();
  }, [onComplete, onExit]);

  useEffect(() => {
    let cancelled = false;
    void resolveExaminerVoiceMode().then((mode) => {
      if (!cancelled) {
        setExaminerVoice(mode);
        setExaminerVoiceResolved(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const runExam = useCallback(async () => {
    if (!examinerVoiceResolved) return;

    cancelledRef.current = false;
    setError(null);
    setUploadedCount(0);
    setUploadSkippedCount(0);
    setMockResult(null);
    setScoringTotal(0);
    setScoringDone(0);
    transcriptLogRef.current = createSpeakingExamTranscriptLog();
    speechCaptureActiveRef.current = false;
    speechStartedRef.current = false;
    activeRecordingSegmentKeyRef.current = null;
    setLiveTranscript("");

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(t("voiceNotSupported"));
      setPhase("error");
      return;
    }

    try {
      micBoostRef.current = await acquireBoostedMicrophoneStream();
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
      setPhase("error");
      return;
    }

    const mic = micBoostRef.current!;
    const voiceMode: ExaminerVoiceMode = examinerVoiceActive
      ? examinerVoice
      : "off";

    await runSpeakingExamMachine({
      exam,
      micSession: mic,
      examinerEnabled: examinerVoiceActive,
      examinerVoice: voiceMode,
      locale: locale === "vi" ? "vi" : "en",
      cancelled: () => cancelledRef.current,
      t: (key) => t(key as TranslationKey),
      scoreMock: (questions, onProgress) =>
        scoreMockQuestionsWithProgress(
          questions,
          locale === "vi" ? "vi" : "en",
          onProgress,
        ),
      getSegmentTranscript: (segmentKey) =>
        segmentTranscriptText(transcriptLogRef.current, segmentKey),
      handlers: {
        onContext: (ctx) => {
          const seg = ctx.segment;
          const recordingNow =
            ctx.phase === "segment" && Boolean(seg?.recordsAudio);
          if (recordingNow && seg) {
            if (activeRecordingSegmentKeyRef.current !== seg.segmentKey) {
              activeRecordingSegmentKeyRef.current = seg.segmentKey;
              beginSpeakingExamSegment(transcriptLogRef.current, seg);
              syncLiveTranscript();
            }
            speechCaptureActiveRef.current = true;
            if (speech.supported && !speechStartedRef.current) {
              speechStartedRef.current = true;
              void speech.start();
            }
          } else if (activeRecordingSegmentKeyRef.current) {
            activeRecordingSegmentKeyRef.current = null;
            speechCaptureActiveRef.current = false;
            endSpeakingExamSegment(transcriptLogRef.current);
          }

          if (ctx.mockResult) {
            setMockResult(ctx.mockResult);
          }

          setPhase(ctx.phase);
          setSegmentIndex(ctx.segmentIndex);
          setRecordingQuestionIndex(ctx.recordingQuestionIndex);
          setSecondsLeft(ctx.secondsLeft);
          setUploadedCount(ctx.uploadedCount);
          setUploadSkippedCount(ctx.uploadSkippedCount);
          setScoringTotal(ctx.scoringTotal);
          setScoringDone(ctx.scoringDone);
          setError(ctx.error);
        },
        onMockResult: (result) => setMockResult(result),
        onUploadStats: (uploaded, skipped) => {
          setUploadedCount(uploaded);
          setUploadSkippedCount(skipped);
        },
      },
    });

    speech.flushInterim();
    speech.stop({ withEndBeep: false });
    speechStartedRef.current = false;
    speechCaptureActiveRef.current = false;
    releaseMic();
  }, [
    exam,
    examinerVoice,
    examinerVoiceActive,
    examinerVoiceResolved,
    locale,
    releaseMic,
    speech,
    syncLiveTranscript,
    t,
  ]);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      stopExaminerSpeech();
      speech.stop({ withEndBeep: false });
      releaseMic();
    };
  }, [releaseMic, speech]);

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

  const showSegmentUi =
    phase === "examiner" ||
    phase === "segment" ||
    phase === "upload" ||
    phase === "transition";

  const canStart = examinerVoiceResolved;

  const showLiveTranscript =
    phase !== "ready" &&
    (liveTranscript.trim().length > 0 ||
      showSegmentUi ||
      phase === "scoring" ||
      phase === "results");

  const shellClass =
    variant === "fullscreen"
      ? "fixed inset-0 z-[70] flex flex-col bg-zinc-50 text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100"
      : "flex h-[min(72vh,640px)] min-h-[480px] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-md ring-1 ring-zinc-200/60 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-zinc-700/50";

  return (
    <div className={shellClass}>
      <header className="flex items-center justify-between gap-3 border-b border-zinc-200 bg-white/80 px-4 py-3 backdrop-blur-sm dark:border-zinc-700 dark:bg-zinc-900/80">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            {t("speakingExamContinuous")}
          </p>
          {showSegmentUi && segment ? (
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {recordingQuestionIndex != null
                ? t("speakingExamRunnerRecordingProgress")
                    .replace("{current}", String(recordingQuestionIndex))
                    .replace("{total}", String(recordingTotal))
                : t("speakingExamRunnerProgress")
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
          className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          aria-label={t("ariaClose")}
        >
          <X className="h-5 w-5" />
        </button>
      </header>

      <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-4 py-6">
        {phase === "ready" && (
          <div className="max-w-md text-center">
            <Mic className="mx-auto h-12 w-12 text-zinc-400 dark:text-zinc-500" strokeWidth={1.5} />
            <h2 className="mt-4 text-xl font-semibold text-zinc-900 dark:text-zinc-100">
              {t("mockExamTitle")}
            </h2>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              {t("speakingExamRunnerIntro")}
            </p>
            <ul className="mt-4 space-y-1 text-left text-sm text-zinc-600 dark:text-zinc-400">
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
            <p className="mt-4 text-xs text-zinc-500 dark:text-zinc-500">
              {t("speakingExamRunnerHandsFree")}
            </p>
            <button
              type="button"
              disabled={!canStart}
              onClick={() => void runExam()}
              className="mt-8 inline-flex items-center gap-2 rounded-xl bg-amber-600 px-6 py-3 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-amber-700 dark:hover:bg-amber-600"
            >
              <Mic className="h-4 w-4" />
              {!canStart ? t("loadingDots") : t("speakingExamRunnerStart")}
            </button>
          </div>
        )}

        {showSegmentUi && segment && (
          <div className="w-full max-w-lg space-y-6 text-center">
            <p
              className={`text-sm font-semibold uppercase tracking-wide ${
                phase === "upload"
                  ? "text-zinc-600 dark:text-zinc-400"
                  : phase === "transition"
                    ? "text-zinc-600 dark:text-zinc-400"
                    : phase === "examiner"
                      ? "text-emerald-700 dark:text-emerald-400"
                      : segment.recordsAudio
                        ? "text-red-600 dark:text-red-400"
                        : "text-amber-700 dark:text-amber-400"
              }`}
            >
              {phase === "examiner" ? (
                <span className="inline-flex items-center justify-center gap-2">
                  <Volume2 className="h-4 w-4" />
                  {t("speakingExamRunnerExaminer")}
                </span>
              ) : phase === "upload" ? (
                t("speakingExamRunnerUploading")
              ) : phase === "transition" ? (
                t("speakingExamRunnerNext").replace("{n}", String(secondsLeft))
              ) : (
                t(segmentStatusKey(segment))
              )}
            </p>

            {phase !== "examiner" ? (
              <p className="flex items-center justify-center gap-2 font-mono text-5xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                <Timer className="h-10 w-10 shrink-0 opacity-80" />
                {formatCountdown(secondsLeft)}
              </p>
            ) : (
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {t("speakingExamRunnerExaminerWait")}
              </p>
            )}

            {phase !== "transition" && phase !== "upload" ? (
              <div className="rounded-xl border border-zinc-200 bg-white p-4 text-left text-sm leading-relaxed shadow-sm dark:border-zinc-600 dark:bg-zinc-800">
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {segment.progressLabel}
                </p>
                {part2Cue && part2Cue.points.length > 0 ? (
                  <>
                    <p className="mt-2 font-medium text-zinc-900 dark:text-zinc-100">
                      {part2Cue.question}
                    </p>
                    <ol className="mt-2 list-inside list-decimal space-y-1 text-zinc-700 dark:text-zinc-300">
                      {part2Cue.points.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ol>
                  </>
                ) : (
                  <p className="mt-2 text-zinc-800 dark:text-zinc-200">
                    {segment.question.text}
                  </p>
                )}
              </div>
            ) : null}

            {segment.recordsAudio && phase === "segment" ? (
              <p className="flex items-center justify-center gap-2 text-xs text-red-600 dark:text-red-300">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
                </span>
                {t("speakNowRecording")}
              </p>
            ) : null}

            {segment.kind === "part2_prep" && phase === "segment" ? (
              <p className="text-xs text-amber-800 dark:text-amber-300/90">
                {t("prepTime1MinDesc")}
              </p>
            ) : null}
          </div>
        )}

        {phase === "scoring" && (
          <div className="max-w-md text-center">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              {t("speakingExamRunnerScoring")}
            </p>
            <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              {t("speakingExamRunnerScoringProgress")
                .replace("{done}", String(scoringDone))
                .replace("{total}", String(scoringTotal))}
            </p>
            <p className="mt-4 text-xs text-zinc-500">
              {t("speakingExamRunnerSaved").replace("{n}", String(uploadedCount))}
            </p>
            {uploadSkippedCount > 0 ? (
              <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                {t("speakingExamRunnerUploadSkipped").replace(
                  "{n}",
                  String(uploadSkippedCount),
                )}
              </p>
            ) : null}
            <div
              className="mx-auto mt-6 h-8 w-8 animate-spin rounded-full border-2 border-zinc-300 border-t-amber-600 dark:border-zinc-600 dark:border-t-amber-500"
              aria-hidden
            />
          </div>
        )}

        {phase === "results" && mockResult ? (
          <SpeakingMockResults
            result={mockResult}
            uploadSkippedCount={uploadSkippedCount}
            onClose={finishResults}
          />
        ) : null}

        {phase === "error" && error && (
          <div className="max-w-md text-center">
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
            <button
              type="button"
              onClick={exitRunner}
              className="mt-4 text-sm text-zinc-600 underline dark:text-zinc-400"
            >
              {t("speakingExamRunnerExit")}
            </button>
          </div>
        )}

        {showLiveTranscript ? (
          <div className="w-full max-w-lg shrink-0">
            <p className="mb-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">
              {t("speakingExamUnifiedTranscript")}
            </p>
            <div
              className="max-h-[min(28vh,220px)] overflow-y-auto rounded-xl border border-zinc-200 bg-white p-3 text-left text-xs leading-relaxed text-zinc-700 shadow-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
              aria-live="polite"
            >
              {liveTranscript.trim() ? (
                <pre className="whitespace-pre-wrap font-sans">{speech.withInterim(liveTranscript)}</pre>
              ) : (
                <p className="text-zinc-400 dark:text-zinc-500">
                  {segment?.recordsAudio && phase === "segment"
                    ? t("speakingExamTranscriptListening")
                    : t("speakingExamTranscriptWaiting")}
                </p>
              )}
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
