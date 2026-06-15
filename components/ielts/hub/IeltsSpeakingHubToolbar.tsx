"use client";

import { useState, type ReactNode } from "react";
import { Mic, Search } from "lucide-react";
import type { IeltsHubLibraryStats } from "@/lib/ielts-hub-stats";
import type {
  SpeakingPart1TopicId,
  SpeakingPart2TypeId,
  SpeakingPart3TopicId,
} from "@/lib/speaking-hub-metadata";
import { IeltsHubBadge } from "@/components/ielts/hub/IeltsHubBadge";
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

function PartSegment({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
        active
          ? "bg-white text-sky-800 shadow-sm ring-1 ring-sky-200/80 dark:bg-zinc-800 dark:text-sky-100 dark:ring-sky-500/30"
          : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
      }`}
    >
      {children}
    </button>
  );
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

  const handlePartChange = (part: 0 | 1 | 2 | 3) => {
    onPartFilterChange(part);
    if (part !== 1) onPart1TopicsChange([]);
    if (part !== 2) onPart2TypesChange([]);
    if (part !== 3) onPart3TopicsChange([]);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
              <Mic className="h-4 w-4" aria-hidden />
            </span>
            <div>
              <h1 className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-lg">
                {t("speakingHubCambridgeTests")}
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {statParts.join(" · ")}
              </p>
            </div>
          </div>
          <p className="mt-2 text-xs font-medium text-sky-700/90 dark:text-sky-300/90">
            {t("ieltsHubShowingCount").replace("{n}", String(filteredCount))}
            {filteredCount === 1
              ? t("ieltsHubResultSingular")
              : t("ieltsHubResultPlural")}
          </p>
        </div>

        <div className="relative w-full sm:max-w-xs sm:shrink-0">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={t("ieltsHubSearchPlaceholder")}
            className="w-full rounded-xl border border-zinc-200 bg-white py-2.5 pl-9 pr-3 text-sm text-zinc-900 outline-none transition focus:border-sky-300 focus:ring-2 focus:ring-sky-200/60 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-sky-500/50 dark:focus:ring-sky-500/20"
          />
        </div>
      </div>

      <div className="flex flex-col gap-2.5 rounded-xl border border-zinc-200/80 bg-white/80 p-2.5 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/60">
        <div className="inline-flex w-full flex-wrap gap-1 rounded-xl bg-zinc-100/90 p-1 dark:bg-zinc-800/80 sm:w-auto">
          <PartSegment active={partFilter === 0} onClick={() => handlePartChange(0)}>
            {t("ieltsHubAllTests")}
            <span className="ml-1 opacity-60">({fullCount})</span>
          </PartSegment>
          <PartSegment active={partFilter === 1} onClick={() => handlePartChange(1)}>
            {t("ieltsHubPartLabel").replace("{n}", "1")}
          </PartSegment>
          <PartSegment active={partFilter === 2} onClick={() => handlePartChange(2)}>
            {t("ieltsHubPartLabel").replace("{n}", "2")}
          </PartSegment>
          <PartSegment active={partFilter === 3} onClick={() => handlePartChange(3)}>
            {t("ieltsHubPartLabel").replace("{n}", "3")}
          </PartSegment>
        </div>

        {partFilter === 0 ? (
          <p className="px-1 text-[11px] text-zinc-500 dark:text-zinc-400">
            {t("ieltsHubSpeakingPickPartHint")}
          </p>
        ) : null}

        {partFilter === 1 ? (
          <div className="space-y-1.5 px-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-sky-600/90 dark:text-sky-400">
              Part 1 topics
            </span>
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
          </div>
        ) : null}

        {partFilter === 2 ? (
          <div className="space-y-1.5 px-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-sky-600/90 dark:text-sky-400">
              Part 2 types
            </span>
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
          </div>
        ) : null}

        {partFilter === 3 ? (
          <div className="space-y-1.5 px-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-sky-600/90 dark:text-sky-400">
              Part 3 topics
            </span>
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
          </div>
        ) : null}
      </div>
    </div>
  );
}
