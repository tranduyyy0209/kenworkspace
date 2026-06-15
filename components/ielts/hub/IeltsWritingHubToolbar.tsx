"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import type { IeltsHubLibraryStats } from "@/lib/ielts-hub-stats";
import {
  writingTask1TypeShortLabel,
  type WritingTask1TypeId,
  type WritingTask2TopicId,
} from "@/lib/writing-hub-metadata";
import { IeltsHubBadge } from "@/components/ielts/hub/IeltsHubBadge";
import { useI18n } from "@/components/i18n-provider";

const VISIBLE_TOPICS = 8;

type Props = {
  stats: IeltsHubLibraryStats;
  taskFilter: 0 | 1 | 2;
  task1TypeOptions: Array<{ id: WritingTask1TypeId; label: string; count: number }>;
  task2TopicOptions: Array<{ id: WritingTask2TopicId; label: string; count: number }>;
  selectedTask1Types: WritingTask1TypeId[];
  selectedTask2Topics: WritingTask2TopicId[];
  query: string;
  filteredCount: number;
  fullCount: number;
  onTaskFilterChange: (task: 0 | 1 | 2) => void;
  onTask1TypesChange: (types: WritingTask1TypeId[]) => void;
  onTask2TopicsChange: (topics: WritingTask2TopicId[]) => void;
  onQueryChange: (query: string) => void;
};

function toggleId<T extends string>(current: T[], id: T): T[] {
  return current.includes(id)
    ? current.filter((v) => v !== id)
    : [...current, id];
}

export function IeltsWritingHubToolbar({
  stats,
  taskFilter,
  task1TypeOptions,
  task2TopicOptions,
  selectedTask1Types,
  selectedTask2Topics,
  query,
  filteredCount,
  fullCount,
  onTaskFilterChange,
  onTask1TypesChange,
  onTask2TopicsChange,
  onQueryChange,
}: Props) {
  const { t } = useI18n();
  const [showAllTopics, setShowAllTopics] = useState(false);

  const visibleTopics = showAllTopics
    ? task2TopicOptions
    : task2TopicOptions.slice(0, VISIBLE_TOPICS);
  const hiddenTopicCount = Math.max(
    0,
    task2TopicOptions.length - VISIBLE_TOPICS,
  );

  const statParts = [
    t("ieltsHubCambridgeRange"),
    t("ieltsHubStatTests").replace("{n}", String(stats.testCount)),
    t("ieltsHubStatSections").replace("{n}", String(stats.sectionCount)),
  ];

  return (
    <div className="space-y-3 border-b border-zinc-200 pb-4 dark:border-zinc-700">
      <div className="min-w-0">
        <h1 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50 sm:text-base">
          {t("ieltsWriting")}
        </h1>
        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
          {statParts.join(" · ")}
        </p>
        <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
          {t("ieltsHubShowingCount").replace("{n}", String(filteredCount))}
          {filteredCount === 1
            ? t("ieltsHubResultSingular")
            : t("ieltsHubResultPlural")}
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <IeltsHubBadge
            active={taskFilter === 0}
            onClick={() => onTaskFilterChange(0)}
          >
            {t("ieltsHubAllTests")}
            <span className="ml-1 opacity-60">({fullCount})</span>
          </IeltsHubBadge>
          <IeltsHubBadge
            active={taskFilter === 1}
            onClick={() => onTaskFilterChange(1)}
          >
            {t("writingTask1")}
          </IeltsHubBadge>
          <IeltsHubBadge
            active={taskFilter === 2}
            onClick={() => onTaskFilterChange(2)}
          >
            {t("writingTask2")}
          </IeltsHubBadge>
        </div>
        <div className="relative w-full sm:max-w-xs sm:shrink-0">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={t("ieltsHubSearchPlaceholder")}
            className="w-full rounded-lg border border-zinc-200 bg-white py-2 pl-8 pr-3 text-xs text-zinc-900 outline-none transition focus:border-zinc-400 focus:ring-1 focus:ring-zinc-300 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-zinc-500"
          />
        </div>
      </div>

      {taskFilter === 0 ? (
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
          {t("ieltsHubWritingPickTaskHint")}
        </p>
      ) : null}

      {taskFilter === 1 ? (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              {t("ieltsHubWritingTask1TypesLabel")}
            </span>
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
              {t("ieltsHubTypeFilterOr")}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {task1TypeOptions.map(({ id, label, count }) => (
              <IeltsHubBadge
                key={id}
                active={selectedTask1Types.includes(id)}
                onClick={() =>
                  onTask1TypesChange(toggleId(selectedTask1Types, id))
                }
                title={label}
              >
                {writingTask1TypeShortLabel(id)}
                {count > 0 ? (
                  <span className="ml-1 opacity-60">({count})</span>
                ) : null}
              </IeltsHubBadge>
            ))}
          </div>
        </div>
      ) : null}

      {taskFilter === 2 ? (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              {t("ieltsHubWritingTask2TopicsLabel")}
            </span>
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
              {t("ieltsHubTypeFilterOr")}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {visibleTopics.map(({ id, label, count }) => (
              <IeltsHubBadge
                key={id}
                active={selectedTask2Topics.includes(id)}
                onClick={() =>
                  onTask2TopicsChange(toggleId(selectedTask2Topics, id))
                }
                title={label}
              >
                {label}
                {count > 0 ? (
                  <span className="ml-1 opacity-60">({count})</span>
                ) : null}
              </IeltsHubBadge>
            ))}
            {hiddenTopicCount > 0 && !showAllTopics ? (
              <IeltsHubBadge
                active={false}
                onClick={() => setShowAllTopics(true)}
              >
                {t("ieltsHubMoreTypes").replace("{n}", String(hiddenTopicCount))}
              </IeltsHubBadge>
            ) : null}
            {showAllTopics && task2TopicOptions.length > VISIBLE_TOPICS ? (
              <IeltsHubBadge active={false} onClick={() => setShowAllTopics(false)}>
                {t("ieltsHubLessTypes")}
              </IeltsHubBadge>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
