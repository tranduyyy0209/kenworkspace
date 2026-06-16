"use client";

import { useState } from "react";
import type { IeltsHubLibraryStats } from "@/lib/ielts-hub-stats";
import type {
  SpeakingPart1TopicId,
  SpeakingPart2TypeId,
  SpeakingPart3TopicId,
} from "@/lib/speaking-hub-metadata";
import { IeltsHubBadge } from "@/components/ielts/hub/IeltsHubBadge";
import { IeltsHubPageHeader } from "@/components/ielts/hub/IeltsHubPageHeader";
import {
  IeltsHubFilterGroup,
  IeltsHubFilterLabel,
  IeltsHubFilterPanel,
  IeltsHubFilterHint,
  IeltsHubSegmentRow,
} from "@/components/ielts/hub/IeltsHubFilterPanel";
import { IeltsHubSegment } from "@/components/ielts/hub/IeltsHubSegment";
import { useI18n } from "@/components/i18n-provider";

const VISIBLE_TOPICS = 8;

type Props = {
  stats: IeltsHubLibraryStats;
  partFilter: 0 | 1 | 2 | 3;
  part1Options: Array<{ id: SpeakingPart1TopicId; label: string; count: number }>;
  part2Options: Array<{ id: SpeakingPart2TypeId; label: string; count: number }>;
  part3Options: Array<{ id: SpeakingPart3TopicId; label: string; count: number }>;
  selectedPart1Topics: SpeakingPart1TopicId[];
  selectedPart2Types: SpeakingPart2TypeId[];
  selectedPart3Topics: SpeakingPart3TopicId[];
  query: string;
  filteredCount: number;
  fullCount: number;
  onPartFilterChange: (part: 0 | 1 | 2 | 3) => void;
  onPart1TopicsChange: (topics: SpeakingPart1TopicId[]) => void;
  onPart2TypesChange: (types: SpeakingPart2TypeId[]) => void;
  onPart3TopicsChange: (topics: SpeakingPart3TopicId[]) => void;
  onQueryChange: (query: string) => void;
};

function toggleId<T extends string>(current: T[], id: T): T[] {
  return current.includes(id)
    ? current.filter((v) => v !== id)
    : [...current, id];
}

export function IeltsSpeakingHubToolbar({
  stats,
  partFilter,
  part1Options,
  part2Options,
  part3Options,
  selectedPart1Topics,
  selectedPart2Types,
  selectedPart3Topics,
  query,
  filteredCount,
  fullCount,
  onPartFilterChange,
  onPart1TopicsChange,
  onPart2TypesChange,
  onPart3TopicsChange,
  onQueryChange,
}: Props) {
  const { t } = useI18n();
  const [showAllP3, setShowAllP3] = useState(false);

  const visibleP3 = showAllP3
    ? part3Options
    : part3Options.slice(0, VISIBLE_TOPICS);
  const hiddenP3 = Math.max(0, part3Options.length - VISIBLE_TOPICS);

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

  const handlePartChange = (part: 0 | 1 | 2 | 3) => {
    onPartFilterChange(part);
    if (part !== 1) onPart1TopicsChange([]);
    if (part !== 2) onPart2TypesChange([]);
    if (part !== 3) onPart3TopicsChange([]);
  };

  return (
    <div className="space-y-3">
      <IeltsHubPageHeader
        skill="speaking"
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
            skill="speaking"
            active={partFilter === 0}
            onClick={() => handlePartChange(0)}
          >
            {t("ieltsHubAllTests")}
            <span className="ml-1 opacity-60">({fullCount})</span>
          </IeltsHubSegment>
          <IeltsHubSegment
            skill="speaking"
            active={partFilter === 1}
            onClick={() => handlePartChange(1)}
          >
            {t("ieltsHubPartLabel").replace("{n}", "1")}
          </IeltsHubSegment>
          <IeltsHubSegment
            skill="speaking"
            active={partFilter === 2}
            onClick={() => handlePartChange(2)}
          >
            {t("ieltsHubPartLabel").replace("{n}", "2")}
          </IeltsHubSegment>
          <IeltsHubSegment
            skill="speaking"
            active={partFilter === 3}
            onClick={() => handlePartChange(3)}
          >
            {t("ieltsHubPartLabel").replace("{n}", "3")}
          </IeltsHubSegment>
        </IeltsHubSegmentRow>

        {partFilter === 0 ? (
          <IeltsHubFilterHint>{t("ieltsHubSpeakingPickPartHint")}</IeltsHubFilterHint>
        ) : null}

        {partFilter === 1 ? (
          <IeltsHubFilterGroup
            label={
              <IeltsHubFilterLabel skill="speaking">
                {t("ieltsHubSpeakingPart1Topics")}
              </IeltsHubFilterLabel>
            }
          >
            <div className="flex flex-wrap gap-1.5">
              {part1Options.map(({ id, label, count }) => (
                <IeltsHubBadge
                  key={id}
                  active={selectedPart1Topics.includes(id)}
                  onClick={() =>
                    onPart1TopicsChange(toggleId(selectedPart1Topics, id))
                  }
                  title={label}
                >
                  {label}
                  {count > 0 ? (
                    <span className="ml-1 opacity-60">({count})</span>
                  ) : null}
                </IeltsHubBadge>
              ))}
            </div>
          </IeltsHubFilterGroup>
        ) : null}

        {partFilter === 2 ? (
          <IeltsHubFilterGroup
            label={
              <IeltsHubFilterLabel skill="speaking">
                {t("ieltsHubSpeakingPart2Types")}
              </IeltsHubFilterLabel>
            }
          >
            <div className="flex flex-wrap gap-1.5">
              {part2Options.map(({ id, label, count }) => (
                <IeltsHubBadge
                  key={id}
                  active={selectedPart2Types.includes(id)}
                  onClick={() =>
                    onPart2TypesChange(toggleId(selectedPart2Types, id))
                  }
                  title={label}
                >
                  {label}
                  {count > 0 ? (
                    <span className="ml-1 opacity-60">({count})</span>
                  ) : null}
                </IeltsHubBadge>
              ))}
            </div>
          </IeltsHubFilterGroup>
        ) : null}

        {partFilter === 3 ? (
          <IeltsHubFilterGroup
            label={
              <IeltsHubFilterLabel skill="speaking">
                {t("ieltsHubSpeakingPart3Topics")}
              </IeltsHubFilterLabel>
            }
          >
            <div className="flex flex-wrap gap-1.5">
              {visibleP3.map(({ id, label, count }) => (
                <IeltsHubBadge
                  key={id}
                  active={selectedPart3Topics.includes(id)}
                  onClick={() =>
                    onPart3TopicsChange(toggleId(selectedPart3Topics, id))
                  }
                  title={label}
                >
                  {label}
                  {count > 0 ? (
                    <span className="ml-1 opacity-60">({count})</span>
                  ) : null}
                </IeltsHubBadge>
              ))}
              {hiddenP3 > 0 && !showAllP3 ? (
                <IeltsHubBadge active={false} onClick={() => setShowAllP3(true)}>
                  {t("ieltsHubMoreTypes").replace("{n}", String(hiddenP3))}
                </IeltsHubBadge>
              ) : null}
              {showAllP3 && part3Options.length > VISIBLE_TOPICS ? (
                <IeltsHubBadge active={false} onClick={() => setShowAllP3(false)}>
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
