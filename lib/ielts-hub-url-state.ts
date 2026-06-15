import type { IeltsHubSkill, IeltsHubViewMode } from "@/lib/ielts-hub-types";
import type { WritingTask1TypeId, WritingTask2TopicId } from "@/lib/writing-hub-metadata";
import { WRITING_TASK1_TYPES, WRITING_TASK2_TOPICS } from "@/lib/writing-hub-metadata";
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

const TASK1_IDS = new Set(WRITING_TASK1_TYPES.map((t) => t.id));
const TASK2_IDS = new Set(WRITING_TASK2_TOPICS.map((t) => t.id));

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
    viewParam === "type" || viewParam === "full"
      ? viewParam
      : "passage";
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
  if (state.viewMode !== "passage") {
    params.set("view", state.viewMode);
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

  const task1Types = (params.get("t1") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((id): id is WritingTask1TypeId =>
      TASK1_IDS.has(id as WritingTask1TypeId),
    );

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
