import { playBeep } from "@/lib/beep";
import { tryMarkSpeakingDailyTaskIfExamPartComplete } from "@/lib/daily-ielts-speaking-part-mark";
import {
  buildSpeakingExamSegments,
  formatPart2CueCardText,
  parsePart2Cue,
  SPEAKING_EXAM_TIMING,
  type ExamSegment,
} from "@/lib/ielts-speaking-exam-segments";
import {
  assertStableQuestionIds,
  type RunSpeakingExamOptions,
  type SpeakingExamMachineContext,
  type SpeakingExamPhase,
  SPEAKING_EXAM_PHASE_FLOW,
} from "@/lib/ielts-speaking-exam-machine";
import { fetchExaminerTurn } from "@/lib/ielts-speaking-dynamic-examiner";
import {
  examinerQuestionScriptForSegment,
  PART_INTRO,
  speakExaminerScript,
  stopExaminerSpeech,
  type ExaminerVoiceMode,
} from "@/lib/ielts-speaking-examiner-tts";
import {
  buildMockScoreInputsFromSegments,
  uniqueMockQuestionsFromSegments,
} from "@/lib/ielts-speaking-mock-score";
import {
  startSegmentRecording,
  uploadSpeakingClip,
} from "@/lib/ielts-speaking-recorder";
import { saveDraft } from "@/lib/ielts-speaking-storage";
import { parseCamQuestionMeta } from "@/lib/daily-ielts-speaking-part-mark";
import {
  persistCamMockSession,
  type CamMockConversationTurn,
} from "@/lib/speaking-cam-mock-session";
import { persistTopicMockSession } from "@/lib/speaking-topic-mock-session";
import {
  waitForCandidateTurn,
  waitSegmentTimer,
} from "@/lib/ielts-speaking-turn-wait";

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  code: string,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(code)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

type ConvoTurn = CamMockConversationTurn;

