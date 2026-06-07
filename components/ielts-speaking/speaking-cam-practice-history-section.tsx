"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Loader2, Trash2 } from "lucide-react";
import { SpeakingFeedbackPanel } from "@/components/ielts-speaking/SpeakingFeedbackPanel";
import { formatBandDisplay } from "@/lib/ielts-speaking-mock-score";
import type { CamPracticeHistoryQuestion } from "@/lib/speaking-cam-practice-history";
import { useI18n } from "@/components/i18n-provider";
import { speakingPartAccent } from "@/components/ielts-speaking/speaking-part-accent";

function attemptKey(questionId: string, practicedAt: string, index: number) {
  return `${questionId}:${practicedAt}:${index}`;
}

export function SpeakingCamPracticeHistorySection({
  questions,
  embedded = false,
  hideSectionTitle = false,
  deletingKey = null,
  onDeleteAttempt,
  onDeleteQuestion,
}: {
  questions: CamPracticeHistoryQuestion[];
  embedded?: boolean;
  hideSectionTitle?: boolean;
  deletingKey?: string | null;
  onDeleteAttempt?: (input: {
    questionId: string;
    practicedAt: string;
  }) => void | Promise<void>;
  onDeleteQuestion?: (questionId: string) => void | Promise<void>;
}) {
  const { t } = useI18n();
  const [expandedKey, setExpandedKey] = useState<string | null>(() => {
    const first = questions[0]?.attempts[0];
    const qid = questions[0]?.questionId;
    if (first && qid) return attemptKey(qid, first.practicedAt, 0);
    return null;
  });

  if (questions.length === 0) return null;

  async function confirmDeleteAttempt(
    questionId: string,
    practicedAt: string,
  ) {
    if (!onDeleteAttempt) return;
    const ok = window.confirm(t("speakingCamHistoryDeleteAttemptConfirm"));
    if (!ok) return;
    await onDeleteAttempt({ questionId, practicedAt });
  }

  async function confirmDeleteQuestion(questionId: string) {
    if (!onDeleteQuestion) return;
    const ok = window.confirm(t("speakingCamHistoryDeleteQuestionConfirm"));
    if (!ok) return;
    await onDeleteQuestion(questionId);
  }

  return (
    <section
      className={
        embedded
          ? "rounded-xl border border-sky-200/80 bg-gradient-to-b from-sky-50/80 to-white p-4 dark:border-sky-900/50 dark:from-sky-950/30 dark:to-zinc-900"
          : "mb-4 rounded-2xl border border-sky-200/80 bg-gradient-to-b from-sky-50/80 to-white p-5 shadow-sm dark:border-sky-900/50 dark:from-sky-950/30 dark:to-zinc-900"
      }
    >
      {!hideSectionTitle ? (
        <div className="mb-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-sky-800/80 dark:text-sky-300/90">
            {t("speakingCamPracticeHistoryTitle")}
          </p>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {t("speakingCamPracticeHistoryDesc")}
          </p>
        </div>
      ) : null}

      <ul className="space-y-4">
        {questions.map((question) => {
          const accent = speakingPartAccent(question.part);
          const questionDeleting =
            deletingKey === `question:${question.questionId}`;
          return (
            <li
              key={question.questionId}
              className={`rounded-xl border bg-white/90 dark:bg-zinc-900/70 ${accent.card}`}
            >
              <div className="flex items-start justify-between gap-2 border-b border-zinc-200/80 px-4 py-3 dark:border-zinc-700/80">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold uppercase tracking-wide opacity-80">
                    {question.label}
                  </p>
                  <p className="mt-1 text-sm font-medium leading-relaxed text-zinc-900 dark:text-zinc-100">
                    {question.questionText.length > 160
                      ? `${question.questionText.slice(0, 160)}…`
                      : question.questionText}
                  </p>
                </div>
                {onDeleteQuestion ? (
                  <button
                    type="button"
                    disabled={Boolean(deletingKey)}
                    onClick={() => void confirmDeleteQuestion(question.questionId)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/40"
                    title={t("speakingCamHistoryDeleteQuestion")}
                  >
                    {questionDeleting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    <span className="hidden sm:inline">
                      {t("speakingCamHistoryDeleteQuestion")}
                    </span>
                  </button>
                ) : null}
              </div>
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {question.attempts.map((attempt, index) => {
                  const key = attemptKey(
                    question.questionId,
                    attempt.practicedAt,
                    index,
                  );
                  const open = expandedKey === key;
                  const attemptDeleting =
                    deletingKey ===
                    `attempt:${question.questionId}:${attempt.practicedAt}`;
                  return (
                    <li key={key}>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setExpandedKey(open ? null : key)}
                          className="flex min-w-0 flex-1 items-center gap-2 px-4 py-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                        >
                          {open ? (
                            <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
                          ) : (
                            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />
                          )}
                          <span className="min-w-0 flex-1 text-sm text-zinc-600 dark:text-zinc-400">
                            {new Date(attempt.practicedAt).toLocaleString()}
                          </span>
                          <span className="shrink-0 font-mono text-base font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                            {formatBandDisplay(attempt.overallBand)}
                          </span>
                        </button>
                        {onDeleteAttempt ? (
                          <button
                            type="button"
                            disabled={Boolean(deletingKey)}
                            onClick={() =>
                              void confirmDeleteAttempt(
                                question.questionId,
                                attempt.practicedAt,
                              )
                            }
                            className="mr-3 inline-flex shrink-0 items-center rounded-lg p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/40"
                            aria-label={t("speakingCamHistoryDeleteAttempt")}
                            title={t("speakingCamHistoryDeleteAttempt")}
                          >
                            {attemptDeleting ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        ) : null}
                      </div>
                      {open ? (
                        <div className="border-t border-zinc-100 px-4 py-3 dark:border-zinc-800">
                          {attempt.audioUrl ? (
                            <audio
                              controls
                              src={attempt.audioUrl}
                              className="mb-3 w-full max-w-md"
                              preload="metadata"
                            />
                          ) : null}
                          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                            {t("yourAnswerLabel")}
                          </p>
                          <p className="mt-1 whitespace-pre-wrap text-sm text-zinc-700 dark:text-zinc-300">
                            {attempt.answer}
                          </p>
                          {attempt.feedback ? (
                            <div className="mt-3">
                              <SpeakingFeedbackPanel
                                part={question.part}
                                feedback={attempt.feedback}
                                fluency={attempt.fluency}
                                t={t}
                              />
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
