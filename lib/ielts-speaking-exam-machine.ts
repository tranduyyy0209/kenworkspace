import { withPartBands, type SpeakingFeedbackResult } from "@/lib/ielts-speaking-feedback";
import { speakingPartWav } from "@/lib/ielts-speaking-wav";
import type {
  MockScoreAggregate,
  MockScoreQuestionInput,
  MockScoredQuestion,
} from "@/lib/ielts-speaking-mock-score";
import {
  aggregateMockScores,
  buildMockScoreInputsFromSegments,
  mergeMockScoreResults,
  recordingQuestionIndexForSegment,
  uniqueMockQuestionsFromSegments,
} from "@/lib/ielts-speaking-mock-score";
import {
  buildSpeakingExamSegments,
  SPEAKING_EXAM_TIMING,
  isConversationalExamMode,
  type ExamSegment,
  type GeneratedSpeakingExam,
} from "@/lib/ielts-speaking-exam-segments";
import { runConversationalSpeakingExam } from "@/lib/ielts-speaking-conversational-exam";
import {
  waitForCandidateTurn,
  waitSegmentTimer,
  type TurnEndReason,
} from "@/lib/ielts-speaking-turn-wait";
import {
  examinerIntroScriptForSegment,
  examinerQuestionScriptForSegment,
  prefetchExaminerScript,
  shouldSkipExaminerIntros,
  speakExaminerScript,
  stopExaminerSpeech,
  type ExaminerVoiceMode,
} from "@/lib/ielts-speaking-examiner-tts";
import { playBeep } from "@/lib/beep";
import {
  setBoostedMicEnabled,
  startSegmentRecording,
  uploadSpeakingClip,
  type BoostedMicSession,
} from "@/lib/ielts-speaking-recorder";
import { saveDraft } from "@/lib/ielts-speaking-storage";
import { isCamQuestionId } from "@/lib/speaking-cam-questions";
import { parseCamQuestionMeta } from "@/lib/daily-ielts-speaking-part-mark";
import {
  persistCamMockSession,
  type CamMockConversationTurn,
} from "@/lib/speaking-cam-mock-session";

export type SpeakingExamPhase =
  | "ready"
  | "examiner"
  | "segment"
  | "upload"
  | "transition"
  | "scoring"
  | "results"
  | "done"
  | "error";

export type SpeakingExamMachineContext = {
  phase: SpeakingExamPhase;
  segmentIndex: number;
  segmentTotal: number;
  recordingQuestionIndex: number | null;
  recordingQuestionTotal: number;
  secondsLeft: number;
  uploadedCount: number;
  uploadSkippedCount: number;
  scoringTotal: number;
  scoringDone: number;
  error: string | null;
  segment: ExamSegment | null;
  /** Set with phase `results` so UI can render scores atomically. */
  mockResult?: MockScoreAggregate | null;
  /** True while candidate is speaking (hide countdown in UI). */
  listening?: boolean;
  /** Practice mode: segment entered but user must tap timer to start. */
  awaitingManualStart?: boolean;
  /** Phase `upload`: how many answers are being saved in total. */
  uploadTotal?: number;
};

export const SPEAKING_EXAM_PHASE_FLOW: Record<
  SpeakingExamPhase,
  SpeakingExamPhase[]
> = {
  ready: ["examiner", "segment", "error"],
  examiner: ["segment", "error"],
  segment: ["upload", "transition", "scoring", "results", "error"],
  upload: ["upload", "transition", "scoring", "results", "error"],
  transition: ["examiner", "segment", "scoring", "error"],
  scoring: ["results", "error"],
  results: [],
  done: [],
  error: [],
};

