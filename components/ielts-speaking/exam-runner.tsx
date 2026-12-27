"use client";

import { useI18n } from "@/components/i18n-provider";
import {
  examinerConvoText,
  SpeakingExamConversation,
  SpeakingQuestionPeek,
  type ExamConvoTurn,
} from "@/components/ielts-speaking/speaking-exam-conversation";
import { SpeakingGuidePanel } from "@/components/ielts-speaking/SpeakingGuidePanel";
import { SpeakingMockResults } from "@/components/ielts-speaking/speaking-mock-results";
import { SpeakingParticipantTile } from "@/components/ielts-speaking/speaking-participant-tile";
import { MeetsMicPrecheck } from "@/components/livekit/MeetsMicPrecheck";
import { SpeakingMicReadyPreview } from "@/components/ielts-speaking/speaking-mic-ready-preview";
import { SpeakingPracticeActionBar } from "@/components/ielts-speaking/speaking-practice-action-bar";
import { SpeakingPracticeQuestionHero } from "@/components/ielts-speaking/speaking-practice-question-hero";
import {
  speakingPartAccent,
  speakingPartFromSegmentKind,
} from "@/components/ielts-speaking/speaking-part-accent";
import {
  buildSpeakingExamSegments,
  formatPart2CueCardText,
  parsePart2Cue,
  SPEAKING_EXAM_TIMING,
  type ExamSegmentKind,
  type GeneratedSpeakingExam,
} from "@/lib/ielts-speaking-exam-segments";
import {
  runSpeakingExamMachine,
  scoreMockQuestionsWithProgress,
  type SpeakingExamPhase,
} from "@/lib/ielts-speaking-exam-machine";
import {
  uniqueMockQuestionsFromSegments,
  type MockScoreQuestionInput,
} from "@/lib/ielts-speaking-mock-score";
import {
  examinerDisplayForSegment,
  examinerQuestionScriptForSegment,
  PART_INTRO,
  partTransitionAtIndex,
  resolveExaminerVoiceMode,
  shouldSkipExaminerIntros,
  speakExaminerScript,
  stopExaminerSpeech,
  type ExaminerVoiceMode,
} from "@/lib/ielts-speaking-examiner-tts";
import { TTS_VOICE_CHANGE_EVENT } from "@/lib/tts-voice-preference";
import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";
import type { MockScoreAggregate } from "@/lib/ielts-speaking-mock-score";
import {
  logSpeakingMistakes,
  recordSpeakingResult,
  runSpeakingScoreJob,
  type SpeakingScoreJob,
} from "@/lib/ielts-speaking-score-job";
import type { TranslationKey } from "@/lib/i18n";
import {
  inferPart2TopicType,
  type Part2TopicType,
} from "@/lib/speaking-part2-guide";
import {
  acquireBoostedMicrophoneStream,
  shouldAvoidDefaultMicConsumers,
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
import { ArrowRight, Lightbulb, Loader2, Play, RotateCcw, Timer, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const EXAMINER_AVATAR_SRC = "/avatars/ielts-speaking-examiner.jpg";

const PRACTICE_MIC_OK_KEY = "ielts-speaking-practice-mic-ok";

/** Mic check passed once on this browser (kept across sessions: no re-check every visit). */
function practiceMicAlreadyOk(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      localStorage.getItem(PRACTICE_MIC_OK_KEY) === "1" ||
      sessionStorage.getItem(PRACTICE_MIC_OK_KEY) === "1"
    );
  } catch {
    return false;
  }
}

function markPracticeMicOk(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PRACTICE_MIC_OK_KEY, "1");
  } catch {
    /* ignore */
  }
}

/** Mic permission already granted: skip the check screen too. */
async function micPermissionGranted(): Promise<boolean> {
  try {
    const status = await navigator.permissions?.query({
      name: "microphone" as PermissionName,
    });
    return status?.state === "granted";
  } catch {
    return false;
  }
}

const GUIDE_OPEN_KEY = "ielts_speaking_guide_open_v1";

