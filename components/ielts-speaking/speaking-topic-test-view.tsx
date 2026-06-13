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
  topicSharePath,
  topicSingleQuestionExam,
} from "@/lib/custom-speaking-topic";
import { speakingCamSegmentId } from "@/lib/speaking-cam-segment-id";
import { useI18n } from "@/components/i18n-provider";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  History,
  Mic,
  Play,
  Plus,
  Trash2,
} from "lucide-react";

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
  const { t } = useI18n();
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
  const [linkCopied, setLinkCopied] = useState(false);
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
      setTopicName(data.topicName ?? topicName);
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
  }, [topicId, topicName]);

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
  }, [topicId]);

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

  async function copyShareLink() {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}${topicSharePath(topicId)}`
        : topicSharePath(topicId);
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      /* ignore */
    }
  }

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
          <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-800 dark:bg-zinc-900/60 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {topicName}
              </p>
              <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                {t("speakingTopicCamStyleHint")}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setContinuousOpen(true)}
                disabled={totalQuestions === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
              >
                <Play className="h-4 w-4" />
                {t("speakingExamContinuous")}
              </button>
              <button
                type="button"
                onClick={openHistory}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300/80 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-100 dark:hover:bg-emerald-950/60"
              >
                <History className="h-4 w-4" />
                {t("speakingCamMockHistory")}
              </button>
              <button
                type="button"
                onClick={() => void copyShareLink()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              >
                <Copy className="h-4 w-4" />
                {linkCopied ? t("speakingTutorLinkCopied") : t("speakingTopicShareLink")}
              </button>
            </div>
          </div>

          <div className="mb-4 flex flex-wrap gap-2">
            {(["1", "2", "3"] as const).map((part) => (
              <button
                key={part}
                type="button"
                onClick={() => {
                  setAddingPart(part);
                  setNewQuestionText("");
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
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
                          <QuestionActions questionId={currentQuestion.questionId} />
                        </div>
                      </article>

                      <div className="mt-4 flex h-11 shrink-0 items-center justify-between gap-3">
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
                    </>
                  );
                })()}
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
