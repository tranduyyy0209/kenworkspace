"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { IeltsHubSkill, IeltsHubViewMode } from "@/lib/ielts-hub-types";
import type { WritingTask1TypeId, WritingTask2TopicId } from "@/lib/writing-hub-metadata";
import type {
  SpeakingPart1TopicId,
  SpeakingPart2TypeId,
  SpeakingPart3TopicId,
} from "@/lib/speaking-hub-metadata";
import {
  filterIeltsHubCards,
  filterSpeakingHubCards,
  filterWritingHubCards,
  getIeltsHubCards,
  getIeltsHubPracticeSectionCards,
  ieltsHubPassageCounts,
  ieltsHubPracticeTypeOptions,
  speakingPart1TopicCounts,
  speakingPart2TypeCounts,
  speakingPart3TopicCounts,
  writingTask1TypeCounts,
  writingTask2TopicCounts,
} from "@/lib/ielts-hub-catalog";
import { ieltsHubLibraryStats } from "@/lib/ielts-hub-stats";
import { readingQuestionGroupCounts } from "@/lib/reading-hub-question-groups";
import {
  parseHubReadingListeningState,
  parseHubSpeakingState,
  parseHubWritingState,
  serializeHubReadingListeningState,
  serializeHubSpeakingState,
  serializeHubWritingState,
} from "@/lib/ielts-hub-url-state";
import { IeltsHubToolbar } from "@/components/ielts/hub/IeltsHubToolbar";
import { IeltsReadingHubToolbar } from "@/components/ielts/hub/IeltsReadingHubToolbar";
import { IeltsWritingHubToolbar } from "@/components/ielts/hub/IeltsWritingHubToolbar";
import { IeltsSpeakingHubToolbar } from "@/components/ielts/hub/IeltsSpeakingHubToolbar";
import { SpeakingHubHeroSection } from "@/components/ielts/hub/SpeakingHubHeroSection";
import { IeltsHubCardView } from "@/components/ielts/hub/IeltsHubCard";
import { IeltsHubSkillIntro } from "@/components/ielts/hub/IeltsHubSkillIntro";
import { IeltsHubEmptyState } from "@/components/ielts/hub/IeltsHubEmptyState";
import { IeltsCardHistoryPopup } from "@/components/ielts/hub/IeltsCardHistoryPopup";
import type { IeltsHubCard } from "@/lib/ielts-hub-types";
import { useIeltsHubProgress } from "@/hooks/use-ielts-hub-progress";
import { useSpeakingHubProgress } from "@/hooks/use-speaking-hub-progress";
import { useI18n } from "@/components/i18n-provider";
import dynamic from "next/dynamic";

const WritingCustomListSection = dynamic(
  () =>
    import("@/components/ielts-writing/writing-custom-list-section").then(
      (m) => ({ default: m.WritingCustomListSection }),
    ),
  { ssr: false },
);

type ProgressFilter = "all" | "todo" | "done";