function partFromSegmentKind(kind: ExamSegmentKind | undefined): SpeakingPart | null {
  if (!kind) return null;
  if (kind === "part1") return "1";
  if (kind === "part2_prep" || kind === "part2_speak") return "2";
  return "3";
}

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
  practiceOnly = false,
  practicePlayPartIntro = false,
  practiceBatch,
}: {
  exam: GeneratedSpeakingExam;
  onExit: () => void;
  onComplete?: () => void;
  /** embedded = inline card (sidebar stays); fullscreen = legacy overlay */
  variant?: "embedded" | "fullscreen";
  /** Single Cam question — conversation UI + AI score for this question only. */
  practiceOnly?: boolean;
  /** Single-question practice: part welcome on Q1 of each part only. */
  practicePlayPartIntro?: boolean;
  /**
   * Single-question practice inside a part: answers pile up across questions and
   * are scored together ("Score Part 1") instead of one AI call per question.
   */
  practiceBatch?: {
    partLabel: string;
    /** Answers already given to other questions of this part. */
    earlierAnswers: MockScoreQuestionInput[];
    onAnswers: (answers: MockScoreQuestionInput[]) => void;
    /** Open the next question of the part; absent on the last one. */
    onNext?: () => void;
    /** The part was scored: clear its pile. */
    onScored: () => void;
    /** Redo: drop these answers from the pile. */
    onDiscard?: (questionIds: string[]) => void;
  };
}) {
  const { t, locale } = useI18n();
  const segments = buildSpeakingExamSegments(exam);
  const total = segments.length;
  const recordingTotal = uniqueMockQuestionsFromSegments(segments).length;

  const [examinerVoice, setExaminerVoice] = useState<ExaminerVoiceMode>("browser");
  const [phase, setPhase] = useState<SpeakingExamPhase>("ready");
  const [micPrecheckDone, setMicPrecheckDone] = useState(false);
  const [micPrecheckHydrated, setMicPrecheckHydrated] = useState(false);
  const [starting, setStarting] = useState(false);
  const [segmentIndex, setSegmentIndex] = useState(0);
  const [activeSegment, setActiveSegment] = useState<
    (typeof segments)[number] | null
  >(null);
  const [recordingQuestionIndex, setRecordingQuestionIndex] = useState<
    number | null
  >(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [awaitingManualStart, setAwaitingManualStart] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadSkippedCount, setUploadSkippedCount] = useState(0);
  const [uploadDoneCount, setUploadDoneCount] = useState(0);
  const [uploadTotal, setUploadTotal] = useState(0);
  const [canSkipUpload, setCanSkipUpload] = useState(false);
  const [mockResult, setMockResult] = useState<MockScoreAggregate | null>(null);
  /** Quick practice: the answer is shown at once; AI scoring only when asked. */
  const [practiceAnswers, setPracticeAnswers] = useState<MockScoreQuestionInput[] | null>(null);
  const [practiceScoring, setPracticeScoring] = useState(false);
  const [practiceScoreError, setPracticeScoreError] = useState<string | null>(null);
  /** Uploads still running: server transcripts may replace the live ones. */
  const [practiceRefining, setPracticeRefining] = useState(false);
  const [scoringTotal, setScoringTotal] = useState(0);
  const [scoringDone, setScoringDone] = useState(0);
  const [convoTurns, setConvoTurns] = useState<ExamConvoTurn[]>([]);
  const [listening, setListening] = useState(false);
  const [replayingQuestion, setReplayingQuestion] = useState(false);
  const [part2GuideType, setPart2GuideType] = useState<Part2TopicType>("experience");
  const [guideQuestionMeta, setGuideQuestionMeta] = useState<{
    questionId: string;
    questionText: string;
    topicId: string;
    part: SpeakingPart;
  } | null>(null);

  const cancelledRef = useRef(false);
  const prevPhaseRef = useRef<SpeakingExamPhase>("ready");
  const micBoostRef = useRef<BoostedMicSession | null>(null);
  const transcriptLogRef = useRef<SpeakingExamTranscriptLog>(
    createSpeakingExamTranscriptLog(),
  );
  const speechCaptureActiveRef = useRef(false);
  /** Recording from built-in mic because default is AirPods → skip live captions. */
  const avoidBrowserSpeechRef = useRef(false);
  const activeRecordingSegmentKeyRef = useRef<string | null>(null);
  const examControlsRef = useRef({
    skipExaminer: false,
    finishSegment: false,
    finishExamEarly: false,
    startSegment: false,
    skipUploadWait: false,
  });
  const speechApiRef = useRef<ReturnType<typeof useBrowserSpeechInput> | null>(
    null,
  );

  const [liveTranscript, setLiveTranscript] = useState("");

  const syncLiveTranscript = useCallback(() => {
    const key = activeRecordingSegmentKeyRef.current;
    if (!practiceOnly || !key) return;
    setLiveTranscript(
      segmentTranscriptText(transcriptLogRef.current, key),
    );
  }, [practiceOnly]);

  const speech = useBrowserSpeechInput({
    lang: "en-US",
    beeps: false,
    assumeMicGranted: true,
    onAppendFinal: (chunk) => {
      if (!speechCaptureActiveRef.current) return;
      if (appendSpeakingExamSpeech(transcriptLogRef.current, chunk)) {
        syncLiveTranscript();
      }
    },
  });
  speechApiRef.current = speech;

  useEffect(() => {
    let cancelled = false;
    if (practiceMicAlreadyOk()) {
      setMicPrecheckDone(true);
      setMicPrecheckHydrated(true);
      return;
    }
    void micPermissionGranted().then((granted) => {
      if (cancelled) return;
      if (granted) {
        markPracticeMicOk();
        setMicPrecheckDone(true);
      }
      setMicPrecheckHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** Hints (framework, sample answers) are hidden until asked for: quick practice first. */
  const [guideOpen, setGuideOpen] = useState(false);
  useEffect(() => {
    try {
      setGuideOpen(localStorage.getItem(GUIDE_OPEN_KEY) === "1");
    } catch {
      /* ignore */
    }
  }, []);
  const toggleGuide = useCallback(() => {
    setGuideOpen((open) => {
      const next = !open;
      try {
        localStorage.setItem(GUIDE_OPEN_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (phase !== "upload") {
      setCanSkipUpload(false);
      return;
    }
    const timer = setTimeout(() => setCanSkipUpload(true), 20_000);
    return () => clearTimeout(timer);
  }, [phase]);

  const releaseMic = useCallback(() => {
    micBoostRef.current?.dispose();
    micBoostRef.current = null;
  }, []);

  const segment = activeSegment ?? segments[segmentIndex] ?? null;

  // Single-question practice goes straight to the question (no "Welcome… Part one").
  const skipExaminerIntros = shouldSkipExaminerIntros(segments, {
    singleQuestionPractice: practiceOnly,
    playPartIntro: practiceOnly ? false : practicePlayPartIntro,
  });
  const examinerOpts = useMemo(
    () => ({ practiceOnly: skipExaminerIntros }),
    [skipExaminerIntros],
  );

  const resetExamControls = useCallback(() => {
    examControlsRef.current = {
      skipExaminer: false,
      finishSegment: false,
      finishExamEarly: false,
      startSegment: false,
      skipUploadWait: false,
    };
  }, []);

  const skipExaminer = useCallback(() => {
    examControlsRef.current.skipExaminer = true;
    stopExaminerSpeech();
  }, []);

  const finishAnswer = useCallback(() => {
    examControlsRef.current.finishSegment = true;
  }, []);

  const startSegmentTimer = useCallback(() => {
    examControlsRef.current.startSegment = true;
  }, []);

  const finishMockEarly = useCallback(() => {
    if (practiceOnly) return;
    const ok = window.confirm(t("speakingExamRunnerFinishEarlyConfirm"));
    if (!ok) return;
    examControlsRef.current.finishExamEarly = true;
    examControlsRef.current.finishSegment = true;
    stopExaminerSpeech();
  }, [practiceOnly, t]);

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

  const practiceBatchRef = useRef(practiceBatch);
  /** Bumped on Redo so a late upload of the discarded take is ignored. */
  const practiceTakeRef = useRef(0);
  useEffect(() => {
    practiceBatchRef.current = practiceBatch;
  }, [practiceBatch]);

  /** This answer plus earlier ones from the same part (newest take wins). */
  const practiceToScore = useMemo(() => {
    const current = practiceAnswers ?? [];
    const ids = new Set(current.map((a) => a.questionId));
    const earlier = (practiceBatch?.earlierAnswers ?? []).filter((a) => !ids.has(a.questionId));
    return [...earlier, ...current];
  }, [practiceAnswers, practiceBatch?.earlierAnswers]);

  const withEarlierAnswers = useCallback((current: MockScoreQuestionInput[]) => {
    const ids = new Set(current.map((a) => a.questionId));
    const earlier = (practiceBatchRef.current?.earlierAnswers ?? []).filter((a) => !ids.has(a.questionId));
    return [...earlier, ...current];
  }, []);

  const practiceJobRef = useRef<SpeakingScoreJob | null>(null);

  /**
   * Scoring starts by itself once the last answer is in, and goes on when the learner leaves
   * (Done, ×): there is no "Score" button to miss and no score to lose.
   */
  const startPracticeScoring = useCallback(
    (answers: MockScoreQuestionInput[], refined: Promise<MockScoreQuestionInput[]>) => {
      const job: SpeakingScoreJob = { cancelled: false, left: false };
      practiceJobRef.current = job;
      const batch = practiceBatchRef.current;
      const here = () => !job.cancelled && !job.left;
      setPracticeScoring(true);
      setPracticeScoreError(null);
      setScoringDone(0);
      setScoringTotal(0);
      void runSpeakingScoreJob({
        job,
        answers: refined.then(withEarlierAnswers),
        fallback: withEarlierAnswers(answers),
        locale: locale === "vi" ? "vi" : "en",
        finished: !batch,
        onProgress: (done, total) => {
          if (!here()) return;
          setScoringDone(done);
          setScoringTotal(total);
        },
      })
        .then((result) => {
          if (!result) return;
          batch?.onScored();
          if (here()) setMockResult(result);
        })
        .catch((e) => {
          console.error("practice score", e);
          if (here()) setPracticeScoreError(t("speakingMockScoreFailed"));
        })
        .finally(() => {
          if (here()) setPracticeScoring(false);
        });
    },
    [locale, t, withEarlierAnswers],
  );

  const refreshExaminerVoice = useCallback(() => {
    void resolveExaminerVoiceMode().then((mode) => setExaminerVoice(mode));
  }, []);

  useEffect(() => {
    refreshExaminerVoice();
  }, [refreshExaminerVoice]);

  useEffect(() => {
    const onVoiceChange = () => refreshExaminerVoice();
    window.addEventListener(TTS_VOICE_CHANGE_EVENT, onVoiceChange);
    return () => window.removeEventListener(TTS_VOICE_CHANGE_EVENT, onVoiceChange);
  }, [refreshExaminerVoice]);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (practiceJobRef.current) practiceJobRef.current.left = true;
      stopExaminerSpeech();
      speechApiRef.current?.stop({ withEndBeep: false });
      releaseMic();
    };
  }, [releaseMic]);

  const runExam = useCallback(async () => {
    if (starting) return;

    cancelledRef.current = false;
    resetExamControls();
    setStarting(true);
    setError(null);
    setUploadSkippedCount(0);
    setMockResult(null);
    setPracticeAnswers(null);
    setPracticeScoreError(null);
    setGuideQuestionMeta(null);
    setScoringTotal(0);
    setScoringDone(0);
    transcriptLogRef.current = createSpeakingExamTranscriptLog();
    speechCaptureActiveRef.current = false;
    activeRecordingSegmentKeyRef.current = null;
    setConvoTurns([]);
    setListening(false);
    setSegmentIndex(0);
    setActiveSegment(null);
    prevPhaseRef.current = "ready";

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(t("voiceNotSupported"));
      setPhase("error");
      setStarting(false);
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
      setStarting(false);
      return;
    }

    // Opening the mic switches Bluetooth headsets to call mode; audio played in
    // the next ~second is lost, which cut off the start of the first question.
    // Resolve the examiner voice in the same pause (state may still be stale).
    const [resolvedVoice] = await Promise.all([
      resolveExaminerVoiceMode().catch(() => examinerVoice),
      new Promise((r) => window.setTimeout(r, 1200)),
    ]);
    if (cancelledRef.current) {
      setStarting(false);
      return;
    }
    setExaminerVoice(resolvedVoice);
    setStarting(false);

    const mic = micBoostRef.current!;
    avoidBrowserSpeechRef.current = shouldAvoidDefaultMicConsumers(mic.rawStream);
    const voiceMode: ExaminerVoiceMode =
      resolvedVoice !== "off" ? resolvedVoice : "off";

    await runSpeakingExamMachine({
      exam,
      micSession: mic,
      examinerEnabled: voiceMode !== "off",
      examinerVoice: voiceMode,
      locale: locale === "vi" ? "vi" : "en",
      cancelled: () => cancelledRef.current,
      practiceOnly,
      practicePlayPartIntro: practiceOnly ? false : practicePlayPartIntro,
      controls: {
        shouldSkipExaminer: () => examControlsRef.current.skipExaminer,
        shouldFinishSegment: () => examControlsRef.current.finishSegment,
        shouldFinishExamEarly: () => examControlsRef.current.finishExamEarly,
        clearSkipExaminer: () => {
          examControlsRef.current.skipExaminer = false;
        },
        clearFinishSegment: () => {
          examControlsRef.current.finishSegment = false;
        },
        shouldStartSegment: () => examControlsRef.current.startSegment,
        shouldSkipUploadWait: () => examControlsRef.current.skipUploadWait,
        clearStartSegment: () => {
          examControlsRef.current.startSegment = false;
        },
      },
      t: (key) => t(key as TranslationKey),
      scoreMock: (questions, onProgress) =>
        scoreMockQuestionsWithProgress(
          questions,
          locale === "vi" ? "vi" : "en",
          onProgress,
        ).then((result) => {
          void recordSpeakingResult(result, { finished: false, daily: true });
          void logSpeakingMistakes(result);
          return result;
        }),
      getSegmentTranscript: (segmentKey) =>
        segmentTranscriptText(transcriptLogRef.current, segmentKey),
      handlers: {
        onConvoTurn: (turn) => {
          setConvoTurns((prev) => [
            ...prev,
            {
              id: turn.id,
              role: turn.role,
              text: turn.text,
            },
          ]);
        },
        onContext: (ctx) => {
          const seg = ctx.segment;
          const recordingNow =
            ctx.phase === "segment" &&
            Boolean(seg?.recordsAudio) &&
            !ctx.awaitingManualStart;

          if (prevPhaseRef.current !== "examiner" && ctx.phase === "examiner") {
            examControlsRef.current.skipExaminer = false;
          }
          if (prevPhaseRef.current === "segment" && ctx.phase !== "segment") {
            examControlsRef.current.finishSegment = false;
          }
          if (prevPhaseRef.current !== "segment" && ctx.phase === "segment") {
            examControlsRef.current.finishSegment = false;
            examControlsRef.current.startSegment = false;
          }

          setAwaitingManualStart(Boolean(ctx.awaitingManualStart));

          if (recordingNow && seg) {
            if (activeRecordingSegmentKeyRef.current !== seg.segmentKey) {
              activeRecordingSegmentKeyRef.current = seg.segmentKey;
              beginSpeakingExamSegment(transcriptLogRef.current, seg);
              syncLiveTranscript();
            }
            speechCaptureActiveRef.current = true;
            const api = speechApiRef.current;
            if (
              api?.supported &&
              !api.listening &&
              !avoidBrowserSpeechRef.current
            ) {
              void api.start();
            }
          } else {
            if (activeRecordingSegmentKeyRef.current) {
              activeRecordingSegmentKeyRef.current = null;
              speechApiRef.current?.flushInterim();
              endSpeakingExamSegment(transcriptLogRef.current);
              syncLiveTranscript();
            }
            speechCaptureActiveRef.current = false;
            speechApiRef.current?.stop({ withEndBeep: false });
          }

          if (
            practiceOnly &&
            prevPhaseRef.current === "examiner" &&
            ctx.phase === "segment" &&
            seg
          ) {
            const isPart2Practice =
              practiceOnly &&
              skipExaminerIntros &&
              (seg.kind === "part2_prep" || seg.kind === "part2_speak");
            if (!isPart2Practice) {
              const isPart2Seg =
                seg.kind === "part2_prep" || seg.kind === "part2_speak";
              if (practiceOnly) {
                // Hero shows the question/cue — chat only logs that examiner spoke.
                if (!isPart2Seg) {
                  setConvoTurns((prev) => [
                    ...prev,
                    {
                      id: `${seg.segmentKey}:examiner`,
                      role: "examiner",
                      text: t("speakingExamRunnerConvoQuestionHeard"),
                      audioOnly: true,
                    },
                  ]);
                }
              } else {
                const { text, peekText, audioOnly } = examinerConvoText(
                  seg,
                  segments,
                  ctx.segmentIndex,
                  t,
                  examinerOpts,
                );
                setConvoTurns((prev) => [
                  ...prev,
                  {
                    id: `${seg.segmentKey}:examiner`,
                    role: "examiner",
                    text,
                    audioOnly,
                    peekText,
                  },
                ]);
              }
            }
          }

          if (
            practiceOnly &&
            prevPhaseRef.current === "segment" &&
            ctx.phase !== "segment" &&
            seg?.recordsAudio
          ) {
            const answer =
              segmentTranscriptText(transcriptLogRef.current, seg.segmentKey) ||
              "…";
            setConvoTurns((prev) => {
              const id = `${seg.segmentKey}:candidate`;
              if (prev.some((t) => t.id === id)) return prev;
              return [
                ...prev,
                {
                  id,
                  role: "candidate" as const,
                  text: answer,
                },
              ];
            });
          }

          if (
            ctx.phase === "upload" ||
            ctx.phase === "scoring" ||
            ctx.phase === "results" ||
            ctx.phase === "error"
          ) {
            stopExaminerSpeech();
            examControlsRef.current.skipExaminer = true;
          }

          if (ctx.mockResult) {
            setMockResult(ctx.mockResult);
          }

          prevPhaseRef.current = ctx.phase;
          setPhase(ctx.phase);
          setSegmentIndex(ctx.segmentIndex);
          setActiveSegment(ctx.segment);
          setRecordingQuestionIndex(ctx.recordingQuestionIndex);
          setSecondsLeft(ctx.secondsLeft);
          setListening(Boolean(ctx.listening));
          setUploadSkippedCount(ctx.uploadSkippedCount);
          setUploadDoneCount(ctx.uploadedCount + ctx.uploadSkippedCount);
          setUploadTotal(ctx.uploadTotal ?? 0);
          setScoringTotal(ctx.scoringTotal);
          setScoringDone(ctx.scoringDone);
          setError(ctx.error);
        },
        onMockResult: (result) => setMockResult(result),
        onPracticeAnswersReady: practiceOnly
          ? (answers, refined) => {
              const take = practiceTakeRef.current;
              const batch = practiceBatchRef.current;
              batch?.onAnswers(answers);
              // Mid-part: go straight to the next question; this answer keeps
              // saving in the background and joins the part pile when done.
              if (batch?.onNext && answers.length > 0) {
                void refined.then((better) => batch.onAnswers(better));
                stopExaminerSpeech();
                releaseMic();
                batch.onNext();
                return;
              }
              setPracticeAnswers(answers);
              setPracticeRefining(true);
              if (answers.length > 0) startPracticeScoring(answers, refined);
              void refined
                .then((better) => {
                  // Redo / exit meanwhile: this take was thrown away.
                  if (cancelledRef.current || take !== practiceTakeRef.current) return;
                  setPracticeAnswers((cur) => (cur === answers ? better : cur));
                  practiceBatchRef.current?.onAnswers(better);
                })
                .finally(() => setPracticeRefining(false));
            }
          : undefined,
        onUploadStats: (_uploaded, skipped) => {
          setUploadSkippedCount(skipped);
        },
      },
    });

    speechApiRef.current?.flushInterim();
    speechApiRef.current?.stop({ withEndBeep: false });
    speechCaptureActiveRef.current = false;
    stopExaminerSpeech();
    releaseMic();
  }, [
    exam,
    examinerVoice,
    locale,
    releaseMic,
    resetExamControls,
    starting,
    syncLiveTranscript,
    practiceOnly,
    practicePlayPartIntro,
    skipExaminerIntros,
    segments,
    examinerOpts,
    startPracticeScoring,
    t,
  ]);

  const practiceAutoStartedRef = useRef(false);

  /** Throw this take away (also from the part pile) and answer the question again. */
  const redoPractice = useCallback(() => {
    const ids = (practiceAnswers ?? []).map((a) => a.questionId);
    practiceTakeRef.current += 1;
    if (practiceJobRef.current) practiceJobRef.current.cancelled = true;
    setPracticeScoring(false);
    if (ids.length) practiceBatchRef.current?.onDiscard?.(ids);
    stopExaminerSpeech();
    releaseMic();
    setPracticeAnswers(null);
    setPracticeRefining(false);
    void runExam();
  }, [practiceAnswers, releaseMic, runExam]);

  const handleMicReady = useCallback(() => {
    markPracticeMicOk();
    setMicPrecheckDone(true);
  }, []);

  useEffect(() => {
    if (!practiceOnly || !micPrecheckDone || phase !== "ready" || starting) return;
    if (practiceAutoStartedRef.current) return;
    practiceAutoStartedRef.current = true;
    void runExam();
  }, [practiceOnly, micPrecheckDone, phase, starting, runExam]);

  const part2Cue =
    segment?.kind === "part2_prep" || segment?.kind === "part2_speak"
      ? parsePart2Cue(segment.question.text)
      : null;

  const inExam =
    phase === "examiner" ||
    phase === "segment" ||
    phase === "transition";

  const examinerDisplay = segment
    ? examinerDisplayForSegment(segment, segments, segmentIndex, examinerOpts)
    : null;

  const isRecording =
    Boolean(segment?.recordsAudio) &&
    phase === "segment" &&
    !awaitingManualStart;

  const isPrep = segment?.kind === "part2_prep" && phase === "segment";

  const part2CueCardText =
    part2Cue && part2Cue.question.trim()
      ? formatPart2CueCardText(part2Cue)
      : null;

  const showPersistentPart2Cue =
    inExam &&
    segment &&
    (segment.kind === "part2_prep" || segment.kind === "part2_speak") &&
    part2CueCardText;

  const fullMockMinimalPanel = !practiceOnly;
  const examHasPart2 = segments.some(
    (s) => s.kind === "part2_prep" || s.kind === "part2_speak",
  );

  const currentQuestionText =
    segment &&
    (segment.kind === "part2_prep" || segment.kind === "part2_speak") &&
    part2Cue
      ? part2CueCardText
      : segment?.question.text ?? null;

  const guidePart = partFromSegmentKind(segment?.kind);
  const activeGuideMeta =
    guideQuestionMeta ??
    (practiceOnly && segment && guidePart
      ? {
          questionId: segment.question.id,
          questionText: segment.question.text,
          topicId: segment.question.topicId,
          part: guidePart,
        }
      : null);
  const guideAvailable = practiceOnly && activeGuideMeta != null;
  const showPracticeGuide = guideAvailable && guideOpen;

  useEffect(() => {
    if (!practiceOnly || !segment || !guidePart) return;
    const questionText =
      segment.kind === "part2_prep" || segment.kind === "part2_speak"
        ? segment.question.text
        : segment.question.text;
    setGuideQuestionMeta({
      questionId: segment.question.id,
      questionText,
      topicId: segment.question.topicId,
      part: guidePart,
    });
    if (guidePart === "2") {
      setPart2GuideType(inferPart2TopicType(questionText));
    }
  }, [practiceOnly, segment, guidePart]);

  useEffect(() => {
    setLiveTranscript("");
  }, [segment?.segmentKey]);


  const replayQuestionAudio = async () => {
    if (!segment || examinerVoice === "off" || replayingQuestion) return;
    const text =
      examinerQuestionScriptForSegment(
        segment,
        segments,
        segmentIndex,
        examinerOpts,
      ) ||
      currentQuestionText ||
      segment.question.text;
    if (!text.trim()) return;
    setReplayingQuestion(true);
    stopExaminerSpeech();
    try {
      await speakExaminerScript(text, {
        rate: SPEAKING_EXAM_TIMING.examinerSpeechRate,
        timeoutMs: 60_000,
        voiceMode: examinerVoice,
      });
    } finally {
      setReplayingQuestion(false);
    }
  };

  const liveExaminerText =
    !fullMockMinimalPanel &&
    phase === "examiner" &&
    segment &&
    examinerDisplay &&
    !showPersistentPart2Cue
      ? examinerDisplay.showCueCard && part2Cue
        ? part2CueCardText
        : examinerDisplay.text ??
          (segment.kind === "part1" || segment.kind === "part3"
            ? t("speakingExamRunnerConvoQuestionHeard")
            : null)
      : null;

  const partKey = segment ? speakingPartFromSegmentKind(segment.kind) : "1";
  const partLabel =
    partKey === "1"
      ? t("speakingPart1")
      : partKey === "2"
        ? t("speakingPart2CueCard")
        : t("speakingPart3");
  const accent = speakingPartAccent(partKey);

  const upcomingPartTransition =
    phase === "transition"
      ? partTransitionAtIndex(segments, segmentIndex + 1, examinerOpts)
      : null;
  const transitionPauseHint =
    phase === "transition" && !fullMockMinimalPanel
      ? upcomingPartTransition
        ? upcomingPartTransition === "welcome_part1"
          ? `${PART_INTRO.welcome_mock} ${PART_INTRO.welcome_part1}`
          : PART_INTRO[upcomingPartTransition]
        : t("speakingExamRunnerConvoPause")
      : null;

  const embeddedShell =
    "flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-md ring-1 ring-zinc-200/60 dark:border-zinc-800 dark:bg-zinc-900 dark:ring-zinc-700/50";

  const showResults = phase === "results";
  const micPrecheckActive =
    phase === "ready" && micPrecheckHydrated && !micPrecheckDone;

  const shellClass =
    variant === "fullscreen"
      ? "fixed inset-0 z-[70] flex flex-col bg-zinc-100 dark:bg-zinc-950"
      : practiceOnly
        ? micPrecheckActive
          ? `${embeddedShell} mx-auto w-full max-w-[1000px] h-auto min-h-0`
          : `${embeddedShell} mx-auto w-full max-w-[1000px] h-[min(calc(100dvh-9rem),860px)] min-h-[620px]`
        : micPrecheckActive
          ? `${embeddedShell} h-auto min-h-[360px]`
          : `${embeddedShell} h-[min(72vh,640px)] min-h-[480px]`;

  const micPrecheckReadyPanel =
    practiceOnly && segment ? (
      <SpeakingMicReadyPreview
        partLabel={partLabel}
        partBadgeClass={accent.badge}
        questionText={segment.question.text}
        isPart2Cue={
          segment.kind === "part2_prep" || segment.kind === "part2_speak"
        }
        examinerReadyLabel={t("speakingExamMicPrecheckExaminerReady")}
        t={t}
      />
    ) : null;

  return (
    <div className={shellClass}>
      {!showResults ? (
        <>
          <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-zinc-200 px-4 dark:border-zinc-700 sm:px-6">
            <div className="flex min-w-0 items-center gap-2">
              {!(practiceOnly && inExam && showPracticeGuide) ? (
                <span
                  className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    phase === "ready"
                      ? "bg-zinc-200 text-zinc-800 dark:bg-zinc-700 dark:text-zinc-100"
                      : accent.badge
                  }`}
                >
                  {phase === "ready"
                    ? practiceOnly
                      ? t("speakingCamQuestionPractice")
                      : t("speakingExamContinuous")
                    : partLabel}
                </span>
              ) : null}
              {inExam && segment ? (
                <span className="truncate text-sm text-zinc-500 dark:text-zinc-400">
                  {recordingQuestionIndex != null
                    ? t("speakingExamRunnerRecordingProgress")
                        .replace("{current}", String(recordingQuestionIndex))
                        .replace("{total}", String(recordingTotal))
                    : t("speakingExamRunnerProgress")
                        .replace("{current}", String(segmentIndex + 1))
                        .replace("{total}", String(total))}
                </span>
              ) : (
                <span className="truncate text-sm text-zinc-500 dark:text-zinc-400">
                  {practiceOnly
                    ? t("speakingCamQuestionPracticeSubtitle")
                    : t("mockExamTitle")}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={exitRunner}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
              aria-label={t("ariaClose")}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col px-4 py-4 sm:px-6 sm:py-5">
            {phase === "ready" && !micPrecheckHydrated ? (
              <div className="flex flex-1 flex-col items-center justify-center text-center">
                <Loader2 className="h-8 w-8 animate-spin text-zinc-500" />
              </div>
            ) : null}
            {micPrecheckActive ? (
              <MeetsMicPrecheck
                compact
                readyPanel={micPrecheckReadyPanel ?? undefined}
                micStatusLabel={practiceOnly ? t("speakingExamMicPrecheckMicStatus") : undefined}
                primaryActionLabel={
                  practiceOnly
                    ? t("speakingCamQuestionPracticeStart")
                    : t("speakingExamMicPrecheckContinue")
                }
                onReady={handleMicReady}
              />
            ) : null}
            {phase === "ready" && micPrecheckDone && practiceOnly ? (
              <div className="flex flex-1 flex-col items-center justify-center text-center">
                <Loader2 className="h-8 w-8 animate-spin text-zinc-500" />
                <p className="mt-3 text-sm text-zinc-500">
                  {t("loadingDots")}
                </p>
              </div>
            ) : null}
            {phase === "ready" && micPrecheckDone && !practiceOnly ? (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center text-center">
                <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-zinc-200/80 bg-gradient-to-br from-zinc-50 via-white to-sky-50/60 px-6 py-6 shadow-inner dark:border-zinc-700/80 dark:from-zinc-900 dark:via-zinc-900 dark:to-sky-950/30">
                  <div
                    className="pointer-events-none absolute -left-10 -top-10 h-36 w-36 rounded-full bg-sky-200/35 blur-3xl dark:bg-sky-800/20"
                    aria-hidden
                  />
                  <div
                    className="pointer-events-none absolute -bottom-8 -right-8 h-32 w-32 rounded-full bg-amber-200/30 blur-3xl dark:bg-amber-900/15"
                    aria-hidden
                  />
                  <div className="relative flex items-start justify-center gap-8 sm:gap-12">
                    <SpeakingParticipantTile
                      role="examiner"
                      label={t("speakingExamRunnerExaminerLabel")}
                      isSpeaking={false}
                      examinerImageSrc={EXAMINER_AVATAR_SRC}
                    />
                    <div className="flex shrink-0 flex-col items-center self-center pt-8">
                      <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-zinc-400 ring-1 ring-zinc-200/80 dark:bg-zinc-800/80 dark:text-zinc-500 dark:ring-zinc-600/60">
                        vs
                      </span>
                    </div>
                    <SpeakingParticipantTile
                      role="candidate"
                      label={t("speakingExamRunnerCandidateLabel")}
                      isSpeaking={false}
                    />
                  </div>
                </div>
                <p className="mt-6 max-w-md text-sm text-zinc-600 dark:text-zinc-400">
                  {t("speakingExamRunnerIntro")}
                </p>
                <p className="mt-2 max-w-md text-xs text-zinc-500 dark:text-zinc-400">
                  {t("speakingExamRunnerCantHearHint")}
                </p>
                <ul className="mt-3 space-y-1 text-xs text-zinc-500">
                  <li>· {t("speakingExamRunnerIntroPart1Budget")}</li>
                  {examHasPart2 ? (
                    <li>· {t("speakingExamRunnerIntroPart2")}</li>
                  ) : null}
                  <li>· {t("speakingExamRunnerIntroPart3Budget")}</li>
                </ul>
                <button
                  type="button"
                  disabled={starting}
                  onClick={() => void runExam()}
                  className="mt-8 inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-6 py-3 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
                >
                  {starting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t("loadingDots")}
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" />
                      {t("speakingExamRunnerStart")}
                    </>
                  )}
                </button>
              </div>
            ) : null}

            {inExam && !segment ? (
              <div className="flex flex-1 flex-col items-center justify-center text-center">
                <Loader2 className="h-8 w-8 animate-spin text-zinc-500" />
                <p className="mt-3 text-sm text-zinc-500">
                  {phase === "examiner"
                    ? t("speakingExamRunnerExaminer")
                    : t("speakingExamRunnerConvoPause")}
                </p>
              </div>
            ) : null}

            {inExam && segment ? (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                {showPracticeGuide ? (
                  <SpeakingPracticeQuestionHero
                    partLabel={partLabel}
                    partBadgeClass={accent.badge}
                    questionText={segment.question.text}
                    isPart2Cue={
                      segment.kind === "part2_prep" ||
                      segment.kind === "part2_speak"
                    }
                    t={t}
                  />
                ) : null}

                <div
                  className={
                    showPracticeGuide
                      ? "grid min-h-0 flex-1 grid-rows-[auto_1fr] gap-0 overflow-hidden lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] lg:grid-rows-1 lg:gap-5"
                      : "flex min-h-0 flex-1 flex-col gap-3"
                  }
                >
                  {showPracticeGuide && activeGuideMeta ? (
                    <div className="flex min-h-0 flex-col overflow-hidden border-b border-zinc-200/90 pb-4 dark:border-zinc-700/80 lg:max-h-none lg:border-b-0 lg:border-r lg:border-zinc-200/90 lg:pr-5 lg:pb-0 dark:lg:border-zinc-700/80">
                      <SpeakingGuidePanel
                        part={activeGuideMeta.part}
                        questionId={activeGuideMeta.questionId}
                        questionText={activeGuideMeta.questionText}
                        topicId={activeGuideMeta.topicId}
                        locale={locale}
                        t={t}
                        mode="prep"
                        part2Type={part2GuideType}
                        onPart2TypeChange={setPart2GuideType}
                        hideQuestion
                        practiceLayout
                      />
                    </div>
                  ) : null}

                  <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                    {guideAvailable ? (
                      <div className="flex shrink-0 justify-end pb-2">
                        <button
                          type="button"
                          onClick={toggleGuide}
                          aria-pressed={guideOpen}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                            guideOpen
                              ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
                              : "border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          }`}
                        >
                          <Lightbulb className="h-3.5 w-3.5" aria-hidden />
                          {guideOpen ? "Hide hints" : "Hints"}
                        </button>
                      </div>
                    ) : null}
                    <SpeakingExamConversation
                      turns={convoTurns}
                      showHistory={practiceOnly}
                      variant={practiceOnly ? "practiceChat" : "default"}
                      countdownSec={
                        !practiceOnly &&
                        phase === "segment" &&
                        secondsLeft > 0
                          ? secondsLeft
                          : undefined
                      }
                      countdownMode={
                        !practiceOnly &&
                        phase === "segment" &&
                        secondsLeft > 0
                          ? isPrep
                            ? "prep"
                            : "speak"
                          : undefined
                      }
                      contentMode={
                        fullMockMinimalPanel ? "cueCardOnly" : "conversation"
                      }
                      liveExaminerActive={phase === "examiner"}
                      liveExaminerText={liveExaminerText}
                      persistentCueCardText={
                        showPersistentPart2Cue ? part2CueCardText : null
                      }
                      liveCandidateActive={
                        phase === "segment" &&
                        !awaitingManualStart &&
                        (isRecording || isPrep)
                      }
                      liveCandidateText={
                        practiceOnly ? liveTranscript : ""
                      }
                      liveCandidateEmptyHint={
                        isPrep
                          ? t("speakingExamRunnerPrep")
                          : t("speakingPracticeWaitingAnswer")
                      }
                      pauseHint={transitionPauseHint}
                      examinerImageSrc={EXAMINER_AVATAR_SRC}
                      examinerLabel={t("speakingExamRunnerExaminerLabel")}
                      candidateLabel={t("speakingExamRunnerCandidateLabel")}
                    />

                    {practiceOnly ? (
                      <SpeakingPracticeActionBar
                        phase={phase}
                        secondsLeft={secondsLeft}
                        isPrep={isPrep}
                        awaitingManualStart={awaitingManualStart}
                        listening={listening}
                        replayingQuestion={replayingQuestion}
                        examinerVoiceOff={examinerVoice === "off"}
                        onStartAnswer={skipExaminer}
                        onStartTimer={startSegmentTimer}
                        onFinishAnswer={finishAnswer}
                        onReplay={() => void replayQuestionAudio()}
                        startTimerAriaLabel={t(
                          "speakingExamRunnerStartTimerAria",
                        ).replace("{time}", formatCountdown(secondsLeft))}
                        t={t}
                      />
                    ) : (
                      <div className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-zinc-200/80 bg-white/95 px-0.5 pt-2 backdrop-blur-sm dark:border-zinc-700/80 dark:bg-zinc-900/95">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          {phase === "segment" && secondsLeft > 0 ? (
                            <span
                              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold font-mono tabular-nums ${
                                isPrep
                                  ? "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                                  : "border border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
                              }`}
                            >
                              <Timer className="h-3.5 w-3.5 opacity-70" />
                              {formatCountdown(secondsLeft)}
                            </span>
                          ) : phase === "segment" && listening ? (
                            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                              <span className="relative flex h-2 w-2">
                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                                <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
                              </span>
                              {t("speakingExamRunnerListening")}
                            </span>
                          ) : phase === "segment" ? (
                            <span className="shrink-0 text-xs text-zinc-400">
                              {awaitingManualStart
                                ? t("speakingExamRunnerTapTimerWhenReady")
                                : t("speakingExamRunnerConvoYourTurn")}
                            </span>
                          ) : (
                            <span className="shrink-0 text-xs text-zinc-400">
                              {phase === "examiner"
                                ? t("speakingExamRunnerExaminer")
                                : t("speakingExamRunnerConvoPause")}
                            </span>
                          )}
                          {(isRecording || isPrep) && currentQuestionText ? (
                            <SpeakingQuestionPeek
                              questionText={currentQuestionText}
                              label={t("speakingExamRunnerCurrentQuestion")}
                              hint={t("speakingExamRunnerReadIfNoAudio")}
                            />
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={finishMockEarly}
                            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-amber-300/80 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-950/60"
                          >
                            {t("speakingExamRunnerFinishEarly")}
                          </button>
                          {examinerVoice !== "off" &&
                          (phase === "examiner" || isRecording || isPrep) ? (
                            <button
                              type="button"
                              disabled={replayingQuestion}
                              onClick={() => void replayQuestionAudio()}
                              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
                            >
                              {replayingQuestion ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Volume2 className="h-3.5 w-3.5" />
                              )}
                              {t("speakingExamRunnerReplayQuestion")}
                            </button>
                          ) : null}
                          {phase === "examiner" ? (
                            <button
                              type="button"
                              onClick={skipExaminer}
                              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-4 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
                            >
                              {t("speakingExamRunnerSkipExaminer")}
                            </button>
                          ) : isRecording || (isPrep && !awaitingManualStart) ? (
                            <button
                              type="button"
                              onClick={finishAnswer}
                              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-zinc-900 px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900"
                            >
                              {t("speakingExamRunnerFinishAnswer")}
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : null}

            {phase === "upload" && (
              <div className="flex flex-1 flex-col items-center justify-center text-center">
                <Loader2 className="h-9 w-9 animate-spin text-zinc-600 dark:text-zinc-300" />
                <p className="mt-4 text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  {t("speakingExamRunnerUploading")}
                </p>
                {uploadTotal > 0 ? (
                  <p className="mt-1 text-xs text-zinc-500">
                    {t("speakingExamRunnerUploadProgress")
                      .replace("{done}", String(Math.min(uploadDoneCount, uploadTotal)))
                      .replace("{total}", String(uploadTotal))}
                  </p>
                ) : null}
                {canSkipUpload &&
                uploadDoneCount - uploadSkippedCount > 0 &&
                uploadDoneCount < uploadTotal ? (
                  <button
                    type="button"
                    onClick={() => {
                      examControlsRef.current.skipUploadWait = true;
                      setCanSkipUpload(false);
                    }}
                    className="mt-5 rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    {t("speakingExamRunnerSkipUpload")}
                  </button>
                ) : null}
              </div>
            )}

            {phase === "scoring" && (
              <div className="flex flex-1 flex-col items-center justify-center text-center">
                <Loader2 className="h-9 w-9 animate-spin text-zinc-600 dark:text-zinc-300" />
                <p className="mt-4 text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  {t("speakingExamRunnerScoring")}
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  {t("speakingExamRunnerScoringProgress")
                    .replace("{done}", String(scoringDone))
                    .replace("{total}", String(scoringTotal))}
                </p>
              </div>
            )}

            {phase === "error" && error && (
              <div className="flex flex-1 flex-col items-center justify-center text-center">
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
          </div>
        </>
      ) : (
        <>
          <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-200 px-5 pb-4 pt-1 dark:border-zinc-700">
            <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
              {practiceOnly && !mockResult
                ? "Your answer"
                : t(
                    practiceOnly
                      ? "speakingCamPracticeResultsTitle"
                      : "speakingMockResultsTitle",
                  )}
            </span>
            <button
              type="button"
              onClick={exitRunner}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
              aria-label={t("ariaClose")}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
            {mockResult ? (
              <SpeakingMockResults
                result={mockResult}
                uploadSkippedCount={uploadSkippedCount}
                onClose={finishResults}
                variant={
                  practiceOnly && mockResult.questions.length <= 1 ? "singleQuestion" : "mock"
                }
              />
            ) : practiceAnswers ? (
              <div className="mx-auto flex max-w-2xl flex-col gap-4">
                {(practiceBatch ? practiceToScore : practiceAnswers).map((a) => (
                  <div
                    key={a.questionId}
                    className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-700 dark:bg-zinc-800/40"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                      {a.questionText}
                    </p>
                    <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-zinc-800 dark:text-zinc-100">
                      {a.transcript?.trim() ||
                        (practiceRefining ||
                        !(practiceAnswers ?? []).some((c) => c.questionId === a.questionId)
                          ? "Transcribing your answer…"
                          : "(nothing heard)")}
                    </p>
                  </div>
                ))}
                {practiceScoreError ? (
                  <p className="text-sm text-red-600 dark:text-red-400">{practiceScoreError}</p>
                ) : null}
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={redoPractice}
                    title="Discard this recording and answer again"
                    className="mr-auto inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-60 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden />
                    Redo
                  </button>
                  {practiceScoring ? (
                    <p className="inline-flex items-center gap-1.5 text-sm text-zinc-600 dark:text-zinc-300">
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      {scoringTotal > 0 ? `Scoring ${scoringDone}/${scoringTotal}…` : "Saving your answers…"} You can
                      leave, the score will be saved.
                    </p>
                  ) : practiceScoreError ? (
                    <button
                      type="button"
                      onClick={() => startPracticeScoring(practiceAnswers, Promise.resolve(practiceAnswers))}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      Score again
                    </button>
                  ) : null}
                  {practiceBatch?.onNext ? (
                    <>
                      <button
                        type="button"
                        onClick={finishResults}
                        className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-60 dark:text-zinc-300 dark:hover:bg-zinc-800"
                      >
                        Done
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          stopExaminerSpeech();
                          releaseMic();
                          practiceBatch.onNext?.();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                      >
                        Next question
                        <ArrowRight className="h-4 w-4" aria-hidden />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={finishResults}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                    >
                      Done
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex min-h-[min(40vh,320px)] flex-col items-center justify-center text-center">
                <Loader2 className="h-9 w-9 animate-spin text-zinc-600 dark:text-zinc-300" />
                <p className="mt-4 text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  {t("speakingExamRunnerScoring")}
                </p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
