"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { IeltsHubSkill, IeltsHubViewMode } from "@/lib/ielts-hub-types";
import type { WritingTask1TypeId, WritingTask2TopicId } from "@/lib/writing-hub-metadata";
import {
  filterIeltsHubCards,
  filterWritingHubCards,
  getIeltsHubCards,
  getIeltsHubPracticeSectionCards,
  ieltsHubPassageCounts,
  ieltsHubPracticeTypeOptions,
  writingTask1TypeCounts,
  writingTask2TopicCounts,
} from "@/lib/ielts-hub-catalog";
import { ieltsHubLibraryStats } from "@/lib/ielts-hub-stats";
import { readingQuestionGroupCounts } from "@/lib/reading-hub-question-groups";
import {
  parseHubReadingListeningState,
  parseHubWritingState,
  serializeHubReadingListeningState,
  serializeHubWritingState,
} from "@/lib/ielts-hub-url-state";
import { IeltsHubToolbar } from "@/components/ielts/hub/IeltsHubToolbar";
import { IeltsReadingHubToolbar } from "@/components/ielts/hub/IeltsReadingHubToolbar";
import { IeltsWritingHubToolbar } from "@/components/ielts/hub/IeltsWritingHubToolbar";
import { IeltsHubCardView } from "@/components/ielts/hub/IeltsHubCard";
import { useIeltsHubProgress } from "@/hooks/use-ielts-hub-progress";
import { useI18n } from "@/components/i18n-provider";
import dynamic from "next/dynamic";

const WritingCustomListSection = dynamic(
  () =>
    import("@/components/ielts-writing/writing-custom-list-section").then(
      (m) => ({ default: m.WritingCustomListSection }),
    ),
  { ssr: false },
);

