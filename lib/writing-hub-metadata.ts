import { getWritingContent } from "@/lib/writing-content";

export const WRITING_TASK1_TYPES = [
  { id: "line", label: "Line Chart" },
  { id: "bar", label: "Bar Chart" },
  { id: "pie", label: "Pie Chart" },
  { id: "table", label: "Table" },
  { id: "map", label: "Map" },
  { id: "process", label: "Process" },
  { id: "mixed", label: "Mixed" },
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

export function classifyWritingTask1Type(prompt: string): WritingTask1TypeId {
  const p = prompt.toLowerCase();
  const hits = new Set<WritingTask1TypeId>();

  if (/pie chart/.test(p)) hits.add("pie");
  if (/line graph|line chart/.test(p)) hits.add("line");
  if (/bar chart|bar graph/.test(p)) hits.add("bar");
  if (/\btable\b|\btables\b/.test(p)) hits.add("table");
  if (/\bmap\b|\bmaps\b/.test(p)) hits.add("map");
  if (
    /diagram|process|cycle|stages|flow chart|flowchart|life cycle|how .+ is produced/.test(
      p,
    )
  ) {
    hits.add("process");
  }

  if (hits.size === 0) {
    if (/\bchart\b/.test(p)) hits.add("line");
    else if (/\bgraph\b/.test(p)) hits.add("line");
    else hits.add("mixed");
  }

  if (hits.size > 1) return "mixed";
  if (
    /first chart.*second|two charts|three charts|the charts below show.*and/.test(
      p,
    )
  ) {
    return "mixed";
  }

  return [...hits][0] ?? "mixed";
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
    line: "Line",
    bar: "Bar",
    pie: "Pie",
    table: "Table",
    map: "Map",
    process: "Process",
    mixed: "Mixed",
  };
  return map[id];
}
