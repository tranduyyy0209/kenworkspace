"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { IeltsHubData, IeltsHubSkill, IeltsHubViewMode } from "@/lib/ielts-hub-types";
import {
  writingTask1TypeShortLabel,
  type WritingTask1TypeId,
  type WritingTask2TopicId,
} from "@/lib/writing-hub-options";
import type {
  SpeakingPart1TopicId,
  SpeakingPart2TypeId,
  SpeakingPart3TopicId,
} from "@/lib/speaking-hub-options";
import {
  filterIeltsHubCards,
  filterSpeakingHubCards,
  filterWritingHubCards,
  ieltsHubPassageCounts,
  speakingPart1TopicCounts,
  speakingPart2TypeCounts,
  speakingPart3TopicCounts,
  writingTask1TypeCounts,
  writingTask2TopicCounts,
} from "@/lib/ielts-hub-filters";
import {
  groupAllSubtypesSelected,
  groupSomeSubtypesSelected,
  labelsWithContentInGroup,
  readingQuestionGroupCounts,
  type ReadingQuestionGroupId,
} from "@/lib/reading-hub-question-groups";
import { ieltsHubTypeShortLabel } from "@/lib/ielts-hub-type-short-label";
import {
  parseHubReadingListeningState,
  parseHubSpeakingState,
  parseHubWritingState,
  serializeHubReadingListeningState,
  serializeHubSpeakingState,
  serializeHubWritingState,
} from "@/lib/ielts-hub-url-state";
import { SpeakingHubHeroSection } from "@/components/ielts/hub/SpeakingHubHeroSection";
import { IeltsHubCardView } from "@/components/ielts/hub/IeltsHubCard";
import {
  IeltsHubFilterBar,
  type HubChip,
  type HubTab,
} from "@/components/ielts/hub/IeltsHubFilterBar";
import { IeltsHubEmptyState } from "@/components/ielts/hub/IeltsHubEmptyState";
import { useI18n } from "@/components/i18n-provider";
import dynamic from "next/dynamic";

const WritingCustomListSection = dynamic(
  () =>
    import("@/components/ielts-writing/writing-custom-list-section").then(
      (m) => ({ default: m.WritingCustomListSection }),
    ),
  { ssr: false },
);

const READING_GROUP_LABEL = {
  gap_filling: "readingHubGroupGapFilling",
  true_false: "readingHubGroupTrueFalse",
  matching: "readingHubGroupMatching",
  multiple_choice: "readingHubGroupMultipleChoice",
  map_diagram: "readingHubGroupMapDiagram",
  other: "readingHubGroupOther",
} as const satisfies Record<ReadingQuestionGroupId, string>;

function toggled<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((v) => v !== item) : [...list, item];
}

/** Chips for a filter whose options are ids with a label and a count. */
function idChips<T extends string>(
  options: Array<{ id: T; label: string; count: number }>,
  selected: T[],
  onChange: (next: T[]) => void,
  shortLabel?: (id: T) => string,
): HubChip[] {
  return options.map(({ id, label, count }) => ({
    key: id,
    label: shortLabel?.(id) ?? label,
    title: label,
    count,
    active: selected.includes(id),
    onToggle: () => onChange(toggled(selected, id)),
  }));
}

