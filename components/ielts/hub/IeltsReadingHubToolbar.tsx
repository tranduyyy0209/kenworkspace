"use client";

import type { IeltsHubLibraryStats } from "@/lib/ielts-hub-stats";
import type { IeltsHubViewMode } from "@/lib/ielts-hub-types";
import {
  groupAllSubtypesSelected,
  groupSomeSubtypesSelected,
  labelsWithContentInGroup,
  type ReadingGroupCount,
  type ReadingQuestionGroupId,
} from "@/lib/reading-hub-question-groups";
import { IeltsHubBadge } from "@/components/ielts/hub/IeltsHubBadge";
import { IeltsHubPageHeader } from "@/components/ielts/hub/IeltsHubPageHeader";
import {
  IeltsHubFilterGroup,
  IeltsHubFilterLabel,
  IeltsHubFilterPanel,
} from "@/components/ielts/hub/IeltsHubFilterPanel";
import { useI18n } from "@/components/i18n-provider";

type Props = {
  stats: IeltsHubLibraryStats;
  viewMode: IeltsHubViewMode;
  partFilter: number;
  passageCounts: Record<number, number>;
  fullCount: number;
  typeSectionCount: number;
  groupOptions: ReadingGroupCount[];
  selectedQuestionTypes: string[];
  query: string;
  filteredCount: number;
  onViewModeChange: (mode: IeltsHubViewMode) => void;
  onPartFilterChange: (part: number) => void;
  onQuestionTypesChange: (types: string[]) => void;
  onQueryChange: (query: string) => void;
};

const GROUP_I18N = {
  gap_filling: "readingHubGroupGapFilling",
  true_false: "readingHubGroupTrueFalse",
  matching: "readingHubGroupMatching",
  multiple_choice: "readingHubGroupMultipleChoice",
  map_diagram: "readingHubGroupMapDiagram",
  other: "readingHubGroupOther",
} as const satisfies Record<ReadingQuestionGroupId, string>;

function groupLabel(
  id: ReadingQuestionGroupId,
  t: (key: (typeof GROUP_I18N)[ReadingQuestionGroupId]) => string,
): string {
  return t(GROUP_I18N[id]);
}

export function IeltsReadingHubToolbar({
  stats,
  viewMode,
  partFilter,
  passageCounts,
  fullCount,
  typeSectionCount,
  groupOptions,
  selectedQuestionTypes,
  query,
  filteredCount,
  onViewModeChange,
  onPartFilterChange,
  onQuestionTypesChange,
  onQueryChange,
}: Props) {
  const { t } = useI18n();

  const showTypeGroups = viewMode === "type";

  const selectPassageView = (part: number) => {
    onViewModeChange("passage");
    onPartFilterChange(part);
  };

  const toggleGroup = (group: ReadingGroupCount) => {
    const labels = labelsWithContentInGroup(group);
    if (labels.length === 0) return;

    if (viewMode !== "type") {
      onViewModeChange("type");
    }

    const allOn = groupAllSubtypesSelected(group, selectedQuestionTypes);
    if (allOn) {
      onQuestionTypesChange(
        selectedQuestionTypes.filter((l) => !labels.includes(l)),
      );
    } else {
      onQuestionTypesChange([
        ...new Set([...selectedQuestionTypes, ...labels]),
      ]);
    }
  };

  const statParts = [
    t("ieltsHubCambridgeRange"),
    t("ieltsHubStatTests").replace("{n}", String(stats.testCount)),
    t("ieltsHubStatSections").replace("{n}", String(stats.sectionCount)),
    t("ieltsHubStatTypes").replace(
      "{n}",
      String(groupOptions.filter((g) => g.count > 0).length),
    ),
  ];

  const resultLine =
    t("ieltsHubShowingCount").replace("{n}", String(filteredCount)) +
    (filteredCount === 1
      ? t("ieltsHubResultSingular")
      : t("ieltsHubResultPlural"));

  return (
    <div className="space-y-3">
      <IeltsHubPageHeader
        skill="reading"
        title={t("ieltsHubCambridgeLibrary")}
        subtitle={statParts.join(" · ")}
        resultLine={resultLine}
        query={query}
        onQueryChange={onQueryChange}
        searchPlaceholder={t("ieltsHubSearchPlaceholder")}
      />

      <IeltsHubFilterPanel>
        <div className="flex flex-wrap gap-1.5">
          <IeltsHubBadge
            active={viewMode === "passage" && partFilter === 0}
            onClick={() => selectPassageView(0)}
          >
            {t("ieltsHubAllPassages")}
          </IeltsHubBadge>
          {([1, 2, 3] as const).map((part) => {
            const count = passageCounts[part] ?? 0;
            if (count === 0) return null;
            return (
              <IeltsHubBadge
                key={part}
                active={viewMode === "passage" && partFilter === part}
                onClick={() => selectPassageView(part)}
              >
                {t("ieltsHubPassageLabel").replace("{n}", String(part))}
                <span className="opacity-60">({count})</span>
              </IeltsHubBadge>
            );
          })}
          <IeltsHubBadge
            active={viewMode === "full"}
            onClick={() => onViewModeChange("full")}
          >
            {t("ieltsHubFullTest")}
            <span className="opacity-60">({fullCount})</span>
          </IeltsHubBadge>
          <IeltsHubBadge
            active={viewMode === "type"}
            onClick={() => onViewModeChange("type")}
          >
            {t("ieltsHubByQuestionType")}
            <span className="opacity-60">({typeSectionCount})</span>
          </IeltsHubBadge>
        </div>

        {showTypeGroups ? (
          <IeltsHubFilterGroup
            label={
              <IeltsHubFilterLabel skill="reading">
                {t("readingHubQuestionGroups")}
              </IeltsHubFilterLabel>
            }
          >
            <div className="flex flex-wrap gap-1.5">
              {groupOptions.map((group) => {
                const allOn = groupAllSubtypesSelected(
                  group,
                  selectedQuestionTypes,
                );
                const someOn = groupSomeSubtypesSelected(
                  group,
                  selectedQuestionTypes,
                );
                const disabled = group.count === 0;
                return (
                  <IeltsHubBadge
                    key={group.id}
                    active={allOn || someOn}
                    onClick={() => toggleGroup(group)}
                    title={groupLabel(group.id, t)}
                  >
                    {groupLabel(group.id, t)}
                    {!disabled ? (
                      <span className="opacity-60">({group.count})</span>
                    ) : null}
                  </IeltsHubBadge>
                );
              })}
            </div>
          </IeltsHubFilterGroup>
        ) : null}
      </IeltsHubFilterPanel>
    </div>
  );
}
