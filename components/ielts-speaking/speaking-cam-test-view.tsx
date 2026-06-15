"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HighlightableSegment } from "@/components/ielts";
import { SpeakingCamMockHistoryModal } from "@/components/ielts-speaking/speaking-cam-mock-history-modal";
import { SpeakingCamReviewLayer } from "@/components/ielts-speaking/speaking-cam-review-layer";
import { Part2CueCardDisplay } from "@/components/ielts-speaking/part2-cue-card";
import { SpeakingExamRunner } from "@/components/ielts-speaking/exam-runner";
import { camSingleQuestionExam } from "@/lib/speaking-cam-single-question-exam";
import type { SpeakingPartContent } from "@/lib/speaking-cam-content";
import {
  camExamFromContent,
  camIsFirstQuestionInPart,
  camQuestionId,
  camTutorSharePath,
} from "@/lib/speaking-cam-questions";
import { speakingCamSegmentId } from "@/lib/speaking-cam-segment-id";
import { isSpeakingPartFullyRecorded } from "@/lib/daily-ielts-speaking-part-mark";
import type { CamMockConversationTurn } from "@/lib/speaking-cam-mock-session";
import type { CamPracticeHistoryQuestion } from "@/lib/speaking-cam-practice-history";
import { SpeakingCamPracticeScoresPanel } from "@/components/ielts-speaking/speaking-cam-practice-scores-panel";
import type { CamPracticeScoreSummary } from "@/lib/speaking-cam-practice-scores";
import { markSpeakingPracticeDailyTask } from "@/lib/daily-ielts-speaking-task";
import { useI18n } from "@/components/i18n-provider";
import { speakingPartAccent } from "@/components/ielts-speaking/speaking-part-accent";
import { CheckCircle2, ChevronLeft, ChevronRight, Copy, History, Mic, Play } from "lucide-react";

type ProgressMap = Record<
  string,
  {
    draft: string;
    shareId?: string;
    hasRecording: boolean;
    hasPracticeRecording?: boolean;
    overallBand?: number;
  }
>;

type CamPaginatedQuestion = {
  part: "1" | "2" | "3";
  number: number;
  text: string;
  partTitle: string;
  indexInPart: number;
  partTotal: number;
};

function buildCamQuestionPages(
  content: SpeakingPartContent,
  partTitle: (part: "1" | "2" | "3") => string,
): CamPaginatedQuestion[] {
  const pages: CamPaginatedQuestion[] = [];
  const pushPart = (
    part: "1" | "2" | "3",
    items: { number: number; text: string }[],
  ) => {
    items.forEach((q, i) => {
      pages.push({
        part,
        number: q.number,
        text: q.text,
        partTitle: partTitle(part),
        indexInPart: i + 1,
        partTotal: items.length,
      });
    });
  };
  pushPart("1", content.part1);
  pushPart("2", content.part2);
  pushPart("3", content.part3);
  return pages;
}