export function IeltsHubContent({
  skill,
  data,
}: {
  skill: IeltsHubSkill;
  data: IeltsHubData;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const passageFullCards = data.cards;
  const sectionCards = data.sectionCards;
  const passageCounts = useMemo(
    () => ieltsHubPassageCounts(passageFullCards, skill),
    [passageFullCards, skill],
  );
  const fullCount = useMemo(
    () => passageFullCards.filter((c) => c.kind === "full").length,
    [passageFullCards],
  );
  const practiceTypeOptions = data.practiceTypeOptions;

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

  const handleSpeakingPartChange = (part: 0 | 1 | 2 | 3) => {
    setSpeakingPartFilter(part);
    setSpeakingPart1Topics([]);
    setSpeakingPart2Types([]);
    setSpeakingPart3Topics([]);
  };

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

  let tabs: HubTab[];
  let chips: HubChip[] = [];

  if (skill === "speaking") {
    tabs = ([0, 1, 2, 3] as const).map((part) => ({
      key: String(part),
      label:
        part === 0
          ? t("ieltsHubFullTest")
          : t("ieltsHubPartLabel").replace("{n}", String(part)),
      count: part === 0 ? fullCount : undefined,
      active: speakingPartFilter === part,
      onSelect: () => handleSpeakingPartChange(part),
    }));
    if (speakingPartFilter === 1) {
      chips = idChips(speakingPart1Options, speakingPart1Topics, setSpeakingPart1Topics);
    } else if (speakingPartFilter === 2) {
      chips = idChips(speakingPart2Options, speakingPart2Types, setSpeakingPart2Types);
    } else if (speakingPartFilter === 3) {
      chips = idChips(speakingPart3Options, speakingPart3Topics, setSpeakingPart3Topics);
    }
  } else if (skill === "writing") {
    tabs = ([0, 1, 2] as const).map((task) => ({
      key: String(task),
      label: t(
        task === 0 ? "ieltsHubFullTest" : task === 1 ? "writingTask1" : "writingTask2",
      ),
      count: task === 0 ? fullCount : undefined,
      active: writingTaskFilter === task,
      onSelect: () => handleWritingTaskChange(task),
    }));
    if (writingTaskFilter === 1) {
      chips = idChips(
        writingTask1Options,
        writingTask1Types,
        setWritingTask1Types,
        writingTask1TypeShortLabel,
      );
    } else if (writingTaskFilter === 2) {
      chips = idChips(writingTask2Options, writingTask2Topics, setWritingTask2Topics);
    }
  } else {
    const partLabel =
      skill === "listening" ? t("ieltsHubPartLabel") : t("ieltsHubPassageLabel");
    const parts = (skill === "listening" ? [1, 2, 3, 4] : [1, 2, 3]).filter(
      (part) => (passageCounts[part] ?? 0) > 0,
    );
    tabs = [
      {
        key: "full",
        label: t("ieltsHubFullTest"),
        count: fullCount,
        active: viewMode === "full",
        onSelect: () => handleViewModeChange("full"),
      },
      ...parts.map((part) => ({
        key: String(part),
        label: partLabel.replace("{n}", String(part)),
        active: viewMode === "passage" && partFilter === part,
        onSelect: () => {
          handleViewModeChange("passage");
          setPartFilter(part);
        },
      })),
      {
        key: "type",
        label: t("ieltsHubByQuestionType"),
        active: viewMode === "type",
        onSelect: () => handleViewModeChange("type"),
      },
    ];
    if (viewMode === "type" && skill === "reading") {
      chips = readingGroupOptions.map((group) => {
        const labels = labelsWithContentInGroup(group);
        const allOn = groupAllSubtypesSelected(group, selectedQuestionTypes);
        return {
          key: group.id,
          label: t(READING_GROUP_LABEL[group.id]),
          title: group.count === 0 ? t("readingHubGroupEmpty") : undefined,
          count: group.count,
          disabled: group.count === 0,
          active: allOn || groupSomeSubtypesSelected(group, selectedQuestionTypes),
          onToggle: () =>
            handleQuestionTypesChange(
              allOn
                ? selectedQuestionTypes.filter((label) => !labels.includes(label))
                : [...new Set([...selectedQuestionTypes, ...labels])],
            ),
        };
      });
    } else if (viewMode === "type") {
      chips = practiceTypeOptions.map(({ label, count }) => ({
        key: label,
        label: ieltsHubTypeShortLabel(label),
        title: label,
        count,
        active: selectedQuestionTypes.includes(label),
        onToggle: () =>
          handleQuestionTypesChange(toggled(selectedQuestionTypes, label)),
      }));
    }
  }

  return (
    <div className="min-w-0 space-y-4">
      {skill === "speaking" ? <SpeakingHubHeroSection /> : null}
      {skill === "writing" ? <WritingCustomListSection /> : null}

      <IeltsHubFilterBar
        key={`${skill}-${tabs.find((tab) => tab.active)?.key}`}
        skill={skill}
        tabs={tabs}
        chips={chips}
        query={query}
        onQueryChange={setQuery}
      />

      {filtered.length === 0 ? (
        <IeltsHubEmptyState message={t("ieltsHubEmpty")} />
      ) : (
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((card) => (
            <li key={card.id} className="min-w-0">
              <IeltsHubCardView card={card} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
