"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import type { IeltsHubSkill, IeltsHubViewMode } from "@/lib/ielts-hub-types";
import type { IeltsHubLibraryStats } from "@/lib/ielts-hub-stats";
import { ieltsHubTypeShortLabel } from "@/lib/ielts-hub-type-short-label";
import { IeltsHubBadge } from "@/components/ielts/hub/IeltsHubBadge";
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

  const statParts: string[] = [
    t("ieltsHubCambridgeRange"),
    t("ieltsHubStatTests").replace("{n}", String(stats.testCount)),
  ];
  if (stats.sectionCount > 0) {
    statParts.push(
      t("ieltsHubStatSections").replace("{n}", String(stats.sectionCount)),
    );
  }
  const typesWithContent = questionTypeOptions.filter((o) => o.count > 0).length;
  if (typesWithContent > 0) {
    statParts.push(
      t("ieltsHubStatTypes").replace("{n}", String(typesWithContent)),
    );
  }

  return (
    <div className="space-y-3 border-b border-zinc-200 pb-4 dark:border-zinc-700">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50 sm:text-base">
            {t(SKILL_TITLE_KEY[skill])}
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
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              {t("ieltsHubQuestionTypes")}
            </span>
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
              {t("ieltsHubTypeFilterOr")}
            </span>
          </div>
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
        </div>
      ) : null}
    </div>
  );
}

const SKILL_TITLE_KEY: Record<
  IeltsHubSkill,
  "ieltsReading" | "ieltsListening" | "ieltsWriting" | "ieltsSpeaking"
> = {
  reading: "ieltsReading",
  listening: "ieltsListening",
  writing: "ieltsWriting",
  speaking: "ieltsSpeaking",
};
