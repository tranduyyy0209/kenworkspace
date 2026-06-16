"use client";

import { useState } from "react";
import type { IeltsHubLibraryStats } from "@/lib/ielts-hub-stats";
import {
  writingTask1TypeShortLabel,
  type WritingTask1TypeId,
  type WritingTask2TopicId,
} from "@/lib/writing-hub-metadata";
import { IeltsHubBadge } from "@/components/ielts/hub/IeltsHubBadge";
import { IeltsHubPageHeader } from "@/components/ielts/hub/IeltsHubPageHeader";
import {
  IeltsHubFilterGroup,
  IeltsHubFilterHint,
  IeltsHubFilterLabel,
  IeltsHubFilterPanel,
  IeltsHubSegmentRow,
} from "@/components/ielts/hub/IeltsHubFilterPanel";
import { IeltsHubSegment } from "@/components/ielts/hub/IeltsHubSegment";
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

  const resultLine =
    t("ieltsHubShowingCount").replace("{n}", String(filteredCount)) +
    (filteredCount === 1
      ? t("ieltsHubResultSingular")
      : t("ieltsHubResultPlural"));

  return (
    <div className="space-y-3">
      <IeltsHubPageHeader
        skill="writing"
        title={t("ieltsHubCambridgeLibrary")}
        subtitle={statParts.join(" · ")}
        resultLine={resultLine}
        query={query}
        onQueryChange={onQueryChange}
        searchPlaceholder={t("ieltsHubSearchPlaceholder")}
      />

      <IeltsHubFilterPanel>
        <IeltsHubSegmentRow>
          <IeltsHubSegment
            skill="writing"
            active={taskFilter === 0}
            onClick={() => onTaskFilterChange(0)}
          >
            {t("ieltsHubAllTests")}
            <span className="ml-1 opacity-60">({fullCount})</span>
          </IeltsHubSegment>
          <IeltsHubSegment
            skill="writing"
            active={taskFilter === 1}
            onClick={() => onTaskFilterChange(1)}
          >
            {t("writingTask1")}
          </IeltsHubSegment>
          <IeltsHubSegment
            skill="writing"
            active={taskFilter === 2}
            onClick={() => onTaskFilterChange(2)}
          >
            {t("writingTask2")}
          </IeltsHubSegment>
        </IeltsHubSegmentRow>

        {taskFilter === 0 ? (
          <IeltsHubFilterHint>{t("ieltsHubWritingPickTaskHint")}</IeltsHubFilterHint>
        ) : null}

        {taskFilter === 1 ? (
          <IeltsHubFilterGroup
            label={
              <>
                <IeltsHubFilterLabel skill="writing">
                  {t("ieltsHubWritingTask1TypesLabel")}
                </IeltsHubFilterLabel>
                <IeltsHubFilterHint>{t("ieltsHubTypeFilterOr")}</IeltsHubFilterHint>
              </>
            }
          >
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
          </IeltsHubFilterGroup>
        ) : null}

        {taskFilter === 2 ? (
          <IeltsHubFilterGroup
            label={
              <>
                <IeltsHubFilterLabel skill="writing">
                  {t("ieltsHubWritingTask2TopicsLabel")}
                </IeltsHubFilterLabel>
                <IeltsHubFilterHint>{t("ieltsHubTypeFilterOr")}</IeltsHubFilterHint>
              </>
            }
          >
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
          </IeltsHubFilterGroup>
        ) : null}
      </IeltsHubFilterPanel>
    </div>
  );
}
