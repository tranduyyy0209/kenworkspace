"use client";

import { formatIeltsBand } from "@/lib/ielts-writing-feedback";
import {
  formatWritingHubRelativeTime,
  writingScoresForCard,
  type WritingHubCardProgress,
} from "@/lib/writing-hub-card-progress";
import { useI18n } from "@/components/i18n-provider";

function CriterionGrid({
  scores,
}: {
  scores: NonNullable<ReturnType<typeof writingScoresForCard>>;
}) {
  return (
    <div className="grid grid-cols-4 gap-1 text-[9px] leading-tight text-zinc-600 dark:text-zinc-300">
      <div>
        <span className="text-zinc-400">TA</span>{" "}
        <span className="font-semibold tabular-nums text-zinc-800 dark:text-zinc-100">
          {formatIeltsBand(scores.ta)}
        </span>
      </div>
      <div>
        <span className="text-zinc-400">CC</span>{" "}
        <span className="font-semibold tabular-nums text-zinc-800 dark:text-zinc-100">
          {formatIeltsBand(scores.cc)}
        </span>
      </div>
      <div>
        <span className="text-zinc-400">LR</span>{" "}
        <span className="font-semibold tabular-nums text-zinc-800 dark:text-zinc-100">
          {formatIeltsBand(scores.lr)}
        </span>
      </div>
      <div>
        <span className="text-zinc-400">GRA</span>{" "}
        <span className="font-semibold tabular-nums text-zinc-800 dark:text-zinc-100">
          {formatIeltsBand(scores.gra)}
        </span>
      </div>
    </div>
  );
}

export function WritingHubCardProgressPanel({
  progress,
  task,
  compact = false,
}: {
  progress: WritingHubCardProgress;
  task?: 1 | 2;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const relative = formatWritingHubRelativeTime(progress.lastUpdated);
  const scores = writingScoresForCard(progress, task);
  const showTask1 = task !== 2 && progress.task1;
  const showTask2 = task !== 1 && progress.task2;

  if (compact && task) {
    const taskDraft =
      (task === 1 && progress.draftTasks > 0 && !progress.task1) ||
      (task === 2 && progress.draftTasks > 0 && !progress.task2);
    if (!scores && !taskDraft) return null;
    return (
      <div className="mt-auto space-y-0.5 rounded-lg border border-zinc-100 bg-zinc-50 px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-800/60">
        {scores ? (
          <p className="text-xs font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
            {t("ieltsHubOverallBand").replace(
              "{band}",
              formatIeltsBand(scores.overall),
            )}
          </p>
        ) : (
          <p className="text-[10px] font-medium text-amber-700 dark:text-amber-300">
            {t("ieltsHubWritingDraft").replace("{n}", "1")}
          </p>
        )}
        {relative ? (
          <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
            {t("ieltsHubLastAttempt").replace("{when}", relative)}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mt-1.5 space-y-1.5 rounded-lg border border-zinc-100 bg-zinc-50 px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-800/60">
      {showTask1 ? (
        <div>
          <p className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
            {t("writingTask1")} · {t("ieltsHubLastScore")}
          </p>
          <p className="text-xs font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
            {t("ieltsHubOverallBand").replace(
              "{band}",
              formatIeltsBand(progress.task1!.overall),
            )}
          </p>
          <CriterionGrid scores={progress.task1!} />
        </div>
      ) : null}
      {showTask2 ? (
        <div className={showTask1 ? "border-t border-zinc-200 pt-1.5 dark:border-zinc-600" : ""}>
          <p className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
            {t("writingTask2")} · {t("ieltsHubLastScore")}
          </p>
          <p className="text-xs font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
            {t("ieltsHubOverallBand").replace(
              "{band}",
              formatIeltsBand(progress.task2!.overall),
            )}
          </p>
          <CriterionGrid scores={progress.task2!} />
        </div>
      ) : null}
      {!showTask1 && !showTask2 && progress.draftTasks > 0 ? (
        <p className="text-[10px] font-medium text-amber-700 dark:text-amber-300">
          {t("ieltsHubWritingDraft").replace("{n}", String(progress.draftTasks))}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-zinc-500 dark:text-zinc-400">
        {progress.scoredTasks > 0 ? (
          <span>
            {t("ieltsHubScoredTasks").replace("{n}", String(progress.scoredTasks))}
          </span>
        ) : null}
        {relative ? (
          <span>
            {t("ieltsHubLastAttempt").replace("{when}", relative)}
          </span>
        ) : null}
      </div>
    </div>
  );
}
