import { getWritingContent } from "@/lib/writing-content";
import type { Task1RenderableChartType } from "@/lib/writing-task1-chart/types";

export const WRITING_TASK1_TYPES = [
  { id: "dynamic", label: "Dynamic" },
  { id: "comparison", label: "Comparison" },
  { id: "maps", label: "Maps" },
  { id: "process", label: "Process" },
] as const;

export const WRITING_TASK2_TOPICS = [
  { id: "education", label: "Education" },
  { id: "technology", label: "Technology" },
  { id: "environment", label: "Environment" },
  { id: "health", label: "Health" },
  { id: "government", label: "Government" },
  { id: "work", label: "Work" },
  { id: "crime", label: "Crime" },
  { id: "media", label: "Media" },
  { id: "society", label: "Society" },
] as const;

export type WritingTask1TypeId = (typeof WRITING_TASK1_TYPES)[number]["id"];
export type WritingTask2TopicId = (typeof WRITING_TASK2_TOPICS)[number]["id"];

export type WritingHubTestMeta = {
  task1Type: WritingTask1TypeId;
  task2Topic: WritingTask2TopicId;
  task1TypeLabel: string;
  task2TopicLabel: string;
};

const TASK1_LABEL = Object.fromEntries(
  WRITING_TASK1_TYPES.map((t) => [t.id, t.label]),
) as Record<WritingTask1TypeId, string>;

const TASK2_LABEL = Object.fromEntries(
  WRITING_TASK2_TOPICS.map((t) => [t.id, t.label]),
) as Record<WritingTask2TopicId, string>;

const TASK2_RULES: Array<{ id: WritingTask2TopicId; pattern: RegExp }> = [
  {
    id: "crime",
    pattern:
      /\bcrime\b|\bcriminal\b|\bprison\b|\bpunish|\bpolice\b|\blegal\b/,
  },
  {
    id: "education",
    pattern:
      /\buniversit|\bschool|\beducation|\bstudent|\bchild|\blearn|\bteacher|\bacademic|\bstud(y|ies)\b/,
  },
  {
    id: "technology",
    pattern:
      /\btechnology|\binternet|\bcomputer|\bphone|\bartificial intelligence\b|\bdigital\b|\bonline\b/,
  },
  {
    id: "environment",
    pattern:
      /\benvironment|\bclimate|\bpollution|\banimal|\bwildlife|\benergy\b|\bnature|\bforest|\bcarbon/,
  },
  {
    id: "health",
    pattern:
      /\bhealth|\bmedical|\bhospital|\bdisease|\bdiet|\bexercise|\bsmoking|\bobesity/,
  },
  {
    id: "government",
    pattern:
      /\bgovernment|\btax|\bpolicy|\bpublic service|\bauthority|\bregulation|\bfunding\b/,
  },
  {
    id: "work",
    pattern:
      /\bwork\b|\bjob|\bemploy|\bsalary|\bcareer|\bworkplace|\bworker/,
  },
  {
    id: "media",
    pattern:
      /\bmedia|\badvertis|\btelevision|\btv |\bfilm|\bsocial media|\bnews\b/,
  },
];

function isProcessTask(p: string): boolean {
  if (
    /diagram shows (?:the )?process|life cycle|flow chart|flowchart|stages of|cycle of/.test(
      p,
    )
  ) {
    return true;
  }
  if (/\bprocess\b/.test(p) && /\b(?:diagram|shows|illustrat|summaris)/.test(p)) {
    return true;
  }
  if (
    /\bdiagram\b/.test(p) &&
    /\bhow\b/.test(p) &&
    !/\bfloor plan\b/.test(p) &&
    !/\bplans?\s+(?:below|above|show)\b/.test(p)
  ) {
    return true;
  }
  if (/\bmanufactur/.test(p) && /\bdiagram\b/.test(p)) return true;
  if (/\brecycl/.test(p) && /\b(?:diagram|process)\b/.test(p)) return true;
  return false;
}

/** Map / site-plan tasks (IELTS often says "plans" instead of "maps"). */
function isMapTask(p: string): boolean {
  if (/\bmaps?\b/.test(p)) return true;
  if (/\bplans?\b/.test(p) && /\bshow(s)?\b/.test(p)) return true;
  return false;
}

function hasTimeTrend(p: string): boolean {
  return (
    /line graph|line chart/.test(p) ||
    /\b(from|between)\s+(19|20)\d{2}/.test(p) ||
    /\b(19|20)\d{2}\s+and\s+(?:(?:in\s+)?(19|20)\d{2}|how\b)/.test(p) ||
    /over (?:a |the )?(?:\d+[- ]?year|\d+[- ]?month|period)/.test(p) ||
    /in \d{4} and in \d{4}/.test(p) ||
    /\bin \d{4} and \d{4}\b/.test(p)
  );
}

/** Hub filter: dynamic | comparison | maps | process */
export function classifyWritingTask1Type(prompt: string): WritingTask1TypeId {
  const p = prompt.toLowerCase();

  if (isProcessTask(p)) return "process";
  if (isMapTask(p)) return "maps";
  if (hasTimeTrend(p)) return "dynamic";

  return "comparison";
}

/** Diagram renderer / writing guide: line, bar, pie, table, map, process */
export function classifyTask1RenderableChartType(
  prompt: string,
): Task1RenderableChartType {
  const p = prompt.toLowerCase();

  if (isMapTask(p)) return "map";
  if (isProcessTask(p)) return "process";
  if (/pie chart/.test(p)) return "pie";
  if (/line graph|line chart/.test(p)) return "line";
  if (/bar chart|bar graph/.test(p)) return "bar";
  if (/\btable\b|\btables\b/.test(p)) return "table";
  if (/\bchart\b/.test(p)) return "line";
  if (/\bgraph\b/.test(p)) return "line";
  return "bar";
}

export function classifyWritingTask2Topic(prompt: string): WritingTask2TopicId {
  const p = prompt.toLowerCase();
  for (const rule of TASK2_RULES) {
    if (rule.pattern.test(p)) return rule.id;
  }
  return "society";
}

export function getWritingHubTestMeta(
  setId: string,
  testId: string,
): WritingHubTestMeta | null {
  const content = getWritingContent(setId, testId);
  if (!content) return null;
  const task1Type = classifyWritingTask1Type(content.task1.prompt);
  const task2Topic = classifyWritingTask2Topic(content.task2.prompt);
  return {
    task1Type,
    task2Topic,
    task1TypeLabel: TASK1_LABEL[task1Type],
    task2TopicLabel: TASK2_LABEL[task2Topic],
  };
}

export function writingTask1TypeShortLabel(id: WritingTask1TypeId): string {
  const map: Record<WritingTask1TypeId, string> = {
    dynamic: "Dynamic",
    comparison: "Comparison",
    maps: "Maps",
    process: "Process",
  };
  return map[id];
}