export function IeltsHubContent({ skill }: { skill: IeltsHubSkill }) {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { getProgress, getWritingProgress } = useIeltsHubProgress(skill);
  const { getProgress: getSpeakingProgress } = useSpeakingHubProgress();
  const showDoneTracking = skill === "writing" || skill === "speaking";
  const [progressFilter, setProgressFilter] = useState<ProgressFilter>("todo");
  const [, startTransition] = useTransition();
  const [historyCard, setHistoryCard] = useState<IeltsHubCard | null>(null);
  const handleSelectCard = useCallback((card: IeltsHubCard) => setHistoryCard(card), []);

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
  const initialSpeaking =
    skill === "speaking" ? parseHubSpeakingState(searchParams) : null;

  const [viewMode, setViewMode] = useState<IeltsHubViewMode>(
    () => initialRl?.viewMode ?? "full",
  );
  const [query, setQuery] = useState(() => {
    if (skill === "writing") return initialWriting?.query ?? "";
    if (skill === "speaking") return initialSpeaking?.query ?? "";
    return initialRl?.query ?? "";
  });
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
  const [speakingPartFilter, setSpeakingPartFilter] = useState<0 | 1 | 2 | 3>(
    () => initialSpeaking?.partFilter ?? 0,
  );
  const [speakingPart1Topics, setSpeakingPart1Topics] = useState<
    SpeakingPart1TopicId[]
  >(() => initialSpeaking?.part1Topics ?? []);
  const [speakingPart2Types, setSpeakingPart2Types] = useState<
    SpeakingPart2TypeId[]
  >(() => initialSpeaking?.part2Types ?? []);
  const [speakingPart3Topics, setSpeakingPart3Topics] = useState<
    SpeakingPart3TopicId[]
  >(() => initialSpeaking?.part3Topics ?? []);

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
    } else if (skill === "speaking") {
      const parsed = parseHubSpeakingState(searchParams);
      setSpeakingPartFilter(parsed.partFilter);
      setSpeakingPart1Topics(parsed.part1Topics);
      setSpeakingPart2Types(parsed.part2Types);
      setSpeakingPart3Topics(parsed.part3Topics);
      setQuery(parsed.query);
      lastWrittenQsRef.current = serializeHubSpeakingState(parsed);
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
    } else if (skill === "speaking") {
      qs = serializeHubSpeakingState({
        partFilter: speakingPartFilter,
        part1Topics: speakingPart1Topics,
        part2Types: speakingPart2Types,
        part3Topics: speakingPart3Topics,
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
    speakingPartFilter,
    speakingPart1Topics,
    speakingPart2Types,
    speakingPart3Topics,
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

  const speakingUsesSections =
    skill === "speaking" &&
    (speakingPartFilter > 0 ||
      speakingPart1Topics.length > 0 ||
      speakingPart2Types.length > 0 ||
      speakingPart3Topics.length > 0);

  const readingPracticeByType = skill === "reading" && viewMode === "type";

  const usesTypeCards =
    skill === "writing"
      ? writingUsesSections
      : skill === "speaking"
        ? speakingUsesSections
        : readingPracticeByType
          ? false
          : viewMode === "type";

  const effectiveViewMode: IeltsHubViewMode = usesTypeCards ? "type" : viewMode;

  const activeCards =
    skill === "writing"
      ? writingUsesSections
        ? sectionCards
        : passageFullCards
      : skill === "speaking"
        ? speakingUsesSections
          ? sectionCards
          : passageFullCards
        : readingPracticeByType
          ? passageFullCards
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
    if (skill === "speaking") {
      return filterSpeakingHubCards(activeCards, {
        query,
        partFilter: speakingPartFilter,
        part1Topics: speakingPart1Topics,
        part2Types: speakingPart2Types,
        part3Topics: speakingPart3Topics,
        useSections: speakingUsesSections,
      });
    }
    const filterViewMode = readingPracticeByType ? "passage" : effectiveViewMode;
    return filterIeltsHubCards(activeCards, {
      viewMode: filterViewMode,
      partFilter: filterViewMode === "passage" ? partFilter : 0,
      query,
      questionTypes: selectedQuestionTypes,
    });
  }, [
    skill,
    activeCards,
    effectiveViewMode,
    readingPracticeByType,
    partFilter,
    query,
    selectedQuestionTypes,
    writingTaskFilter,
    writingTask1Types,
    writingTask2Topics,
    writingUsesSections,
    speakingPartFilter,
    speakingPart1Topics,
    speakingPart2Types,
    speakingPart3Topics,
    speakingUsesSections,
  ]);

  const writingTask1Options = useMemo(
    () => writingTask1TypeCounts(sectionCards),
    [sectionCards],
  );
  const writingTask2Options = useMemo(
    () => writingTask2TopicCounts(sectionCards),
    [sectionCards],
  );
  const speakingPart1Options = useMemo(
    () => speakingPart1TopicCounts(sectionCards),
    [sectionCards],
  );
  const speakingPart2Options = useMemo(
    () => speakingPart2TypeCounts(sectionCards),
    [sectionCards],
  );
  const speakingPart3Options = useMemo(
    () => speakingPart3TopicCounts(sectionCards),
    [sectionCards],
  );
  const readingPassageCards = useMemo(
    () => passageFullCards.filter((c) => c.kind === "passage"),
    [passageFullCards],
  );
  const readingGroupOptions = useMemo(
    () => readingQuestionGroupCounts(readingPassageCards),
    [readingPassageCards],
  );

  const gridIsSection =
    skill === "writing"
      ? writingUsesSections
      : skill === "speaking"
        ? speakingUsesSections
        : readingPracticeByType
          ? false
          : effectiveViewMode === "type";

  const toolbarViewMode =
    skill === "reading"
      ? viewMode
      : skill === "listening"
        ? effectiveViewMode
        : viewMode;

  const gridClassName = gridIsSection
    ? "grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3"
    : "grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

  // Progress is computed once per filtered/maps change — NOT per render.
  // This keeps the prop references stable so React.memo on IeltsHubCardView fires correctly.
  const cardsWithProgress = useMemo(() => {
    return filtered.map((card) => ({
      card,
      progress:
        skill === "speaking"
          ? getSpeakingProgress(card)
          : skill === "reading" || skill === "listening"
            ? undefined
            : getProgress(card),
      writingProgress: skill === "writing" ? getWritingProgress(card) : undefined,
    }));
  }, [filtered, skill, getProgress, getSpeakingProgress, getWritingProgress]);

  const todoCards = useMemo(
    () => cardsWithProgress.filter((p) => {
      const s = p.progress?.status ?? p.writingProgress?.status;
      return s !== "done_strong" && s !== "done_mid" && s !== "done_weak";
    }),
    [cardsWithProgress],
  );
  const doneCards = useMemo(
    () => cardsWithProgress.filter((p) => {
      const s = p.progress?.status ?? p.writingProgress?.status;
      return s === "done_strong" || s === "done_mid" || s === "done_weak";
    }),
    [cardsWithProgress],
  );
  const visibleCards = useMemo(
    () =>
      !showDoneTracking ? cardsWithProgress
      : progressFilter === "todo" ? todoCards
      : progressFilter === "done" ? doneCards
      : cardsWithProgress,
    [showDoneTracking, progressFilter, todoCards, doneCards, cardsWithProgress],
  );

  const filterToggle = showDoneTracking ? (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex shrink-0 items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-700 dark:bg-zinc-800/80">
        {(["todo", "done"] as const).map((pf) => (
          <button
            key={pf}
            type="button"
            onClick={() => startTransition(() => setProgressFilter(pf))}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              progressFilter === pf
                ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100"
                : "text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            {pf === "todo"
              ? `Not done${todoCards.length ? ` (${todoCards.length})` : ""}`
              : `Done${doneCards.length ? ` (${doneCards.length})` : ""}`}
          </button>
        ))}
      </div>
    </div>
  ) : null;

  function renderCardGrid() {
    return (
      <div className="space-y-3">
        {filterToggle}
        {visibleCards.length === 0 ? (
          <IeltsHubEmptyState message={t("ieltsHubEmpty")} />
        ) : (
          <ul className={gridClassName}>
            {visibleCards.map(({ card, progress, writingProgress }) => {
              const s = progress?.status ?? writingProgress?.status;
              const done =
                showDoneTracking &&
                (s === "done_strong" || s === "done_mid" || s === "done_weak");
              return (
                <li key={card.id} className="min-w-0">
                  <IeltsHubCardView
                    card={card}
                    progress={progress}
                    writingProgress={writingProgress}
                    onSelect={done ? handleSelectCard : undefined}
                  />
                </li>
              );
            })}
          </ul>
        )}
        {showDoneTracking && historyCard && (
          <IeltsCardHistoryPopup
            card={historyCard}
            skill={skill}
            onClose={() => setHistoryCard(null)}
          />
        )}
      </div>
    );
  }

  if (skill === "speaking") {
    return (
      <div className="min-w-0 space-y-5">
        <SpeakingHubHeroSection />

        <div className="space-y-4">
          <IeltsSpeakingHubToolbar
            stats={libraryStats}
            partFilter={speakingPartFilter}
            part1Options={speakingPart1Options}
            part2Options={speakingPart2Options}
            part3Options={speakingPart3Options}
            selectedPart1Topics={speakingPart1Topics}
            selectedPart2Types={speakingPart2Types}
            selectedPart3Topics={speakingPart3Topics}
            query={query}
            filteredCount={filtered.length}
            fullCount={fullCount}
            onPartFilterChange={setSpeakingPartFilter}
            onPart1TopicsChange={setSpeakingPart1Topics}
            onPart2TypesChange={setSpeakingPart2Types}
            onPart3TopicsChange={setSpeakingPart3Topics}
            onQueryChange={setQuery}
          />

          {renderCardGrid()}
        </div>
      </div>
    );
  }

  if (skill === "writing") {
    return (
      <div className="min-w-0 space-y-5">
        <IeltsHubSkillIntro
          skill="writing"
          title={t("ieltsWriting")}
          description={t("ieltsWritingIntro")}
        />

        <WritingCustomListSection />

        <div className="space-y-4">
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

          {renderCardGrid()}
        </div>
      </div>
    );
  }

  const introKey =
    skill === "reading"
      ? { title: "ieltsReading" as const, description: "ieltsReadingIntro" as const }
      : {
          title: "ieltsListening" as const,
          description: "ieltsListeningIntro" as const,
        };

  return (
    <div className="min-w-0 space-y-5">
      <IeltsHubSkillIntro
        skill={skill}
        title={t(introKey.title)}
        description={t(introKey.description)}
      />

      <div className="space-y-4">
      {skill === "reading" ? (
        <IeltsReadingHubToolbar
          stats={libraryStats}
          viewMode={toolbarViewMode}
          partFilter={partFilter}
          passageCounts={passageCounts}
          fullCount={fullCount}
          typeSectionCount={readingPassageCards.length}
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

      {renderCardGrid()}
      </div>
    </div>
  );
}
