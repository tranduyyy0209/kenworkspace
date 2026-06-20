"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HighlightableSegment } from "@/components/ielts";
import { Part2CueCardDisplay } from "@/components/ielts-speaking/part2-cue-card";
import {
  SpeakingCamMockHistoryModal,
  type CamMockHistorySession,
} from "@/components/ielts-speaking/speaking-cam-mock-history-modal";
import { SpeakingExamRunner } from "@/components/ielts-speaking/exam-runner";
import { SpeakingTopicReviewLayer } from "@/components/ielts-speaking/speaking-topic-review-layer";
import { SpeakingTopicVocabSection } from "@/components/ielts-speaking/SpeakingTopicVocabSection";
import { SpeakingTopicGenerateQuestions } from "@/components/ielts-speaking/SpeakingTopicGenerateQuestions";
import dynamic from "next/dynamic";
import type { CamPracticeHistoryQuestion } from "@/lib/speaking-cam-practice-history";
import { speakingPartAccent } from "@/components/ielts-speaking/speaking-part-accent";
import {
  addQuestion,
  deleteQuestion,
  type SpeakingPart,
  type SpeakingQuestion,
} from "@/lib/ielts-speaking-storage";
import {
  buildTopicQuestionPages,
  topicExamFromQuestions,
  topicIsFirstQuestionInPart,
  topicSingleQuestionExam,
} from "@/lib/custom-speaking-topic";
import { speakingCamSegmentId } from "@/lib/speaking-cam-segment-id";
import { useI18n } from "@/components/i18n-provider";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  History,
  Mic,
  Play,
  Plus,
  Trash2,
} from "lucide-react";

const SpeakingSampleAnswersPanel = dynamic(
  () =>
    import("@/components/ielts-speaking/SpeakingSampleAnswersPanel").then(
      (m) => ({ default: m.SpeakingSampleAnswersPanel }),
    ),
  { ssr: false },
);

type ProgressMap = Record<
  string,
  {
    draft: string;
    shareId?: string;
    overallBand?: number;
    hasRecording: boolean;
    hasPracticeRecording: boolean;
  }
>;