export function SpeakingCamTestView({
  setId,
  testId,
  content,
  topicName,
  initialPart,
}: {
  setId: string;
  testId: string;
  content: SpeakingPartContent;
  topicName: string;
  examLabel: string;
  testLabel: string;
  initialPart?: "1" | "2" | "3";
}) {
  const { t } = useI18n();
  const [progress, setProgress] = useState<ProgressMap>({});
  const [practiceScores, setPracticeScores] =
    useState<CamPracticeScoreSummary | null>(null);
  const [practiceQuestion, setPracticeQuestion] = useState<{
    part: "1" | "2" | "3";
    number: number;
  } | null>(null);
  /** Bumps on each Mic click so the runner remounts with a clean session. */
  const [practiceRunKey, setPracticeRunKey] = useState(0);
  const [continuousOpen, setContinuousOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [questionPage, setQuestionPage] = useState(0);
  const [mockSession, setMockSession] = useState<{
    conversation: CamMockConversationTurn[];
    overallBand: number | null;
    completedAt: string | null;
    audioUrl: string | null;
    title: string;
    backfilled?: boolean;
    audioParts?: { turnId: string; label: string; audioUrl: string | null }[];
  } | null>(null);
  const [practiceHistory, setPracticeHistory] = useState<
    CamPracticeHistoryQuestion[]
  >([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyDeletingKey, setHistoryDeletingKey] = useState<string | null>(
    null,
  );
  const questionBodyRef = useRef<HTMLDivElement>(null);

  const partTitle = useCallback(
    (part: "1" | "2" | "3") => {
      if (part === "1") return t("speakingPart1");
      if (part === "2") return t("speakingPart2CueCard");
      return t("speakingPart3");
    },
    [t],
  );

  const questionPages = buildCamQuestionPages(content, partTitle);
  const totalQuestions = questionPages.length;
  const currentQuestion =
    totalQuestions > 0
      ? questionPages[Math.min(questionPage, totalQuestions - 1)]!
      : null;

  useEffect(() => {
    if (!initialPart || totalQuestions === 0) return;
    const idx = questionPages.findIndex((q) => q.part === initialPart);
    if (idx >= 0) setQuestionPage(idx);
  }, [initialPart, questionPages, totalQuestions]);

  useEffect(() => {
    if (questionPage >= totalQuestions && totalQuestions > 0) {
      setQuestionPage(totalQuestions - 1);
    }
  }, [questionPage, totalQuestions]);

  useEffect(() => {
    questionBodyRef.current?.scrollTo({ top: 0 });
  }, [questionPage]);

  const refreshProgress = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/ielts-speaking/cam-progress?setId=${encodeURIComponent(setId)}&testId=${encodeURIComponent(testId)}&topicName=${encodeURIComponent(topicName)}`,
      );
      const data = await res.json();
      if (res.ok && data.byQuestionId) {
        setProgress(data.byQuestionId as ProgressMap);
        setPracticeScores(
          data.practiceScores && typeof data.practiceScores === "object"
            ? (data.practiceScores as CamPracticeScoreSummary)
            : null,
        );
      }
    } catch {
      /* ignore */
    }
  }, [setId, testId, topicName]);

  const refreshCamHistory = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/ielts-speaking/cam-history?setId=${encodeURIComponent(setId)}&testId=${encodeURIComponent(testId)}`,
      );
      const data = await res.json();
      if (res.ok) {
        const session = data.mockSession;
        if (session) {
          setMockSession({
            title: session.title ?? topicName,
            conversation: session.conversation ?? [],
            overallBand: session.overallBand ?? null,
            completedAt: session.completedAt ?? null,
            audioUrl: session.audioUrl ?? null,
            backfilled: session.backfilled ?? false,
            audioParts: session.audioParts ?? [],
          });
        } else {
          setMockSession(null);
        }
        setPracticeHistory(
          Array.isArray(data.practiceQuestions) ? data.practiceQuestions : [],
        );
      }
    } catch {
      /* keep prior history state on transient errors */
    }
  }, [setId, testId, topicName]);

  useEffect(() => {
    void refreshProgress();
    void refreshCamHistory();
  }, [refreshProgress, refreshCamHistory]);

  useEffect(() => {
    if (Object.keys(progress).length === 0) return;
    const questions = [
      ...content.part1.map((q) => ({ id: camQuestionId(setId, testId, "1", q.number), part: "1" as const })),
      ...content.part2.map((q) => ({ id: camQuestionId(setId, testId, "2", q.number), part: "2" as const })),
      ...content.part3.map((q) => ({ id: camQuestionId(setId, testId, "3", q.number), part: "3" as const })),
    ];
    for (const part of ["1", "2", "3"] as const) {
      if (isSpeakingPartFullyRecorded(questions, progress, part)) {
        markSpeakingPracticeDailyTask();
        break;
      }
    }
  }, [progress, content, setId, testId]);

  const exam = camExamFromContent(setId, testId, content, topicName);

  const hasMockHistory =
    mockSession != null &&
    (mockSession.conversation.length > 0 ||
      Boolean(mockSession.audioUrl) ||
      (mockSession.audioParts?.some((p) => p.audioUrl) ?? false));

  const hasSavedProgress = Object.values(progress).some(
    (p) => p.hasRecording || p.hasPracticeRecording,
  );

  const hasCamHistory =
    hasMockHistory || practiceHistory.length > 0 || hasSavedProgress;

  function openHistory() {
    setHistoryOpen(true);
    void refreshCamHistory();
  }

  function camHistoryDeleteUrl(params: Record<string, string>) {
    const q = new URLSearchParams({
      setId,
      testId,
      ...params,
    });
    return `/api/ielts-speaking/cam-history?${q.toString()}`;
  }

  async function runHistoryDelete(
    deletingKey: string,
    params: Record<string, string>,
  ) {
    setHistoryDeletingKey(deletingKey);
    try {
      const res = await fetch(camHistoryDeleteUrl(params), { method: "DELETE" });
      if (!res.ok) {
        window.alert(t("speakingCamMockHistoryDeleteFailed"));
        return;
      }
      await refreshCamHistory();
      await refreshProgress();
    } catch {
      window.alert(t("speakingCamMockHistoryDeleteFailed"));
    } finally {
      setHistoryDeletingKey(null);
    }
  }

  const deleteMockHistory = () =>
    runHistoryDelete("mock", { scope: "mock" });

  const deletePracticeQuestion = (questionId: string) =>
    runHistoryDelete(`question:${questionId}`, {
      scope: "question",
      questionId,
    });

  const deletePracticeAttempt = (input: {
    questionId: string;
    practicedAt: string;
  }) =>
    runHistoryDelete(`attempt:${input.questionId}:${input.practicedAt}`, {
      scope: "attempt",
      questionId: input.questionId,
      practicedAt: input.practicedAt,
    });

  async function copyTutorLink() {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}${camTutorSharePath(setId, testId)}`
        : camTutorSharePath(setId, testId);
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      /* ignore */
    }
  }

  function openPractice(part: "1" | "2" | "3", number: number) {
    setPracticeRunKey((k) => k + 1);
    setPracticeQuestion({ part, number });
  }

  async function handlePracticeClose(recorded?: boolean) {
    const practiced = practiceQuestion;
    const practicedPage = questionPage;
    setPracticeQuestion(null);
    try {
      const res = await fetch(
        `/api/ielts-speaking/cam-progress?setId=${encodeURIComponent(setId)}&testId=${encodeURIComponent(testId)}&topicName=${encodeURIComponent(topicName)}`,
      );
      const data = await res.json();
      if (res.ok && data.byQuestionId) {
        const nextProgress = data.byQuestionId as ProgressMap;
        setProgress(nextProgress);
        setPracticeScores(
          data.practiceScores && typeof data.practiceScores === "object"
            ? (data.practiceScores as CamPracticeScoreSummary)
            : null,
        );
        if (practiced && recorded) {
          const qid = camQuestionId(setId, testId, practiced.part, practiced.number);
          if (
            nextProgress[qid]?.hasPracticeRecording &&
            practicedPage < totalQuestions - 1
          ) {
            setQuestionPage(practicedPage + 1);
          }
        }
        void refreshCamHistory();
        return;
      }
    } catch {
      /* ignore */
    }
    void refreshProgress();
    void refreshCamHistory();
  }

  function QuestionActions({
    part,
    number,
  }: {
    part: "1" | "2" | "3";
    number: number;
  }) {
    const qid = camQuestionId(setId, testId, part, number);
    const p = progress[qid];
    return (
      <div className="flex min-h-[3rem] flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => openPractice(part, number)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          <Mic className="h-3.5 w-3.5" />
          {t("speakingCamPracticeQuestion")}
        </button>
        {p?.hasPracticeRecording ? (
          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {t("speakingCamPracticeRecorded")}
            {p.overallBand != null ? ` · ${t("bandN").replace("{n}", String(p.overallBand))}` : ""}
          </span>
        ) : (
          <span className="invisible inline-flex items-center gap-1 text-xs" aria-hidden>
            <CheckCircle2 className="h-3.5 w-3.5" />
            {t("speakingCamRecorded")}
          </span>
        )}
      </div>
    );
  }

  return (
    <>
      {historyOpen ? (
        <SpeakingCamMockHistoryModal
          open={historyOpen}
          session={mockSession}
          practiceQuestions={practiceHistory}
          deletingKey={historyDeletingKey}
          onClose={() => setHistoryOpen(false)}
          onDeleteMock={deleteMockHistory}
          onDeleteQuestion={deletePracticeQuestion}
          onDeleteAttempt={deletePracticeAttempt}
        />
      ) : null}

      {practiceQuestion ? (
        <SpeakingExamRunner
          key={`${practiceQuestion.part}-${practiceQuestion.number}-${practiceRunKey}`}
          exam={camSingleQuestionExam(
            setId,
            testId,
            content,
            topicName,
            practiceQuestion.part,
            practiceQuestion.number,
          )}
          practiceOnly
          practicePlayPartIntro={camIsFirstQuestionInPart(
            content,
            practiceQuestion.part,
            practiceQuestion.number,
          )}
          variant="embedded"
          onExit={() => void handlePracticeClose(false)}
          onComplete={() => void handlePracticeClose(true)}
        />
      ) : continuousOpen ? (
        <SpeakingExamRunner
          exam={exam}
          variant="embedded"
          onExit={() => {
            setContinuousOpen(false);
            void refreshProgress();
            void refreshCamHistory();
          }}
          onComplete={() => {
            void refreshProgress();
            void refreshCamHistory();
          }}
        />
      ) : (
        <>
          <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-800 dark:bg-zinc-900/60 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {t("speakingCamPracticeTitle")}
              </p>
              <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                {t("speakingCamPracticeDesc")}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setContinuousOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                <Play className="h-4 w-4" />
                {t("speakingExamContinuous")}
              </button>
              {hasCamHistory ? (
                <button
                  type="button"
                  onClick={openHistory}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300/80 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-100 dark:hover:bg-emerald-950/60"
                >
                  <History className="h-4 w-4" />
                  {t("speakingCamMockHistory")}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => void copyTutorLink()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                <Copy className="h-4 w-4" />
                {linkCopied ? t("speakingTutorLinkCopied") : t("speakingCamTutorLinkFull")}
              </button>
            </div>
          </div>

          <SpeakingCamPracticeScoresPanel scores={practiceScores} />

          <SpeakingCamReviewLayer setId={setId} testId={testId}>
          {currentQuestion ? (
            <div className="flex h-[min(72vh,640px)] min-h-[480px] flex-col rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-6">
              {(() => {
                const accent = speakingPartAccent(currentQuestion.part);
              return (
                <>
                  <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-700">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`inline-flex shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${accent.badge}`}
                      >
                        {currentQuestion.partTitle}
                      </span>
                      <span className="truncate text-sm text-zinc-500 dark:text-zinc-400">
                        {t("speakingExamRunnerProgress")
                          .replace("{current}", String(currentQuestion.indexInPart))
                          .replace("{total}", String(currentQuestion.partTotal))}
                      </span>
                    </div>
                    <span className="shrink-0 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      {t("speakingExamRunnerProgress")
                        .replace("{current}", String(questionPage + 1))
                        .replace("{total}", String(totalQuestions))}
                    </span>
                  </div>

                  <article
                    className={`mt-4 flex min-h-0 flex-1 flex-col rounded-xl border ${accent.card}`}
                  >
                    <div
                      ref={questionBodyRef}
                      className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6"
                    >
                      <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                        {t("speakingQuestionN").replace(
                          "{n}",
                          String(currentQuestion.number),
                        )}
                      </p>
                      <div className="mt-3 text-lg leading-relaxed text-zinc-900 dark:text-zinc-100">
                        {currentQuestion.part === "2" ? (
                          <Part2CueCardDisplay
                            text={currentQuestion.text}
                            t={t}
                            questionClassName="font-medium text-lg"
                          />
                        ) : (
                          <HighlightableSegment
                            id={speakingCamSegmentId(
                              currentQuestion.part,
                              currentQuestion.number,
                            )}
                          >
                            {currentQuestion.text}
                          </HighlightableSegment>
                        )}
                      </div>
                    </div>
                    <div className="shrink-0 border-t border-zinc-200/80 px-5 py-3 dark:border-zinc-700">
                      <QuestionActions
                        part={currentQuestion.part}
                        number={currentQuestion.number}
                      />
                    </div>
                  </article>

                  <div className="mt-4 flex h-11 shrink-0 items-center justify-between gap-3">
                    <button
                      type="button"
                      disabled={questionPage <= 0}
                      onClick={() =>
                        setQuestionPage((p) => Math.max(0, p - 1))
                      }
                      className="inline-flex h-10 min-w-[7.5rem] items-center justify-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      {t("previousPage")}
                    </button>

                    {totalQuestions > 1 ? (
                    <div className="hidden h-2.5 min-w-[8rem] flex-1 items-center justify-center gap-1.5 sm:flex">
                      {questionPages.map((q, i) => (
                        <button
                          key={`${q.part}-${q.number}`}
                          type="button"
                          onClick={() => setQuestionPage(i)}
                          title={q.partTitle}
                          className={`h-2.5 w-2.5 shrink-0 rounded-full transition-colors ${
                            i === questionPage
                              ? q.part === "2"
                                ? "bg-amber-500"
                                : q.part === "3"
                                  ? "bg-violet-500"
                                  : "bg-sky-500"
                              : "bg-zinc-300 hover:bg-zinc-400 dark:bg-zinc-600 dark:hover:bg-zinc-500"
                          }`}
                          aria-label={t("speakingQuestionN").replace(
                            "{n}",
                            String(q.number),
                          )}
                        />
                      ))}
                    </div>
                    ) : (
                      <span className="hidden flex-1 sm:block" aria-hidden />
                    )}

                    <button
                      type="button"
                      disabled={questionPage >= totalQuestions - 1}
                      onClick={() =>
                        setQuestionPage((p) =>
                          Math.min(totalQuestions - 1, p + 1),
                        )
                      }
                      className="inline-flex h-10 min-w-[7.5rem] items-center justify-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                    >
                      {t("nextPage")}
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
          ) : null}
          </SpeakingCamReviewLayer>
        </>
      )}
    </>
  );
}