export async function runConversationalSpeakingExam(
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
  } = opts;

  const segments = buildSpeakingExamSegments(exam);
  const segmentTotal = segments.length;
  const recordingQuestionTotal = uniqueMockQuestionsFromSegments(segments).length;
  const conversation: ConvoTurn[] = [];
  let turnCounter = 0;

  const pushConvo = (
    role: "examiner" | "candidate",
    part: "1" | "2" | "3",
    label: string,
    text: string,
  ) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const turn: ConvoTurn = {
      id: `turn-${turnCounter++}`,
      role,
      part,
      label,
      text: trimmed,
    };
    conversation.push(turn);
    handlers.onConvoTurn?.(turn);
  };

  let lastPhase: SpeakingExamPhase = "ready";
  let segmentIndex = 0;
  let uploadedCount = 0;
  let uploadSkippedCount = 0;
  const pendingUploads: Promise<void>[] = [];
  const sessionRecordings: {
    seg: ExamSegment;
    blob: Blob;
    blobMime: string;
    fileExt: string;
    transcript: string;
  }[] = [];
  const sessionAnswers = new Map<string, { transcript: string; audioPath: string }>();
  const emptyScoring = { scoringTotal: 0, scoringDone: 0 };

  const pushContext = (
    base: Omit<SpeakingExamMachineContext, "phase"> & {
      phase: SpeakingExamPhase;
      listening?: boolean;
    },
  ) => {
    const next = base.phase;
    if (next !== "error") {
      const allowed = SPEAKING_EXAM_PHASE_FLOW[lastPhase];
      if (!allowed.includes(next)) {
        console.warn(`speaking exam phase: ${lastPhase} -> ${next}`);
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
      ...emptyScoring,
      error: t("speakingExamRunnerInvalidExam"),
      segment: null,
      listening: false,
    });
    return "error";
  }

  const queueUpload = (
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
          await saveDraft(seg.question.id, uploaded.transcript, {
            lastAudioPath: uploaded.audioPath,
            shareId: uploaded.shareId,
            recordingSource: "full_mock",
          });
          sessionAnswers.set(seg.question.id, {
            transcript: uploaded.transcript,
            audioPath: uploaded.audioPath ?? "",
          });
          void tryMarkSpeakingDailyTaskIfExamPartComplete(exam, seg.question.part);
          uploadedCount += 1;
        } catch (e) {
          console.error("conv exam upload", e);
          uploadSkippedCount += 1;
          sessionAnswers.set(seg.question.id, {
            transcript: liveTranscript?.trim() ?? "",
            audioPath: "",
          });
        }
        handlers.onUploadStats?.(uploadedCount, uploadSkippedCount);
      })(),
    );
  };

  const speechOpts = {
    rate: SPEAKING_EXAM_TIMING.examinerSpeechRate,
    timeoutMs: 60_000,
    voiceMode: examinerVoice as ExaminerVoiceMode,
  };

  async function examinerSpeak(text: string): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed || !examinerEnabled || examinerVoice === "off") return;
    stopExaminerSpeech();
    await speakExaminerScript(trimmed, speechOpts);
    stopExaminerSpeech();
  }

  async function recordTurn(
    seg: ExamSegment,
    maxSec: number,
  ): Promise<{ transcript: string; blob?: Blob; blobMime?: string; fileExt?: string }> {
    pushContext({
      phase: "segment",
      segmentIndex,
      segmentTotal,
      recordingQuestionIndex: null,
      recordingQuestionTotal,
      secondsLeft: maxSec,
      uploadedCount,
      uploadSkippedCount,
      ...emptyScoring,
      error: null,
      segment: seg,
      listening: true,
    });

    if (SPEAKING_EXAM_TIMING.handoffAfterExaminerSec > 0) {
      await sleep(SPEAKING_EXAM_TIMING.handoffAfterExaminerSec * 1000);
    }

    void playBeep(660, 60, 0.012);
    let stopRecording: (() => Promise<{
      blob: Blob;
      blobMime: string;
      fileExt: string;
    }>) | null = null;

    try {
      const session = startSegmentRecording(micSession.stream);
      stopRecording = () => session.stop();
    } catch {
      return { transcript: "" };
    }

    await waitForCandidateTurn({
      stream: micSession.stream,
      maxSec,
      silenceMs: SPEAKING_EXAM_TIMING.silenceEndTurnMs,
      minSpeechMs: SPEAKING_EXAM_TIMING.minSpeechBeforeSilenceMs,
      thinkGraceMs: SPEAKING_EXAM_TIMING.thinkGraceMs,
      cancelled,
      shouldFinishEarly: controls?.shouldFinishSegment,
      onTick: (left) => {
        pushContext({
          phase: "segment",
          segmentIndex,
          segmentTotal,
          recordingQuestionIndex: null,
          recordingQuestionTotal,
          secondsLeft: left,
          uploadedCount,
          uploadSkippedCount,
          ...emptyScoring,
          error: null,
          segment: seg,
          listening: true,
        });
      },
    });

    pushContext({
      phase: "segment",
      segmentIndex,
      segmentTotal,
      recordingQuestionIndex: null,
      recordingQuestionTotal,
      secondsLeft: 0,
      uploadedCount,
      uploadSkippedCount,
      ...emptyScoring,
      error: null,
      segment: seg,
      listening: false,
    });

    let blob: Blob | undefined;
    let blobMime = "audio/webm";
    let fileExt = "webm";
    if (stopRecording) {
      try {
        const stopped = await withTimeout(stopRecording(), 14_000, "rec_stop");
        blob = stopped.blob;
        blobMime = stopped.blobMime;
        fileExt = stopped.fileExt;
      } catch {
        /* ignore */
      }
    }

    const transcript =
      getSegmentTranscript?.(seg.segmentKey)?.trim() ??
      "";

    if (blob && blob.size > 200) {
      sessionRecordings.push({
        seg,
        blob,
        blobMime,
        fileExt,
        transcript,
      });
      queueUpload(seg, blob, blobMime, fileExt, transcript);
    }

    return { transcript, blob, blobMime, fileExt };
  }

  function makeSeg(
    q: (typeof exam.part1)[0],
    kind: ExamSegment["kind"],
    key: string,
    label: string,
  ): ExamSegment {
    return {
      segmentKey: key,
      question: q,
      kind,
      durationSec:
        kind === "part2_prep"
          ? SPEAKING_EXAM_TIMING.part2PrepSec
          : kind === "part2_speak"
            ? SPEAKING_EXAM_TIMING.part2SpeakSec
            : kind === "part1"
              ? SPEAKING_EXAM_TIMING.part1MaxTurnSec
              : SPEAKING_EXAM_TIMING.part3MaxTurnSec,
      recordsAudio: kind !== "part2_prep",
      progressLabel: label,
    };
  }

  async function transitionPause() {
    await waitSegmentTimer(
      SPEAKING_EXAM_TIMING.transitionSec,
      () => {},
      cancelled,
    );
  }

  async function runConversationalPart(
    part: "1" | "3",
    anchors: (typeof exam.part1)[0][],
    budgetSec: number,
    maxTurnSec: number,
  ): Promise<boolean> {
    const partIntro =
      part === "1" ? PART_INTRO.welcome_part1 : PART_INTRO.part3;
    const welcome =
      part === "1"
        ? `${PART_INTRO.welcome_mock} ${partIntro}`
        : partIntro;

    pushContext({
      phase: "examiner",
      segmentIndex,
      segmentTotal,
      recordingQuestionIndex: null,
      recordingQuestionTotal,
      secondsLeft: budgetSec,
      uploadedCount,
      uploadSkippedCount,
      ...emptyScoring,
      error: null,
      segment: anchors[0] ? makeSeg(anchors[0], part === "1" ? "part1" : "part3", `${part}:intro`, `Part ${part}`) : null,
      listening: false,
    });

    pushConvo("examiner", part, "Examiner", welcome);
    await examinerSpeak(welcome);

    const partStarted = Date.now();

    for (let ai = 0; ai < anchors.length; ai++) {
      if (cancelled()) return false;
      const anchor = anchors[ai]!;
      const remainingSec = Math.max(
        0,
        budgetSec - Math.floor((Date.now() - partStarted) / 1000),
      );
      if (remainingSec < 15) break;

      const seg = makeSeg(
        anchor,
        part === "1" ? "part1" : "part3",
        `${anchor.id}:${part}:${ai}`,
        `Part ${part} · ${ai + 1}`,
      );

      pushContext({
        phase: "examiner",
        segmentIndex,
        segmentTotal,
        recordingQuestionIndex: null,
        recordingQuestionTotal,
        secondsLeft: remainingSec,
        uploadedCount,
        uploadSkippedCount,
        ...emptyScoring,
        error: null,
        segment: seg,
        listening: false,
      });

      pushConvo("examiner", part, seg.progressLabel, anchor.text);
      await examinerSpeak(anchor.text);

      const topicHistory: { role: "examiner" | "candidate"; text: string }[] = [
        { role: "examiner", text: anchor.text },
      ];
      let followUpCount = 0;
      let anchorTranscript = "";

      while (true) {
        if (cancelled()) return false;
        const turnRemaining = Math.min(
          maxTurnSec,
          Math.max(
            8,
            budgetSec - Math.floor((Date.now() - partStarted) / 1000),
          ),
        );
        if (turnRemaining < 8) break;

        controls?.clearSkipExaminer?.();
        const { transcript } = await recordTurn(seg, turnRemaining);
        if (transcript) {
          anchorTranscript = anchorTranscript
            ? `${anchorTranscript} ${transcript}`
            : transcript;
          pushConvo("candidate", part, "You", transcript);
          topicHistory.push({ role: "candidate", text: transcript });
        }

        segmentIndex += 1;
        await transitionPause();

        const budgetLeft = Math.max(
          0,
          budgetSec - Math.floor((Date.now() - partStarted) / 1000),
        );
        if (budgetLeft < 20) break;

        const decision = await fetchExaminerTurn({
          part,
          anchorQuestion: anchor.text,
          topicName: anchor.topicName,
          candidateAnswer: transcript || anchorTranscript,
          history: topicHistory,
          remainingSec: budgetLeft,
          followUpCount,
        });

        if (decision.action === "close_part" || decision.action === "next_topic") {
          if (decision.examinerText.trim()) {
            pushConvo("examiner", part, seg.progressLabel, decision.examinerText);
            await examinerSpeak(decision.examinerText);
          }
          break;
        }

        if (!decision.examinerText.trim()) break;

        followUpCount += 1;
        pushConvo("examiner", part, seg.progressLabel, decision.examinerText);
        topicHistory.push({ role: "examiner", text: decision.examinerText });
        await examinerSpeak(decision.examinerText);

        pushContext({
          phase: "examiner",
          segmentIndex,
          segmentTotal,
          recordingQuestionIndex: null,
          recordingQuestionTotal,
          secondsLeft: budgetLeft,
          uploadedCount,
          uploadSkippedCount,
          ...emptyScoring,
          error: null,
          segment: seg,
          listening: false,
        });
      }

      if (anchorTranscript && !sessionAnswers.has(anchor.id)) {
        sessionAnswers.set(anchor.id, {
          transcript: anchorTranscript,
          audioPath: "",
        });
      }
    }

    return true;
  }

  async function runPart2(): Promise<boolean> {
    const q = exam.part2[0];
    if (!q) return true;

    const prepSeg = makeSeg(q, "part2_prep", `${q.id}:prep`, "Part 2 · Prep");
    const speakSeg = makeSeg(q, "part2_speak", `${q.id}:speak`, "Part 2 · Speak");

    const part2Intro = PART_INTRO.part2;
    pushConvo("examiner", "2", "Examiner", part2Intro);
    await examinerSpeak(part2Intro);

    const cue = parsePart2Cue(q.text);
    const cueText = formatPart2CueCardText(cue);
    pushConvo("examiner", "2", prepSeg.progressLabel, cueText);
    await examinerSpeak(
      examinerQuestionScriptForSegment(prepSeg, segments, segmentIndex, {
        practiceOnly: false,
      }) || cueText,
    );

    pushContext({
      phase: "segment",
      segmentIndex,
      segmentTotal,
      recordingQuestionIndex: null,
      recordingQuestionTotal,
      secondsLeft: SPEAKING_EXAM_TIMING.part2PrepSec,
      uploadedCount,
      uploadSkippedCount,
      ...emptyScoring,
      error: null,
      segment: prepSeg,
      listening: false,
    });

    void playBeep(440, 60, 0.02);
    await waitSegmentTimer(
      SPEAKING_EXAM_TIMING.part2PrepSec,
      (left) => {
        pushContext({
          phase: "segment",
          segmentIndex,
          segmentTotal,
          recordingQuestionIndex: null,
          recordingQuestionTotal,
          secondsLeft: left,
          uploadedCount,
          uploadSkippedCount,
          ...emptyScoring,
          error: null,
          segment: prepSeg,
          listening: false,
        });
      },
      cancelled,
    );
    segmentIndex += 1;
    await transitionPause();

    pushConvo("examiner", "2", speakSeg.progressLabel, PART_INTRO.part2_speak_start);
    await examinerSpeak(PART_INTRO.part2_speak_start);

    pushContext({
      phase: "examiner",
      segmentIndex,
      segmentTotal,
      recordingQuestionIndex: null,
      recordingQuestionTotal,
      secondsLeft: SPEAKING_EXAM_TIMING.part2SpeakSec,
      uploadedCount,
      uploadSkippedCount,
      ...emptyScoring,
      error: null,
      segment: speakSeg,
      listening: false,
    });

    const { transcript } = await recordTurn(
      speakSeg,
      SPEAKING_EXAM_TIMING.part2SpeakSec,
    );
    if (transcript) {
      pushConvo("candidate", "2", "You", transcript);
    }

    pushConvo("examiner", "2", speakSeg.progressLabel, SPEAKING_EXAM_TIMING.part2SpeakClosing);
    await examinerSpeak(SPEAKING_EXAM_TIMING.part2SpeakClosing);

    segmentIndex += 1;
    return !cancelled();
  }

  // —— Run full exam ——
  if (!(await runConversationalPart("1", exam.part1, SPEAKING_EXAM_TIMING.part1BudgetSec, SPEAKING_EXAM_TIMING.part1MaxTurnSec))) {
    stopExaminerSpeech();
    return "cancelled";
  }
  await transitionPause();

  if (!(await runPart2())) {
    stopExaminerSpeech();
    return "cancelled";
  }
  await transitionPause();

  if (!(await runConversationalPart("3", exam.part3, SPEAKING_EXAM_TIMING.part3BudgetSec, SPEAKING_EXAM_TIMING.part3MaxTurnSec))) {
    stopExaminerSpeech();
    return "cancelled";
  }

  stopExaminerSpeech();
  await Promise.allSettled(pendingUploads);

  for (const rec of sessionRecordings) {
    if (sessionAnswers.has(rec.seg.question.id)) continue;
    sessionAnswers.set(rec.seg.question.id, {
      transcript: rec.transcript.trim() || getSegmentTranscript?.(rec.seg.segmentKey)?.trim() || "",
      audioPath: "",
    });
  }

  const scoreInputs = buildMockScoreInputsFromSegments(segments).map((input) => {
    const fromSession = sessionAnswers.get(input.questionId);
    return {
      ...input,
      sessionAnswer: true,
      transcript: fromSession?.transcript?.trim() ?? "",
      audioPath: fromSession?.audioPath ?? "",
    };
  });

  if (scoreInputs.length === 0) {
    pushContext({
      phase: "error",
      segmentIndex,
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
      listening: false,
    });
    return "error";
  }

  const reportScoring = (done: number, total: number) => {
    pushContext({
      phase: "scoring",
      segmentIndex,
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
      listening: false,
    });
  };

  reportScoring(0, scoreInputs.length);

  try {
    const result = await scoreMock(scoreInputs, reportScoring);
    handlers.onMockResult(result);

    const firstQ = exam.part1[0] ?? exam.part2[0] ?? exam.part3[0];
    const camMeta = firstQ ? parseCamQuestionMeta(firstQ.id) : null;
    if (camMeta && firstQ?.topicName) {
      void persistCamMockSession({
        setId: camMeta.setId,
        testId: camMeta.testId,
        topicName: firstQ.topicName,
        segments,
        recordings: sessionRecordings,
        mockResult: result,
        getTranscript: (key) => getSegmentTranscript?.(key)?.trim() ?? "",
      });
    } else if (firstQ?.topicId) {
      void persistTopicMockSession({
        topicId: firstQ.topicId,
        topicName: firstQ.topicName ?? "Speaking topic",
        segments,
        recordings: sessionRecordings,
        mockResult: result,
        getTranscript: (key) => getSegmentTranscript?.(key)?.trim() ?? "",
        conversation,
      });
    }

    pushContext({
      phase: "results",
      segmentIndex,
      segmentTotal,
      recordingQuestionIndex: null,
      recordingQuestionTotal,
      secondsLeft: 0,
      uploadedCount,
      uploadSkippedCount,
      scoringTotal: scoreInputs.length,
      scoringDone: scoreInputs.length,
      error: null,
      segment: null,
      listening: false,
    });
    return "completed";
  } catch (e) {
    console.error("conv exam score", e);
    pushContext({
      phase: "error",
      segmentIndex,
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
      listening: false,
    });
    return "error";
  }
}
