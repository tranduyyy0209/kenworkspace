"use client";

import { useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import type { IeltsHubLibraryStats } from "@/lib/ielts-hub-stats";
import type { IeltsHubViewMode } from "@/lib/ielts-hub-types";
import {
  groupAllSubtypesSelected,
  groupSomeSubtypesSelected,
  type ReadingGroupCount,
  type ReadingQuestionGroupId,
} from "@/lib/reading-hub-question-groups";
import { IeltsHubBadge } from "@/components/ielts/hub/IeltsHubBadge";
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

function toggleLabel(current: string[], label: string): string[] {
  return current.includes(label)
    ? current.filter((v) => v !== label)
    : [...current, label];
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
  const [expandedGroupId, setExpandedGroupId] =
    useState<ReadingQuestionGroupId | null>(null);

  const showTypeGroups = viewMode === "type";

  const selectPassageView = (part: number) => {
    onViewModeChange("passage");
    onPartFilterChange(part);
  };

  const toggleGroupExpand = (id: ReadingQuestionGroupId) => {
    setExpandedGroupId((prev) => (prev === id ? null : id));
  };

  const toggleAllInGroup = (group: ReadingGroupCount) => {
    const labels = group.subtypes
      .filter((s) => s.count > 0)
      .map((s) => s.label);
    if (labels.length === 0) return;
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

  const expandedGroup = groupOptions.find((g) => g.id === expandedGroupId);

  const statParts = [
    t("ieltsHubCambridgeRange"),
    t("ieltsHubStatTests").replace("{n}", String(stats.testCount)),
    t("ieltsHubStatSections").replace("{n}", String(stats.sectionCount)),
    t("ieltsHubStatTypes").replace("{n}", String(groupOptions.filter((g) => g.count > 0).length)),
  ];

  return (
    <div className="space-y-3 border-b border-zinc-200 pb-4 dark:border-zinc-700">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50 sm:text-base">
            {t("ieltsReading")}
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
        <div className="relative w-full sm:max-w-sm">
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
              <span className="ml-1 opacity-60">({count})</span>
            </IeltsHubBadge>
          );
        })}
        <IeltsHubBadge
          active={viewMode === "full"}
          onClick={() => onViewModeChange("full")}
        >
          {t("ieltsHubFullTest")}
          <span className="ml-1 opacity-60">({fullCount})</span>
        </IeltsHubBadge>
        <IeltsHubBadge
          active={viewMode === "type"}
          onClick={() => onViewModeChange("type")}
        >
          {t("ieltsHubByQuestionType")}
          <span className="ml-1 opacity-60">({typeSectionCount})</span>
        </IeltsHubBadge>
      </div>

      {showTypeGroups ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              {t("readingHubQuestionGroups")}
            </span>
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
              {t("ieltsHubTypeFilterOr")}
            </span>
          </div>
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
              const expanded = expandedGroupId === group.id;
              return (
                <IeltsHubBadge
                  key={group.id}
                  active={allOn || (someOn && expanded)}
                  onClick={() => toggleGroupExpand(group.id)}
                  title={groupLabel(group.id, t)}
                >
                  {groupLabel(group.id, t)}
                  {group.count > 0 ? (
                    <span className="ml-1 opacity-60">({group.count})</span>
                  ) : null}
                  <ChevronDown
                    className={`ml-0.5 h-3 w-3 opacity-60 transition ${expanded ? "rotate-180" : ""}`}
                    aria-hidden
                  />
                </IeltsHubBadge>
              );
            })}
          </div>

          {expandedGroup ? (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-2.5 dark:border-zinc-700 dark:bg-zinc-800/40">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                  {groupLabel(expandedGroup.id, t)}
                </span>
                {expandedGroup.count > 0 ? (
                  <button
                    type="button"
                    onClick={() => toggleAllInGroup(expandedGroup)}
                    className="rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 shadow-sm ring-1 ring-zinc-200 hover:bg-zinc-50 dark:bg-zinc-900 dark:text-zinc-200 dark:ring-zinc-600 dark:hover:bg-zinc-800"
                  >
                    {groupAllSubtypesSelected(
                      expandedGroup,
                      selectedQuestionTypes,
                    )
                      ? t("readingHubDeselectAllGroup")
                      : t("readingHubSelectAllGroup")}
                  </button>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {expandedGroup.subtypes.map((subtype) => (
                  <IeltsHubBadge
                    key={subtype.slug}
                    active={selectedQuestionTypes.includes(subtype.label)}
                    onClick={() =>
                      onQuestionTypesChange(
                        toggleLabel(selectedQuestionTypes, subtype.label),
                      )
                    }
                    title={subtype.label}
                  >
                    {subtype.label}
                    <span className="ml-1 opacity-60">({subtype.count})</span>
                  </IeltsHubBadge>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
