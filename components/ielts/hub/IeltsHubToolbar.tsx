"use client";

import { useState } from "react";
import type { IeltsHubSkill, IeltsHubViewMode } from "@/lib/ielts-hub-types";
import type { IeltsHubLibraryStats } from "@/lib/ielts-hub-stats";
import { ieltsHubTypeShortLabel } from "@/lib/ielts-hub-type-short-label";
import { IeltsHubBadge } from "@/components/ielts/hub/IeltsHubBadge";
import { IeltsHubPageHeader } from "@/components/ielts/hub/IeltsHubPageHeader";
import {
  IeltsHubFilterGroup,
  IeltsHubFilterHint,
  IeltsHubFilterLabel,
  IeltsHubFilterPanel,
} from "@/components/ielts/hub/IeltsHubFilterPanel";
import { useI18n } from "@/components/i18n-provider";

const VISIBLE_TYPE_BADGES = 6;

type Props = {
  skill: IeltsHubSkill;
  stats: IeltsHubLibraryStats;
  viewMode: IeltsHubViewMode;
  partFilter: number;
  passageCounts: Record<number, number>;
  fullCount: number;
  typeSectionCount: number;
  questionTypeOptions: Array<{ label: string; count: number }>;
  selectedQuestionTypes: string[];
  query: string;
  filteredCount: number;
  onViewModeChange: (mode: IeltsHubViewMode) => void;
  onPartFilterChange: (part: number) => void;
  onQuestionTypesChange: (types: string[]) => void;
  onQueryChange: (query: string) => void;
};

function hubResultLine(
  t: (key: "ieltsHubShowingCount" | "ieltsHubResultSingular" | "ieltsHubResultPlural") => string,
  filteredCount: number,
) {
  return (
    t("ieltsHubShowingCount").replace("{n}", String(filteredCount)) +
    (filteredCount === 1 ? t("ieltsHubResultSingular") : t("ieltsHubResultPlural"))
  );
}

function hubStatSubtitle(
  t: (key: "ieltsHubCambridgeRange" | "ieltsHubStatTests" | "ieltsHubStatSections" | "ieltsHubStatTypes") => string,
  stats: IeltsHubLibraryStats,
  typesWithContent: number,
) {
  const statParts: string[] = [
    t("ieltsHubCambridgeRange"),
    t("ieltsHubStatTests").replace("{n}", String(stats.testCount)),
  ];
  if (stats.sectionCount > 0) {
    statParts.push(
      t("ieltsHubStatSections").replace("{n}", String(stats.sectionCount)),
    );
  }
  if (typesWithContent > 0) {
    statParts.push(
      t("ieltsHubStatTypes").replace("{n}", String(typesWithContent)),
    );
  }
  return statParts.join(" · ");
}