export function IeltsHubContent({ skill }: { skill: IeltsHubSkill }) {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { getProgress, getWritingProgress } = useIeltsHubProgress(skill);

  const passageFullCards = useMemo(() => getIeltsHubCards(skill), [skill]);
  const sectionCards = useMemo(
    () => getIeltsHubPracticeSectionCards(skill),
    [skill],
  );
  const passageCounts = useMemo(
    () => ieltsHubPassageCounts(passageFullCards, skill),
    [passageFullCards, skill],
  );
  const fullCount = useMemo(
    () => passageFullCards.filter((c) => c.kind === "full").length,
    [passageFullCards],
  );
  const practiceTypeOptions = useMemo(
    () => ieltsHubPracticeTypeOptions(skill),
    [skill],
  );
  const libraryStats = useMemo(() => ieltsHubLibraryStats(skill), [skill]);

  const initialRl =
    skill === "reading" || skill === "listening"
      ? parseHubReadingListeningState(skill, searchParams)
      : null;
  const initialWriting =
    skill === "writing" ? parseHubWritingState(searchParams) : null;

  const [viewMode, setViewMode] = useState<IeltsHubViewMode>(
    () => initialRl?.viewMode ?? "passage",
  );
  const [query, setQuery] = useState(() =>
    skill === "writing"
      ? (initialWriting?.query ?? "")
      : (initialRl?.query ?? ""),
  );
  const [partFilter, setPartFilter] = useState(
    () => initialRl?.partFilter ?? 0,
  );
  const [selectedQuestionTypes, setSelectedQuestionTypes] = useState<string[]>(
    () => initialRl?.questionTypes ?? [],
  );
  const [writingTaskFilter, setWritingTaskFilter] = useState<0 | 1 | 2>(
    () => initialWriting?.taskFilter ?? 0,
  );
  const [writingTask1Types, setWritingTask1Types] = useState<
    WritingTask1TypeId[]
  >(() => initialWriting?.task1Types ?? []);
  const [writingTask2Topics, setWritingTask2Topics] = useState<
    WritingTask2TopicId[]
  >(() => initialWriting?.task2Topics ?? []);

  const lastWrittenQsRef = useRef<string | null>(null);
  const applyingFromUrlRef = useRef(false);

  useEffect(() => {
    applyingFromUrlRef.current = true;
    if (skill === "reading" || skill === "listening") {
      const parsed = parseHubReadingListeningState(skill, searchParams);
      setViewMode(parsed.viewMode);
      setPartFilter(parsed.partFilter);
      setSelectedQuestionTypes(parsed.questionTypes);
      setQuery(parsed.query);
      lastWrittenQsRef.current = serializeHubReadingListeningState(
        skill,
        parsed,
      );
    } else if (skill === "writing") {
      const parsed = parseHubWritingState(searchParams);
      setWritingTaskFilter(parsed.taskFilter);
      setWritingTask1Types(parsed.task1Types);
      setWritingTask2Topics(parsed.task2Topics);
      setQuery(parsed.query);
      lastWrittenQsRef.current = serializeHubWritingState(parsed);
    }
    applyingFromUrlRef.current = false;
  }, [skill, searchParams]);

  useEffect(() => {
    if (applyingFromUrlRef.current) return;
    let qs = "";
    if (skill === "reading" || skill === "listening") {
      qs = serializeHubReadingListeningState(skill, {
        viewMode,
        partFilter,
        questionTypes: selectedQuestionTypes,
        query,
      });
    } else if (skill === "writing") {
      qs = serializeHubWritingState({
        taskFilter: writingTaskFilter,
        task1Types: writingTask1Types,
        task2Topics: writingTask2Topics,
        query,
      });
    } else {
      return;
    }
    if (qs === lastWrittenQsRef.current) return;
    lastWrittenQsRef.current = qs;
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [
    skill,
    viewMode,
    partFilter,
    selectedQuestionTypes,
    query,
    writingTaskFilter,
    writingTask1Types,
    writingTask2Topics,
    pathname,
    router,
  ]);

  const handleWritingTaskChange = (task: 0 | 1 | 2) => {
    setWritingTaskFilter(task);
    setWritingTask1Types([]);
    setWritingTask2Topics([]);
  };

  const handleViewModeChange = (mode: IeltsHubViewMode) => {
    setViewMode(mode);
    if (mode !== "passage") setPartFilter(0);
    if (mode !== "type") setSelectedQuestionTypes([]);
  };

  const handleQuestionTypesChange = (types: string[]) => {
    setSelectedQuestionTypes(types);
    if (types.length > 0) {
      setViewMode("type");
      setPartFilter(0);
    }
  };

  const writingUsesSections =
    skill === "writing" &&
    (writingTaskFilter > 0 ||
      writingTask1Types.length > 0 ||
      writingTask2Topics.length > 0);

  const usesTypeCards =
    skill === "writing"
      ? writingUsesSections
      : viewMode === "type" ||
        (selectedQuestionTypes.length > 0 && sectionCards.length > 0);

  const effectiveViewMode: IeltsHubViewMode = usesTypeCards ? "type" : viewMode;

  const activeCards =
    skill === "writing"
      ? writingUsesSections
        ? sectionCards
        : passageFullCards
      : usesTypeCards
        ? sectionCards
        : passageFullCards;

  const filtered = useMemo(() => {
    if (skill === "writing") {
      return filterWritingHubCards(activeCards, {
        query,
        taskFilter: writingTaskFilter,
        task1Types: writingTask1Types,
        task2Topics: writingTask2Topics,
        useSections: writingUsesSections,
      });
    }
    return filterIeltsHubCards(activeCards, {
      viewMode: effectiveViewMode,
      partFilter: effectiveViewMode === "passage" ? partFilter : 0,
      query,
      questionTypes: selectedQuestionTypes,
    });
  }, [
    skill,
    activeCards,
    effectiveViewMode,
    partFilter,
    query,
    selectedQuestionTypes,
    writingTaskFilter,
    writingTask1Types,
    writingTask2Topics,
    writingUsesSections,
  ]);

  const writingTask1Options = useMemo(
    () => writingTask1TypeCounts(sectionCards),
    [sectionCards],
  );
  const writingTask2Options = useMemo(
    () => writingTask2TopicCounts(sectionCards),
    [sectionCards],
  );
  const readingGroupOptions = useMemo(
    () => readingQuestionGroupCounts(sectionCards),
    [sectionCards],
  );

  const gridIsSection =
    skill === "writing" ? writingUsesSections : effectiveViewMode === "type";

  const toolbarViewMode =
    skill === "reading" || skill === "listening"
      ? effectiveViewMode
      : viewMode;

  if (skill === "writing") {
    return (
      <div className="min-w-0 space-y-4">
        <IeltsWritingHubToolbar
          stats={libraryStats}
          taskFilter={writingTaskFilter}
          task1TypeOptions={writingTask1Options}
          task2TopicOptions={writingTask2Options}
          selectedTask1Types={writingTask1Types}
          selectedTask2Topics={writingTask2Topics}
          query={query}
          filteredCount={filtered.length}
          fullCount={fullCount}
          onTaskFilterChange={handleWritingTaskChange}
          onTask1TypesChange={setWritingTask1Types}
          onTask2TopicsChange={setWritingTask2Topics}
          onQueryChange={setQuery}
        />

        {filtered.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50 px-4 py-12 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/30 dark:text-zinc-400">
            {t("ieltsHubEmpty")}
          </p>
        ) : (
          <ul
            className={
              gridIsSection
                ? "grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3"
                : "grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            }
          >
            {filtered.map((card) => (
              <li key={card.id} className="min-w-0">
                <IeltsHubCardView
                  card={card}
                  writingProgress={getWritingProgress(card)}
                />
              </li>
            ))}
          </ul>
        )}

        <div className="border-t border-zinc-200 pt-4 dark:border-zinc-700">
          <WritingCustomListSection />
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-4">
      {skill === "reading" ? (
        <IeltsReadingHubToolbar
          stats={libraryStats}
          viewMode={toolbarViewMode}
          partFilter={partFilter}
          passageCounts={passageCounts}
          fullCount={fullCount}
          typeSectionCount={sectionCards.length}
          groupOptions={readingGroupOptions}
          selectedQuestionTypes={selectedQuestionTypes}
          query={query}
          filteredCount={filtered.length}
          onViewModeChange={handleViewModeChange}
          onPartFilterChange={setPartFilter}
          onQuestionTypesChange={handleQuestionTypesChange}
          onQueryChange={setQuery}
        />
      ) : (
        <IeltsHubToolbar
          skill={skill}
          stats={libraryStats}
          viewMode={toolbarViewMode}
          partFilter={partFilter}
          passageCounts={passageCounts}
          fullCount={fullCount}
          typeSectionCount={sectionCards.length}
          questionTypeOptions={practiceTypeOptions}
          selectedQuestionTypes={selectedQuestionTypes}
          query={query}
          filteredCount={filtered.length}
          onViewModeChange={handleViewModeChange}
          onPartFilterChange={setPartFilter}
          onQuestionTypesChange={handleQuestionTypesChange}
          onQueryChange={setQuery}
        />
      )}

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50 px-4 py-12 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/30 dark:text-zinc-400">
          {t("ieltsHubEmpty")}
        </p>
      ) : (
        <ul
          className={
            gridIsSection
              ? "grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3"
              : "grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          }
        >
          {filtered.map((card) => (
            <li key={card.id} className="min-w-0">
              <IeltsHubCardView card={card} progress={getProgress(card)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
