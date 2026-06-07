"use client";

import { useCallback, useEffect } from "react";
import { History, Loader2, Trash2, X } from "lucide-react";
import { SpeakingCamMockReview } from "@/components/ielts-speaking/speaking-cam-mock-review";
import { SpeakingCamPracticeHistorySection } from "@/components/ielts-speaking/speaking-cam-practice-history-section";
import type { CamPracticeHistoryQuestion } from "@/lib/speaking-cam-practice-history";
import type { CamMockConversationTurn } from "@/lib/speaking-cam-mock-session";
import { useI18n } from "@/components/i18n-provider";

export type CamMockHistorySession = {
  title: string;
  conversation: CamMockConversationTurn[];
  overallBand: number | null;
  completedAt: string | null;
  audioUrl: string | null;
  backfilled?: boolean;
  audioParts?: { turnId: string; label: string; audioUrl: string | null }[];
};

export function SpeakingCamMockHistoryModal({
  open,
  session,
  practiceQuestions = [],
  deletingKey = null,
  onClose,
  onDeleteMock,
  onDeleteAttempt,
  onDeleteQuestion,
}: {
  open: boolean;
  session: CamMockHistorySession | null;
  practiceQuestions?: CamPracticeHistoryQuestion[];
  deletingKey?: string | null;
  onClose: () => void;
  onDeleteMock?: () => void | Promise<void>;
  onDeleteAttempt?: (input: {
    questionId: string;
    practicedAt: string;
  }) => void | Promise<void>;
  onDeleteQuestion?: (questionId: string) => void | Promise<void>;
}) {
  const { t } = useI18n();

  const handleClose = useCallback(() => {
    if (deletingKey) return;
    onClose();
  }, [deletingKey, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, handleClose]);

  if (!open) return null;

  const hasMock =
    session != null &&
    (session.conversation.length > 0 ||
      Boolean(session.audioUrl) ||
      (session.audioParts?.some((p) => p.audioUrl) ?? false));
  const hasPractice = practiceQuestions.length > 0;
  const mockDeleting = deletingKey === "mock";

  async function confirmDeleteMock() {
    if (!onDeleteMock) return;
    const ok = window.confirm(t("speakingCamHistoryDeleteMockConfirm"));
    if (!ok) return;
    await onDeleteMock();
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cam-mock-history-title"
      onClick={handleClose}
    >
      <div
        className="flex max-h-[min(92vh,720px)] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3 dark:border-zinc-700 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <History className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <h2
              id="cam-mock-history-title"
              className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100"
            >
              {t("speakingCamMockHistory")}
            </h2>
          </div>
          <button
            type="button"
            disabled={Boolean(deletingKey)}
            onClick={handleClose}
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-50 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
            aria-label={t("ariaClose")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          <div className="flex flex-col gap-6">
            {hasMock && session ? (
              <section>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-emerald-800/90 dark:text-emerald-300/90">
                    {t("speakingCamHistoryFullTestSection")}
                  </p>
                  {onDeleteMock ? (
                    <button
                      type="button"
                      disabled={Boolean(deletingKey)}
                      onClick={() => void confirmDeleteMock()}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      {mockDeleting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      {t("speakingCamHistoryDeleteMock")}
                    </button>
                  ) : null}
                </div>
                <SpeakingCamMockReview
                  title={session.title}
                  conversation={session.conversation}
                  overallBand={session.overallBand}
                  completedAt={session.completedAt}
                  audioUrl={session.audioUrl}
                  backfilled={session.backfilled}
                  audioParts={session.audioParts}
                  embedded
                  conversationOnly
                  hideSectionTitle
                />
              </section>
            ) : null}
            {hasPractice ? (
              <section>
                <p className="mb-1 text-xs font-bold uppercase tracking-wide text-sky-800/90 dark:text-sky-300/90">
                  {t("speakingCamHistoryPerQuestionSection")}
                </p>
                <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">
                  {t("speakingCamPracticeHistoryDesc")}
                </p>
                <SpeakingCamPracticeHistorySection
                  questions={practiceQuestions}
                  embedded
                  hideSectionTitle
                  deletingKey={deletingKey}
                  onDeleteAttempt={onDeleteAttempt}
                  onDeleteQuestion={onDeleteQuestion}
                />
              </section>
            ) : null}
            {!hasMock && !hasPractice ? (
              <p className="py-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                {t("speakingCamHistoryEmpty")}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