export function SpeakingTopicTestView({
  topicId,
  topicName: initialName,
}: {
  topicId: string;
  topicName: string;
  isPublic?: boolean;
}) {
  const { t, locale } = useI18n();
  const [topicName, setTopicName] = useState(initialName);
  const [questions, setQuestions] = useState<SpeakingQuestion[]>([]);
  const [progress, setProgress] = useState<ProgressMap>({});
  const [practiceHistory, setPracticeHistory] = useState<
    CamPracticeHistoryQuestion[]
  >([]);
  const [mockSession, setMockSession] = useState<CamMockHistorySession | null>(
    null,
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyDeletingKey, setHistoryDeletingKey] = useState<string | null>(
    null,
  );
  const [questionPage, setQuestionPage] = useState(0);
  const [practiceQuestionId, setPracticeQuestionId] = useState<string | null>(
    null,
  );
  const [practiceRunKey, setPracticeRunKey] = useState(0);
  const [continuousOpen, setContinuousOpen] = useState(false);
  const [addingPart, setAddingPart] = useState<SpeakingPart | null>(null);
  const [newQuestionText, setNewQuestionText] = useState("");
  const questionBodyRef = useRef<HTMLDivElement>(null);

  const partTitle = useCallback(
    (part: SpeakingPart) => {
      if (part === "1") return t("speakingPart1");
      if (part === "2") return t("speakingPart2CueCard");
      return t("speakingPart3");
    },
    [t],
  );

  const questionPages = buildTopicQuestionPages(questions, partTitle);
  const totalQuestions = questionPages.length;
  const currentQuestion =
    totalQuestions > 0
      ? questionPages[Math.min(questionPage, totalQuestions - 1)]!
      : null;

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/ielts/topics/${encodeURIComponent(topicId)}/progress`,
      );
      const data = await res.json();
      if (!res.ok) return;
      setTopicName((prev) => data.topicName ?? prev);
      setQuestions(
        (data.questions ?? []).map(
          (q: {
            id: string;
            topicId: string;
            text: string;
            part: string;
            createdAt: string;
          }) => ({
            id: q.id,
            topicId: q.topicId,
            text: q.text,
            part: q.part as SpeakingPart,
            createdAt: q.createdAt,
          }),
        ),
      );
      setProgress((data.byQuestionId ?? {}) as ProgressMap);
    } catch {
      /* ignore */
    }
  }, [topicId]);

  const refreshTopicHistory = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/ielts/topics/${encodeURIComponent(topicId)}/history`,
      );
      const data = await res.json();
      if (res.ok) {
        setPracticeHistory(
          Array.isArray(data.practiceQuestions) ? data.practiceQuestions : [],
        );
        const session = data.mockSession;
        if (session && Array.isArray(session.conversation)) {
          setMockSession({
            title: session.title ?? topicName,
            conversation: session.conversation,
            overallBand: session.overallBand ?? null,
            completedAt: session.completedAt ?? null,
            audioUrl: session.audioUrl ?? null,
          });
        } else {
          setMockSession(null);
        }
      }
    } catch {
      /* keep prior history */
    }
  }, [topicId, topicName]);

  useEffect(() => {
    void refresh();
    void refreshTopicHistory();
  }, [refresh, refreshTopicHistory]);

  useEffect(() => {
    if (questionPage >= totalQuestions && totalQuestions > 0) {
      setQuestionPage(totalQuestions - 1);
    }
  }, [questionPage, totalQuestions]);

  useEffect(() => {
    questionBodyRef.current?.scrollTo({ top: 0 });
  }, [questionPage]);

  const exam = topicExamFromQuestions(questions, topicName);

  function openHistory() {
    setHistoryOpen(true);
    void refreshTopicHistory();
  }

  function topicHistoryDeleteUrl(params: Record<string, string>) {
    const q = new URLSearchParams(params);
    return `/api/ielts/topics/${encodeURIComponent(topicId)}/history?${q.toString()}`;
  }

  async function runHistoryDelete(
    deletingKey: string,
    params: Record<string, string>,
  ) {
    setHistoryDeletingKey(deletingKey);
    try {
      const res = await fetch(topicHistoryDeleteUrl(params), {
        method: "DELETE",
      });
      if (!res.ok) {
        window.alert(t("speakingCamMockHistoryDeleteFailed"));
        return;
      }
      await refreshTopicHistory();
      await refresh();
    } catch {
      window.alert(t("speakingCamMockHistoryDeleteFailed"));
    } finally {
      setHistoryDeletingKey(null);
    }
  }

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

  async function handleAddQuestion() {
    if (!addingPart || !newQuestionText.trim()) return;
    try {
      await addQuestion(topicId, addingPart, newQuestionText.trim());
      setNewQuestionText("");
      setAddingPart(null);
      await refresh();
    } catch {
      /* ignore */
    }
  }

  async function handleDeleteQuestion(id: string) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(t("confirmDeleteQuestion"))
    ) {
      return;
    }
    try {
      await deleteQuestion(id);
      await refresh();
    } catch {
      /* ignore */
    }
  }

  function openPractice(questionId: string) {
    setPracticeRunKey((k) => k + 1);
    setPracticeQuestionId(questionId);
  }

  async function handlePracticeClose(recorded?: boolean) {
    const practicedId = practiceQuestionId;
    const practicedPage = questionPage;
    setPracticeQuestionId(null);
    await refresh();
    if (recorded && practicedId) {
      const idx = questionPages.findIndex((q) => q.questionId === practicedId);
      if (idx >= 0 && idx < totalQuestions - 1) {
        setQuestionPage(practicedPage + 1);
      }
    }
  }

  function QuestionActions({ questionId }: { questionId: string }) {
    const p = progress[questionId];
    return (
      <div className="flex min-h-[3rem] flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => openPractice(questionId)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900"
        >
          <Mic className="h-3.5 w-3.5" />
          {t("speakingCamPracticeQuestion")}
        </button>
        {p?.hasPracticeRecording ? (
          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {t("speakingCamPracticeRecorded")}
            {p.overallBand != null
              ? ` · ${t("bandN").replace("{n}", String(p.overallBand))}`
              : ""}
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => void handleDeleteQuestion(questionId)}
          className="ml-auto rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950"
          title={t("deleteTopicTitle")}
          aria-label={t("deleteTopicTitle")}
        >
          <Trash2 className="h-4 w-4" />
        </button>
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
          onDeleteQuestion={deletePracticeQuestion}
          onDeleteAttempt={deletePracticeAttempt}
        />
      ) : null}

      {practiceQuestionId ? (
        <SpeakingExamRunner
          key={`${practiceQuestionId}-${practiceRunKey}`}
          exam={topicSingleQuestionExam(
            questions,
            topicName,
            practiceQuestionId,
          )}
          practiceOnly
          practicePlayPartIntro={topicIsFirstQuestionInPart(
            questions,
            practiceQuestionId,
          )}
          variant="embedded"
          onExit={() => {
            void handlePracticeClose(false);
            void refreshTopicHistory();
          }}
          onComplete={() => {
            void handlePracticeClose(true);
            void refreshTopicHistory();
          }}
        />
      ) : continuousOpen ? (
        <SpeakingExamRunner
          exam={exam}
          variant="embedded"
          onExit={() => {
            setContinuousOpen(false);
            void refresh();
            void refreshTopicHistory();
          }}
          onComplete={() => {
            void refresh();
            void refreshTopicHistory();
          }}
        />
      ) : (
        <>
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-2xl">
              {topicName}
            </h1>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setContinuousOpen(true)}
                disabled={totalQuestions === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
              >
                <Play className="h-4 w-4" />
                {t("speakingExamContinuous")}
              </button>
              <button
                type="button"
                onClick={openHistory}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <History className="h-4 w-4" />
                {t("speakingCamMockHistory")}
              </button>
            </div>
          </div>

          <SpeakingTopicVocabSection topicId={topicId} topicName={topicName} />

          <SpeakingTopicGenerateQuestions
            topicId={topicId}
            topicName={topicName}
            locale={locale}
            t={t}
            onAdded={refresh}
          />

          <div className="mb-5 flex flex-wrap gap-2">
            {(["1", "2", "3"] as const).map((part) => (
              <button
                key={part}
                type="button"
                onClick={() => {
                  setAddingPart(part);
                  setNewQuestionText("");
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
              >
                <Plus className="h-3.5 w-3.5" />
                {t("speakingAddQuestionPart").replace("{part}", part)}
              </button>
            ))}
          </div>

          {addingPart ? (
            <div className="mb-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
              <p className="text-sm font-medium text-zinc-800 dark:text-zinc-100">
                {t("speakingAddQuestionPart").replace("{part}", addingPart)}
              </p>
              <textarea
                value={newQuestionText}
                onChange={(e) => setNewQuestionText(e.target.value)}
                rows={addingPart === "2" ? 6 : 2}
                placeholder={
                  addingPart === "2"
                    ? t("addQuestionsPart2Placeholder")
                    : t("addQuestionsPlaceholder")
                }
                className="mt-2 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100"
              />
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleAddQuestion()}
                  disabled={!newQuestionText.trim()}
                  className="rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
                >
                  {t("add")}
                </button>
                <button
                  type="button"
                  onClick={() => setAddingPart(null)}
                  className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm dark:border-zinc-600"
                >
                  {t("cancel")}
                </button>
              </div>
            </div>
          ) : null}

          <SpeakingTopicReviewLayer topicId={topicId}>
            {currentQuestion ? (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                  {(() => {
                    const accent = speakingPartAccent(currentQuestion.part);
                    return (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-700 sm:px-6">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`inline-flex shrink-0 rounded-md px-2.5 py-0.5 text-xs font-medium ${accent.badge}`}
                            >
                              {currentQuestion.partTitle}
                            </span>
                            <span className="text-sm text-zinc-500 dark:text-zinc-400">
                              {t("speakingQuestionN").replace(
                                "{n}",
                                String(currentQuestion.number),
                              )}
                            </span>
                          </div>
                          {totalQuestions > 1 ? (
                            <span className="text-xs font-medium text-zinc-400">
                              {t("speakingExamRunnerProgress")
                                .replace("{current}", String(questionPage + 1))
                                .replace("{total}", String(totalQuestions))}
                            </span>
                          ) : null}
                        </div>

                        <article className="px-5 py-5 sm:px-6 sm:py-6">
                          <div
                            ref={questionBodyRef}
                            className="text-[15px] leading-7 text-zinc-800 dark:text-zinc-100"
                          >
                            {currentQuestion.part === "2" ? (
                              <Part2CueCardDisplay
                                text={currentQuestion.text}
                                t={t}
                                questionClassName="text-[17px] font-semibold leading-snug text-zinc-900 dark:text-zinc-50"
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
                        </article>

                        <div className="border-t border-zinc-200 px-5 py-3 dark:border-zinc-700 sm:px-6">
                          <QuestionActions
                            questionId={currentQuestion.questionId}
                          />
                        </div>
                      </>
                    );
                  })()}
                </div>

                <SpeakingSampleAnswersPanel
                  part={currentQuestion.part}
                  questionId={currentQuestion.questionId}
                  questionText={currentQuestion.text}
                  locale={locale === "vi" ? "vi" : "en"}
                  t={t}
                />

                {totalQuestions > 1 ? (
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      disabled={questionPage <= 0}
                      onClick={() => setQuestionPage((p) => Math.max(0, p - 1))}
                      className="inline-flex h-10 min-w-[7.5rem] items-center justify-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-medium disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      {t("previousPage")}
                    </button>
                    <button
                      type="button"
                      disabled={questionPage >= totalQuestions - 1}
                      onClick={() =>
                        setQuestionPage((p) =>
                          Math.min(totalQuestions - 1, p + 1),
                        )
                      }
                      className="inline-flex h-10 min-w-[7.5rem] items-center justify-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-medium disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800"
                    >
                      {t("nextPage")}
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-zinc-300 py-12 text-center text-sm text-zinc-500 dark:border-zinc-700">
                {t("speakingTopicNoQuestionsYet")}
              </p>
            )}
          </SpeakingTopicReviewLayer>
        </>
      )}
    </>
  );
}