export function IeltsHubToolbar({
  skill,
  stats,
  viewMode,
  partFilter,
  passageCounts,
  fullCount,
  typeSectionCount,
  questionTypeOptions,
  selectedQuestionTypes,
  query,
  filteredCount,
  onViewModeChange,
  onPartFilterChange,
  onQuestionTypesChange,
  onQueryChange,
}: Props) {
  const { t } = useI18n();
  const [showAllTypes, setShowAllTypes] = useState(false);

  const maxPart = skill === "listening" ? 4 : skill === "reading" ? 3 : 0;
  const supportsPassage = maxPart > 0;
  const supportsTypeView = typeSectionCount > 0;

  const visibleTypes = showAllTypes
    ? questionTypeOptions
    : questionTypeOptions.slice(0, VISIBLE_TYPE_BADGES);
  const hiddenTypeCount = Math.max(
    0,
    questionTypeOptions.length - VISIBLE_TYPE_BADGES,
  );

  const showTypeBadges = viewMode === "type" && skill !== "speaking";

  const toggleQuestionType = (label: string) => {
    if (selectedQuestionTypes.includes(label)) {
      onQuestionTypesChange(selectedQuestionTypes.filter((v) => v !== label));
    } else {
      onQuestionTypesChange([...selectedQuestionTypes, label]);
    }
  };

  const selectPassageView = (part: number) => {
    onViewModeChange("passage");
    onPartFilterChange(part);
  };

  const typesWithContent = questionTypeOptions.filter((o) => o.count > 0).length;

  return (
    <div className="space-y-3">
      <IeltsHubPageHeader
        skill={skill}
        title={t("ieltsHubCambridgeLibrary")}
        subtitle={hubStatSubtitle(t, stats, typesWithContent)}
        resultLine={hubResultLine(t, filteredCount)}
        query={query}
        onQueryChange={onQueryChange}
        searchPlaceholder={t("ieltsHubSearchPlaceholder")}
      />

      <IeltsHubFilterPanel>
        <div className="flex flex-wrap gap-1.5">
          {supportsPassage ? (
            <>
              <IeltsHubBadge
                active={viewMode === "passage" && partFilter === 0}
                onClick={() => selectPassageView(0)}
              >
                {t("ieltsHubAllPassages")}
              </IeltsHubBadge>
              {Array.from({ length: maxPart }, (_, i) => i + 1).map((part) => {
                const count = passageCounts[part] ?? 0;
                if (count === 0) return null;
                return (
                  <IeltsHubBadge
                    key={part}
                    active={viewMode === "passage" && partFilter === part}
                    onClick={() => selectPassageView(part)}
                  >
                    {skill === "listening"
                      ? t("ieltsHubPartLabel").replace("{n}", String(part))
                      : t("ieltsHubPassageLabel").replace("{n}", String(part))}
                    <span className="ml-1 opacity-60">({count})</span>
                  </IeltsHubBadge>
                );
              })}
            </>
          ) : null}
          <IeltsHubBadge
            active={viewMode === "full"}
            onClick={() => onViewModeChange("full")}
          >
            {t("ieltsHubFullTest")}
            <span className="ml-1 opacity-60">({fullCount})</span>
          </IeltsHubBadge>
          {supportsTypeView ? (
            <IeltsHubBadge
              active={viewMode === "type"}
              onClick={() => onViewModeChange("type")}
            >
              {t("ieltsHubByQuestionType")}
              <span className="ml-1 opacity-60">({typeSectionCount})</span>
            </IeltsHubBadge>
          ) : null}
        </div>

        {showTypeBadges && questionTypeOptions.length > 0 ? (
          <IeltsHubFilterGroup
            label={
              <>
                <IeltsHubFilterLabel skill={skill}>
                  {t("ieltsHubQuestionTypes")}
                </IeltsHubFilterLabel>
                <IeltsHubFilterHint>{t("ieltsHubTypeFilterOr")}</IeltsHubFilterHint>
              </>
            }
          >
            <div className="flex flex-wrap gap-1.5">
              {visibleTypes.map(({ label, count }) => (
                <IeltsHubBadge
                  key={label}
                  active={selectedQuestionTypes.includes(label)}
                  onClick={() => toggleQuestionType(label)}
                  title={label}
                >
                  {ieltsHubTypeShortLabel(label)}
                  {count > 0 ? (
                    <span className="ml-1 opacity-60">({count})</span>
                  ) : null}
                </IeltsHubBadge>
              ))}
              {hiddenTypeCount > 0 && !showAllTypes ? (
                <IeltsHubBadge
                  active={false}
                  onClick={() => setShowAllTypes(true)}
                >
                  {t("ieltsHubMoreTypes").replace("{n}", String(hiddenTypeCount))}
                </IeltsHubBadge>
              ) : null}
              {showAllTypes && questionTypeOptions.length > VISIBLE_TYPE_BADGES ? (
                <IeltsHubBadge active={false} onClick={() => setShowAllTypes(false)}>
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
