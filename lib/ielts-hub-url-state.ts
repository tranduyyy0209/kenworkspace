import type { IeltsHubSkill, IeltsHubViewMode } from "@/lib/ielts-hub-types";
import type { WritingTask1TypeId, WritingTask2TopicId } from "@/lib/writing-hub-metadata";
import { WRITING_TASK1_TYPES, WRITING_TASK2_TOPICS } from "@/lib/writing-hub-metadata";
import type {
  SpeakingPart1TopicId,
  SpeakingPart2TypeId,
  SpeakingPart3TopicId,
} from "@/lib/speaking-hub-metadata";
import {
  SPEAKING_PART1_TOPICS,
  SPEAKING_PART2_TYPES,
  SPEAKING_PART3_TOPICS,
} from "@/lib/speaking-hub-metadata";
import { parseReadingQtParam, formatReadingQtParam } from "@/lib/reading-hub-question-groups";

export type HubReadingListeningState = {
  viewMode: IeltsHubViewMode;
  partFilter: number;
  questionTypes: string[];
  query: string;
};

export type HubWritingState = {
  taskFilter: 0 | 1 | 2;
  task1Types: WritingTask1TypeId[];
  task2Topics: WritingTask2TopicId[];
  query: string;
};

export type HubSpeakingState = {
  partFilter: 0 | 1 | 2 | 3;
  part1Topics: SpeakingPart1TopicId[];
  part2Types: SpeakingPart2TypeId[];
  part3Topics: SpeakingPart3TopicId[];
  query: string;
};

const TASK1_IDS = new Set(WRITING_TASK1_TYPES.map((t) => t.id));

/** Old hub URLs used line/bar/pie/table/map/mixed — map to the 4 hub categories. */
const LEGACY_TASK1_TYPE_MAP: Record<string, WritingTask1TypeId> = {
  line: "dynamic",
  bar: "comparison",
  pie: "comparison",
  table: "comparison",
  map: "maps",
  mixed: "comparison",
};

function normalizeTask1TypeId(raw: string): WritingTask1TypeId | null {
  const id = LEGACY_TASK1_TYPE_MAP[raw] ?? raw;
  return TASK1_IDS.has(id as WritingTask1TypeId)
    ? (id as WritingTask1TypeId)
    : null;
}
const TASK2_IDS = new Set(WRITING_TASK2_TOPICS.map((t) => t.id));
const SP1_IDS = new Set(SPEAKING_PART1_TOPICS.map((t) => t.id));
const SP2_IDS = new Set(SPEAKING_PART2_TYPES.map((t) => t.id));
const SP3_IDS = new Set(SPEAKING_PART3_TOPICS.map((t) => t.id));

function parsePartFilter(
  skill: "reading" | "listening",
  raw: string | null,
): number {
  const p = Number(raw);
  const max = skill === "listening" ? 4 : 3;
  return p >= 1 && p <= max ? p : 0;
}

function parseQtList(skill: IeltsHubSkill, raw: string | null): string[] {
  if (!raw?.trim()) return [];
  if (skill === "reading") return parseReadingQtParam(raw);
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

export function parseHubReadingListeningState(
  skill: "reading" | "listening",
  params: URLSearchParams,
): HubReadingListeningState {
  const qt = parseQtList(skill, params.get("qt"));
  const viewParam = params.get("view");
  let viewMode: IeltsHubViewMode =
    viewParam === "type"
      ? "type"
      : viewParam === "passage"
        ? "passage"
        : "full";
  if (qt.length > 0) viewMode = "type";

  const partFilter =
    viewMode === "passage" ? parsePartFilter(skill, params.get("passage")) : 0;

  return {
    viewMode,
    partFilter,
    questionTypes: qt,
    query: params.get("q") ?? "",
  };
}

export function serializeHubReadingListeningState(
  skill: "reading" | "listening",
  state: HubReadingListeningState,
): string {
  const params = new URLSearchParams();
  if (state.viewMode === "type") {
    params.set("view", "type");
  } else if (state.viewMode === "passage") {
    params.set("view", "passage");
  }
  if (state.viewMode === "passage" && state.partFilter > 0) {
    params.set("passage", String(state.partFilter));
  }
  if (state.viewMode === "type" && state.questionTypes.length > 0) {
    const qt =
      skill === "reading"
        ? formatReadingQtParam(state.questionTypes)
        : state.questionTypes.join(",");
    if (qt) params.set("qt", qt);
  }
  const q = state.query.trim();
  if (q) params.set("q", q);
  return params.toString();
}

export function parseHubWritingState(params: URLSearchParams): HubWritingState {
  const taskRaw = Number(params.get("task"));
  const taskFilter: 0 | 1 | 2 =
    taskRaw === 1 || taskRaw === 2 ? taskRaw : 0;

  const task1Types = [
    ...new Set(
      (params.get("t1") ?? "")
        .split(",")
        .map((s) => s.trim())
        .map((id) => normalizeTask1TypeId(id))
        .filter((id): id is WritingTask1TypeId => id !== null),
    ),
  ];

  const task2Topics = (params.get("t2") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((id): id is WritingTask2TopicId =>
      TASK2_IDS.has(id as WritingTask2TopicId),
    );

  return {
    taskFilter,
    task1Types,
    task2Topics,
    query: params.get("q") ?? "",
  };
}

export function serializeHubWritingState(state: HubWritingState): string {
  const params = new URLSearchParams();
  if (state.taskFilter > 0) params.set("task", String(state.taskFilter));
  if (state.task1Types.length > 0) params.set("t1", state.task1Types.join(","));
  if (state.task2Topics.length > 0) params.set("t2", state.task2Topics.join(","));
  const q = state.query.trim();
  if (q) params.set("q", q);
  return params.toString();
}

export function parseHubSpeakingState(params: URLSearchParams): HubSpeakingState {
  const partRaw = Number(params.get("part"));
  const partFilter: 0 | 1 | 2 | 3 =
    partRaw === 1 || partRaw === 2 || partRaw === 3 ? partRaw : 0;

  const part1Topics = (params.get("p1") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((id): id is SpeakingPart1TopicId =>
      SP1_IDS.has(id as SpeakingPart1TopicId),
    );

  const part2Types = (params.get("p2") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((id): id is SpeakingPart2TypeId =>
      SP2_IDS.has(id as SpeakingPart2TypeId),
    );

  const part3Topics = (params.get("p3") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((id): id is SpeakingPart3TopicId =>
      SP3_IDS.has(id as SpeakingPart3TopicId),
    );

  return {
    partFilter,
    part1Topics,
    part2Types,
    part3Topics,
    query: params.get("q") ?? "",
  };
}

export function serializeHubSpeakingState(state: HubSpeakingState): string {
  const params = new URLSearchParams();
  if (state.partFilter > 0) params.set("part", String(state.partFilter));
  if (state.part1Topics.length > 0) params.set("p1", state.part1Topics.join(","));
  if (state.part2Types.length > 0) params.set("p2", state.part2Types.join(","));
  if (state.part3Topics.length > 0) params.set("p3", state.part3Topics.join(","));
  const q = state.query.trim();
  if (q) params.set("q", q);
  return params.toString();
}