export type SpeakingExamMachineHandlers = {
  onContext: (ctx: SpeakingExamMachineContext) => void;
  onMockResult: (result: MockScoreAggregate) => void;
  onUploadStats?: (uploadedCount: number, uploadSkippedCount: number) => void;
  /**
   * Single-question practice: answers ready (transcripts in hand). When set, the
   * machine skips AI scoring and ends at `results` without a mockResult; the UI
   * scores on demand.
   */
  onPracticeAnswersReady?: (
    answers: MockScoreQuestionInput[],
    /** Same answers once the uploads finish (server transcript, saved audio path). */
    refined: Promise<MockScoreQuestionInput[]>,
  ) => void;
  onConvoTurn?: (turn: import("@/lib/speaking-cam-mock-session").CamMockConversationTurn) => void;
};

export type SpeakingExamControls = {
  shouldSkipExaminer: () => boolean;
  shouldFinishSegment: () => boolean;
  /** End full mock now — finish current turn then score answers recorded so far. */
  shouldFinishExamEarly?: () => boolean;
  /** Clears skip after intro so the question still plays. */
  clearSkipExaminer?: () => void;
  /** Reset after a turn ends so the next question is not skipped instantly. */
  clearFinishSegment?: () => void;
  /** Practice mode: user tapped the timer — begin countdown / recording. */
  shouldStartSegment?: () => boolean;
  clearStartSegment?: () => void;
  /** User tapped "Skip" on the saving screen — score with answers saved so far. */
  shouldSkipUploadWait?: () => boolean;
};

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  code: string,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(code)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function waitSeconds(
  totalSec: number,
  onTick: (left: number) => void,
  cancelled: () => boolean,
  shouldFinishEarly?: () => boolean,
): Promise<void> {
  return new Promise((resolve) => {
    let left = totalSec;
    onTick(left);
    const id = setInterval(() => {
      if (cancelled() || shouldFinishEarly?.()) {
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

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function waitForManualSegmentStart(
  cancelled: () => boolean,
  shouldStart: () => boolean,
): Promise<void> {
  return new Promise((resolve) => {
    const tick = () => {
      if (cancelled()) {
        resolve();
        return;
      }
      if (shouldStart()) {
        resolve();
        return;
      }
      window.setTimeout(tick, 80);
    };
    tick();
  });
}

/** TTS with skip/cancel — stopExaminerSpeech() resolves immediately. */
async function waitForExaminerSpeech(
  script: string,
  opts: Parameters<typeof speakExaminerScript>[1],
  cancelled: () => boolean,
  shouldSkip: () => boolean,
  shouldFinishEarly?: () => boolean,
): Promise<void> {
  const trimmed = script.trim();
  if (!trimmed) return;

  stopExaminerSpeech();

  const skipWatch = new Promise<void>((resolve) => {
    const tick = () => {
      if (cancelled() || shouldSkip() || shouldFinishEarly?.()) {
        stopExaminerSpeech();
        resolve();
        return;
      }
      window.setTimeout(tick, 80);
    };
    tick();
  });

  await Promise.race([speakExaminerScript(trimmed, opts), skipWatch]);
  stopExaminerSpeech();
}

export function assertStableQuestionIds(segments: ExamSegment[]): void {
  for (const seg of segments) {
    const id = seg.question.id;
    if (!id || id.length > 120) {
      throw new Error("invalid_question_id");
    }
    if (id.startsWith("cam:") && !isCamQuestionId(id)) {
      throw new Error("invalid_cam_question_id");
    }
  }
}

export type RunSpeakingExamOptions = {
  exam: GeneratedSpeakingExam;
  micSession: BoostedMicSession;
  examinerEnabled: boolean;
  examinerVoice: ExaminerVoiceMode;
  locale: "en" | "vi";
  cancelled: () => boolean;
  handlers: SpeakingExamMachineHandlers;
  scoreMock: (
    questions: MockScoreQuestionInput[],
    onProgress: (done: number, total: number) => void,
  ) => Promise<MockScoreAggregate>;
  t: (key: string) => string;
  /** Browser/live transcript captured during a recording segment (unified mock log). */
  getSegmentTranscript?: (segmentKey: string) => string;
  controls?: SpeakingExamControls;
  /** Single-question practice: save uploads only, skip mock scoring. */
  practiceOnly?: boolean;
  /** Single-question practice: play part welcome on Q1 of each part only. */
  practicePlayPartIntro?: boolean;
};

export async function runSpeakingExamMachine(
  opts: RunSpeakingExamOptions,
): Promise<"completed" | "cancelled" | "error"> {
  const {
    exam,
    micSession,
    examinerEnabled,
    examinerVoice,
    cancelled,
    handlers,
    scoreMock,
    t,
    getSegmentTranscript,
    controls,
    practiceOnly = false,
    practicePlayPartIntro = false,
  } = opts;

  if (isConversationalExamMode(practiceOnly)) {
    return runConversationalSpeakingExam(opts);
  }

  const segments = buildSpeakingExamSegments(exam);
  const segmentTotal = segments.length;
  const recordingQuestionTotal = uniqueMockQuestionsFromSegments(segments).length;

  let lastPhase: SpeakingExamPhase = "ready";

  const pushContext = (
    base: Omit<SpeakingExamMachineContext, "phase"> & {
      phase: SpeakingExamPhase;
    },
  ) => {
    const next = base.phase;
    if (next !== "error") {
      const allowed = SPEAKING_EXAM_PHASE_FLOW[lastPhase];
      if (!allowed.includes(next)) {
        console.warn(
          `speaking exam phase: ${lastPhase} -> ${next} (not in flow)`,
        );
      }
    }
    lastPhase = next;
    handlers.onContext({ ...base, phase: next });
  };

  try {
    assertStableQuestionIds(segments);
  } catch {
    pushContext({
      phase: "error",
      segmentIndex: 0,
      segmentTotal,
      recordingQuestionIndex: null,
      recordingQuestionTotal,
      secondsLeft: 0,
      uploadedCount: 0,
      uploadSkippedCount: 0,
      scoringTotal: 0,
      scoringDone: 0,
      error: t("speakingExamRunnerInvalidExam"),
      segment: null,
    });
    return "error";
  }

  let uploadedCount = 0;
  let uploadSkippedCount = 0;
  let lastUploadError = "";
  const pendingUploads: Promise<void>[] = [];
  const sessionRecordings: {
    seg: ExamSegment;
    blob: Blob;
    blobMime: string;
    fileExt: string;
    transcript: string;
  }[] = [];
  const emptyScoring = { scoringTotal: 0, scoringDone: 0 };

  const sessionAnswers = new Map<
    string,
    { transcript: string; audioPath: string }
  >();

  const queueSegmentUpload = (
    seg: ExamSegment,
    blob: Blob,
    blobMime: string,
    fileExt: string,
    liveTranscript?: string,
  ) => {
    pendingUploads.push(
      (async () => {
        try {
          const uploaded = await withTimeout(
            uploadSpeakingClip({
              blob,
              blobMime,
              fileExt,
              questionId: seg.question.id,
              questionText: seg.question.text,
              part: seg.question.part,
              topicName: seg.question.topicName,
              priorTranscript: liveTranscript,
              replacePrevious: true,
            }),
            50_000,
            "upload_timeout",
          );
          try {
            await withTimeout(
              saveDraft(seg.question.id, uploaded.transcript, {
                lastAudioPath: uploaded.audioPath,
                shareId: uploaded.shareId,
                recordingSource: practiceOnly ? "practice" : "full_mock",
              }),
              12_000,
              "save_draft_timeout",
            );
          } catch (draftErr) {
            console.warn("exam saveDraft", draftErr);
          }
          sessionAnswers.set(seg.question.id, {
            transcript: uploaded.transcript,
            audioPath: uploaded.audioPath ?? "",
          });
          uploadedCount += 1;
        } catch (e) {
          console.error("exam segment upload", e);
          if (e instanceof Error && e.message) lastUploadError = e.message;
          uploadSkippedCount += 1;
          const fallbackTranscript =
            liveTranscript?.trim() ||
            getSegmentTranscript?.(seg.segmentKey)?.trim() ||
            "";
          sessionAnswers.set(seg.question.id, {
            transcript: fallbackTranscript,
            audioPath: "",
          });
        }
        handlers.onUploadStats?.(uploadedCount, uploadSkippedCount);
      })(),
    );
  };

  const baseCtx = (seg: ExamSegment | null, i: number) => ({
    segmentIndex: i,
    segmentTotal,
    recordingQuestionIndex: recordingQuestionIndexForSegment(segments, i)?.index ?? null,
    recordingQuestionTotal,
    uploadedCount,
    uploadSkippedCount,
    ...emptyScoring,
    error: null,
    segment: seg,
  });

  for (let i = 0; i < segments.length; i++) {
    if (cancelled()) {
      stopExaminerSpeech();
      setBoostedMicEnabled(micSession, true);
      return "cancelled";
    }
    const finishExamEarly = () => controls?.shouldFinishExamEarly?.() ?? false;
    const finishTurnEarly = () =>
      finishExamEarly() || (controls?.shouldFinishSegment?.() ?? false);
    if (finishExamEarly()) break;

    const seg = segments[i]!;

    pushContext({
      phase: "examiner",
      secondsLeft: seg.durationSec,
      ...baseCtx(seg, i),
    });

    if (examinerEnabled && examinerVoice !== "off") {
      setBoostedMicEnabled(micSession, false);
      try {
        const examinerOpts = {
          practiceOnly: shouldSkipExaminerIntros(segments, {
            singleQuestionPractice: practiceOnly,
            playPartIntro: practicePlayPartIntro,
          }),
        };
        const speechOpts = {
          rate: SPEAKING_EXAM_TIMING.examinerSpeechRate,
          timeoutMs: 60_000,
          voiceMode: examinerVoice,
        };
        const shouldSkip = () => controls?.shouldSkipExaminer() ?? false;
        const shouldStopExaminer = () => finishExamEarly();

        const intro = examinerIntroScriptForSegment(
          seg,
          segments,
          i,
          examinerOpts,
        );
        const question = examinerQuestionScriptForSegment(
          seg,
          segments,
          i,
          examinerOpts,
        );

        if (intro && !shouldSkip()) {
          await waitForExaminerSpeech(
            intro,
            speechOpts,
            cancelled,
            shouldSkip,
            shouldStopExaminer,
          );
        }

        if (cancelled()) {
          stopExaminerSpeech();
          setBoostedMicEnabled(micSession, true);
          return "cancelled";
        }
        if (finishExamEarly()) break;

        if (question && !shouldSkip()) {
          await waitForExaminerSpeech(
            question,
            speechOpts,
            cancelled,
            shouldSkip,
            shouldStopExaminer,
          );
        } else if (!intro && !question) {
          stopExaminerSpeech();
        }
      } finally {
        setBoostedMicEnabled(micSession, true);
      }
      if (cancelled()) {
        stopExaminerSpeech();
        return "cancelled";
      }
    }

    if (cancelled()) {
      stopExaminerSpeech();
      return "cancelled";
    }
    if (finishExamEarly()) break;

    if (
      SPEAKING_EXAM_TIMING.handoffAfterExaminerSec > 0 &&
      !(controls?.shouldSkipExaminer?.() ?? false)
    ) {
      await sleep(SPEAKING_EXAM_TIMING.handoffAfterExaminerSec * 1000);
    }

    pushContext({
      phase: "segment",
      secondsLeft: seg.durationSec,
      awaitingManualStart: practiceOnly,
      ...baseCtx(seg, i),
    });

    if (practiceOnly) {
      await waitForManualSegmentStart(
        cancelled,
        () => controls?.shouldStartSegment?.() ?? false,
      );
      if (cancelled()) {
        stopExaminerSpeech();
        return "cancelled";
      }
      controls?.clearStartSegment?.();
      pushContext({
        phase: "segment",
        secondsLeft: seg.durationSec,
        awaitingManualStart: false,
        ...baseCtx(seg, i),
      });
    }

    if (cancelled()) {
      stopExaminerSpeech();
      return "cancelled";
    }
    if (finishExamEarly()) break;

    let stopRecording:
      | (() => Promise<{ blob: Blob; blobMime: string; fileExt: string }>)
      | null = null;

    if (seg.recordsAudio) {
      void playBeep(660, 60, 0.012);
      try {
        const session = startSegmentRecording(micSession.stream);
        stopRecording = () =>
          session.stop().then(({ blob, blobMime, fileExt }) => ({
            blob,
            blobMime,
            fileExt,
          }));
      } catch {
        pushContext({
          phase: "error",
          secondsLeft: 0,
          ...baseCtx(seg, i),
          error: t("couldNotStartMic"),
        });
        return "error";
      }
    } else {
      void playBeep(440, 60, 0.02);
    }

    // The learner is busy now: get the examiner's next lines ready.
    const nextSeg = segments[i + 1];
    if (nextSeg && examinerEnabled) {
      const nextOpts = {
        practiceOnly: shouldSkipExaminerIntros(segments, {
          singleQuestionPractice: practiceOnly,
          playPartIntro: practicePlayPartIntro,
        }),
      };
      prefetchExaminerScript(examinerIntroScriptForSegment(nextSeg, segments, i + 1, nextOpts), examinerVoice);
      prefetchExaminerScript(examinerQuestionScriptForSegment(nextSeg, segments, i + 1, nextOpts), examinerVoice);
    }

    let turnEndReason: TurnEndReason = "max_time";

    if (seg.recordsAudio) {
      turnEndReason = await waitForCandidateTurn({
        stream: micSession.stream,
        maxSec: seg.durationSec,
        silenceMs: practiceOnly
          ? SPEAKING_EXAM_TIMING.practiceSilenceEndTurnMs
          : SPEAKING_EXAM_TIMING.silenceEndTurnMs,
        minSpeechMs: SPEAKING_EXAM_TIMING.minSpeechBeforeSilenceMs,
        thinkGraceMs: practiceOnly
          ? SPEAKING_EXAM_TIMING.practiceThinkGraceMs
          : SPEAKING_EXAM_TIMING.thinkGraceMs,
        cancelled,
        shouldFinishEarly: finishTurnEarly,
        onTick: (left) => {
          pushContext({
            phase: "segment",
            secondsLeft: left,
            listening: true,
            ...baseCtx(seg, i),
          });
        },
      });
    } else {
      turnEndReason = await waitSegmentTimer(
        seg.durationSec,
        (left) => {
          pushContext({
            phase: "segment",
            secondsLeft: left,
            listening: false,
            ...baseCtx(seg, i),
          });
        },
        cancelled,
        finishTurnEarly,
      );
    }

    controls?.clearFinishSegment?.();

    if (cancelled()) {
      stopExaminerSpeech();
      return "cancelled";
    }

    if (seg.recordsAudio && stopRecording) {
      try {
        const { blob, blobMime, fileExt } = await withTimeout(
          stopRecording(),
          14_000,
          "recorder_stop_timeout",
        );
        const liveTranscript = getSegmentTranscript?.(seg.segmentKey)?.trim();
        sessionRecordings.push({
          seg,
          blob,
          blobMime,
          fileExt,
          transcript: liveTranscript ?? "",
        });
        queueSegmentUpload(seg, blob, blobMime, fileExt, liveTranscript);
      } catch (e) {
        console.error("exam segment stop/upload", e);
        uploadSkippedCount += 1;
        handlers.onUploadStats?.(uploadedCount, uploadSkippedCount);
      }
    }

    if (i < segments.length - 1 && !cancelled()) {
      const transitionSec =
        turnEndReason === "manual" ? 0 : SPEAKING_EXAM_TIMING.transitionSec;
      if (transitionSec > 0) {
        pushContext({
          phase: "transition",
          secondsLeft: transitionSec,
          ...baseCtx(seg, i),
        });
        await waitSeconds(
          transitionSec,
          (left) => {
            pushContext({
              phase: "transition",
              secondsLeft: left,
              ...baseCtx(seg, i),
            });
          },
          cancelled,
          finishExamEarly,
        );
      }
    }

    if (finishExamEarly()) {
      controls?.clearFinishSegment?.();
      break;
    }
  }

  if (cancelled()) {
    stopExaminerSpeech();
    return "cancelled";
  }

  stopExaminerSpeech();

  // Quick practice: never block on uploads (server transcription takes ~8 s per
  // answer). Show the live transcript now; refined answers follow when saved.
  if (practiceOnly && handlers.onPracticeAnswersReady) {
    const recordedIds = new Set(sessionRecordings.map((r) => r.seg.question.id));
    const buildPracticeInputs = (): MockScoreQuestionInput[] =>
      buildMockScoreInputsFromSegments(segments)
        .filter((input) => recordedIds.has(input.questionId))
        .map((input) => {
          const rec = sessionRecordings.find((r) => r.seg.question.id === input.questionId);
          const live =
            rec?.transcript.trim() ||
            (rec ? getSegmentTranscript?.(rec.seg.segmentKey)?.trim() : "") ||
            "";
          const saved = sessionAnswers.get(input.questionId);
          const stored = saved?.transcript?.trim() ?? "";
          return {
            ...input,
            sessionAnswer: true,
            transcript: stored.length > live.length ? stored : live,
            audioPath: saved?.audioPath ?? "",
          };
        });
    const refined = Promise.allSettled(pendingUploads).then(buildPracticeInputs);
    handlers.onPracticeAnswersReady(buildPracticeInputs(), refined);
    pushContext({
      phase: "results",
      segmentIndex: segments.length - 1,
      segmentTotal,
      recordingQuestionIndex: null,
      recordingQuestionTotal,
      secondsLeft: 0,
      uploadedCount,
      uploadSkippedCount,
      scoringTotal: 0,
      scoringDone: 0,
      error: null,
      segment: null,
    });
    return "completed";
  }

  const pushUploadProgress = () =>
    pushContext({
      phase: "upload",
      segmentIndex: segments.length - 1,
      segmentTotal,
      recordingQuestionIndex: null,
      recordingQuestionTotal,
      secondsLeft: 0,
      uploadedCount,
      uploadSkippedCount,
      uploadTotal: pendingUploads.length,
      scoringTotal: 0,
      scoringDone: 0,
      error: null,
      segment: null,
    });

  pushUploadProgress();

  // Wait for uploads, refreshing the "Saved n/total" counter, until all settle
  // or the user taps Skip (unfinished answers fall back to the live transcript).
  {
    let allDone = false;
    void Promise.allSettled(pendingUploads).then(() => {
      allDone = true;
    });
    let lastDone = -1;
    // Skip only takes effect once at least one answer is saved — skipping with
    // nothing saved would leave nothing to score.
    const skipRequested = () =>
      (controls?.shouldSkipUploadWait?.() ?? false) && uploadedCount > 0;
    while (!allDone && !cancelled() && !skipRequested()) {
      const done = uploadedCount + uploadSkippedCount;
      if (done !== lastDone) {
        lastDone = done;
        pushUploadProgress();
      }
      await sleep(250);
    }
  }
  if (cancelled()) {
    stopExaminerSpeech();
    return "cancelled";
  }

  const reportScoring = (done: number, total: number) => {
    pushContext({
      phase: "scoring",
      segmentIndex: segments.length - 1,
      segmentTotal,
      recordingQuestionIndex: null,
      recordingQuestionTotal,
      secondsLeft: 0,
      uploadedCount,
      uploadSkippedCount,
      scoringTotal: total,
      scoringDone: done,
      error: null,
      segment: null,
    });
  };

  for (const rec of sessionRecordings) {
    if (sessionAnswers.has(rec.seg.question.id)) continue;
    sessionAnswers.set(rec.seg.question.id, {
      transcript:
        rec.transcript.trim() ||
        getSegmentTranscript?.(rec.seg.segmentKey)?.trim() ||
        "",
      audioPath: "",
    });
  }

  const scoreInputs = buildMockScoreInputsFromSegments(segments).map(
    (input) => {
      const fromSession = sessionAnswers.get(input.questionId);
      const rec = sessionRecordings.find(
        (r) => r.seg.question.id === input.questionId,
      );
      const liveTranscript =
        rec?.transcript.trim() ||
        (rec ? getSegmentTranscript?.(rec.seg.segmentKey)?.trim() : "") ||
        "";
      const storedTranscript = fromSession?.transcript?.trim() ?? "";
      const transcript =
        liveTranscript.length >= storedTranscript.length
          ? liveTranscript
          : storedTranscript;
      return {
        ...input,
        sessionAnswer: true,
        transcript,
        audioPath: fromSession?.audioPath ?? "",
      };
    },
  );

  if (scoreInputs.length === 0) {
    pushContext({
      phase: "error",
      segmentIndex: segments.length - 1,
      segmentTotal,
      recordingQuestionIndex: null,
      recordingQuestionTotal,
      secondsLeft: 0,
      uploadedCount,
      uploadSkippedCount,
      scoringTotal: 0,
      scoringDone: 0,
      error: t("speakingExamRunnerNoRecordedAnswers"),
      segment: null,
    });
    return "error";
  }

  const hasRecordedAnswer = (input: MockScoreQuestionInput) =>
    Boolean(input.transcript?.trim()) || Boolean(input.audioPath?.trim());

  const toScore = scoreInputs.filter(hasRecordedAnswer);

  if (toScore.length === 0) {
    pushContext({
      phase: "error",
      segmentIndex: segments.length - 1,
      segmentTotal,
      recordingQuestionIndex: null,
      recordingQuestionTotal,
      secondsLeft: 0,
      uploadedCount,
      uploadSkippedCount,
      scoringTotal: 0,
      scoringDone: 0,
      error:
        sessionRecordings.length === 0
          ? t("speakingExamRunnerNoRecordedAnswers")
          : lastUploadError
            ? `${t("speakingExamRunnerSaveFailed")} (${lastUploadError})`
            : t("speakingExamRunnerMicSilent"),
      segment: null,
    });
    return "error";
  }


  reportScoring(0, toScore.length);

  try {
    const result = await scoreMock(toScore, reportScoring);
    handlers.onMockResult(result);

    if (!practiceOnly) {
      const firstCam = exam.part1[0] ?? exam.part2[0] ?? exam.part3[0];
      const camMeta = firstCam ? parseCamQuestionMeta(firstCam.id) : null;
      if (camMeta && firstCam?.topicName) {
        void persistCamMockSession({
          setId: camMeta.setId,
          testId: camMeta.testId,
          topicName: firstCam.topicName,
          segments,
          recordings: sessionRecordings,
          mockResult: result,
          getTranscript: (key) => getSegmentTranscript?.(key)?.trim() ?? "",
        });
      }
    }

    pushContext({
      phase: "results",
      segmentIndex: segments.length - 1,
      segmentTotal,
      recordingQuestionIndex: null,
      recordingQuestionTotal,
      secondsLeft: 0,
      uploadedCount,
      uploadSkippedCount,
      scoringTotal: toScore.length,
      scoringDone: toScore.length,
      error: null,
      segment: null,
      mockResult: result,
    });
    return "completed";
  } catch (e) {
    console.error("score-mock", e);
    pushContext({
      phase: "error",
      segmentIndex: segments.length - 1,
      segmentTotal,
      recordingQuestionIndex: null,
      recordingQuestionTotal,
      secondsLeft: 0,
      uploadedCount,
      uploadSkippedCount,
      scoringTotal: scoreInputs.length,
      scoringDone: 0,
      error: t("speakingMockScoreFailed"),
      segment: null,
    });
    return "error";
  }
}

const SCORE_MOCK_CHUNK = 2;
/** Chunks scored in parallel (each answer takes ~10s of AI time). */
const SCORE_MOCK_PARALLEL_CHUNKS = 4;

/**
 * The bands of each part, judged as a whole from the saved answers and the recordings. When that
 * fails its answers have no score: they stay "unscored" in Progress and can be scored again.
 */
async function applyPartBands(
  questions: MockScoredQuestion[],
  locale: "en" | "vi",
  onPartDone: () => void,
): Promise<MockScoredQuestion[]> {
  const scored = questions.filter((q) => q.rewrite);
  const parts = [...new Set(scored.map((q) => q.part))];
  const bands = new Map<string, Pick<SpeakingFeedbackResult, "overall_band" | "criteria">>();
  await Promise.all(
    parts.map(async (part) => {
      const inPart = scored.filter((q) => q.part === part);
      try {
        const wav = await speakingPartWav(inPart.flatMap((q) => (q.audioPath ? [q.audioPath] : []))).catch(() => null);
        const form = new FormData();
        form.append(
          "meta",
          JSON.stringify({
            part,
            locale,
            questions: inPart.map((q) => ({ questionId: q.questionId, questionText: q.questionText })),
          }),
        );
        if (wav) form.append("audio", new File([wav], "part.wav", { type: "audio/wav" }));
        const res = await fetch("/api/ielts-speaking/score-part", { method: "POST", body: form });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const { overall_band, criteria } = (await res.json()) as SpeakingFeedbackResult;
        bands.set(part, { overall_band, criteria });
      } catch (err) {
        console.error("score-part", part, err);
      }
      onPartDone();
    }),
  );
  return questions.map((q) => {
    const partBands = bands.get(q.part);
    if (!q.rewrite) return q;
    if (!partBands) return { ...q, error: "score_failed" };
    return { ...q, overall_band: partBands.overall_band, feedback: withPartBands(q.rewrite, partBands) };
  });
}

/** Score in small batches; never abort — missing/failed rows stay in results. */
export async function scoreMockQuestionsWithProgress(
  questions: MockScoreQuestionInput[],
  locale: "en" | "vi",
  onProgress: (done: number, total: number) => void,
  /** True once this take was thrown away: nothing more is sent to be scored. */
  cancelled: () => boolean = () => false,
): Promise<MockScoreAggregate> {
  // Every answer, then every part as a whole.
  const total = questions.length + new Set(questions.map((q) => q.part)).size;
  const byId = new Map<string, MockScoredQuestion>();

  const chunks: MockScoreQuestionInput[][] = [];
  for (let i = 0; i < questions.length; i += SCORE_MOCK_CHUNK) {
    chunks.push(questions.slice(i, i + SCORE_MOCK_CHUNK));
  }

  const markFailed = (chunk: MockScoreQuestionInput[]) => {
    for (const q of chunk) {
      byId.set(q.questionId, {
        questionId: q.questionId,
        part: q.part,
        progressLabel: q.progressLabel,
        questionText: q.questionText,
        transcript: "",
        error: "score_failed",
      });
    }
  };

  let done = 0;
  onProgress(0, total);

  const scoreChunk = async (chunk: MockScoreQuestionInput[]) => {
    try {
      const res = await fetch("/api/ielts-speaking/score-mock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale, questions: chunk }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.questions)) {
        for (const row of data.questions as MockScoredQuestion[]) {
          if (row?.questionId) byId.set(row.questionId, row);
        }
      } else {
        markFailed(chunk);
      }
    } catch (err) {
      console.error("score-mock chunk", err);
      markFailed(chunk);
    }
    done += chunk.length;
    onProgress(Math.min(done, total), total);
  };

  let next = 0;
  const worker = async () => {
    while (next < chunks.length && !cancelled()) {
      const chunk = chunks[next++]!;
      await scoreChunk(chunk);
    }
  };
  await Promise.all(
    Array.from(
      { length: Math.min(SCORE_MOCK_PARALLEL_CHUNKS, chunks.length) },
      () => worker(),
    ),
  );

  const merged = mergeMockScoreResults(questions, byId);
  if (cancelled()) return aggregateMockScores(merged);
  return aggregateMockScores(
    await applyPartBands(merged, locale, () => {
      done += 1;
      onProgress(Math.min(done, total), total);
    }),
  );
}
