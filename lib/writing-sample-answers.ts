export type WritingTask = 1 | 2;

export type Task1SegmentType = "introduction" | "overview" | "detail_1" | "detail_2";

export type Task2SegmentType =
  | "introduction"
  | "body_1"
  | "body_2"
  | "conclusion";

export type WritingSampleSegmentType = Task1SegmentType | Task2SegmentType;

export type WritingSampleSegment = {
  type: WritingSampleSegmentType;
  text: string;
};

export type WritingSampleAnswer = {
  id: string;
  tag: string;
  segments: WritingSampleSegment[];
};

export type WritingSampleAnswersBundle = {
  samples: WritingSampleAnswer[];
  generatedAt: string;
  task?: WritingTask;
};

const CACHE_PREFIX = "writing-sample-answers:v1:";

export const DEFAULT_WRITING_SAMPLE_BATCH_SIZE = 5;

export const TASK1_SEGMENT_ORDER: Task1SegmentType[] = [
  "introduction",
  "overview",
  "detail_1",
  "detail_2",
];

export const TASK2_SEGMENT_ORDER: Task2SegmentType[] = [
  "introduction",
  "body_1",
  "body_2",
  "conclusion",
];

export function segmentTypesForTask(task: WritingTask): WritingSampleSegmentType[] {
  return task === 1 ? [...TASK1_SEGMENT_ORDER] : [...TASK2_SEGMENT_ORDER];
}

export function writingSampleWordCount(sample: WritingSampleAnswer): number {
  return writingSampleFullText(sample).split(/\s+/).filter(Boolean).length;
}

export function writingSampleFullText(sample: WritingSampleAnswer): string {
  return sample.segments.map((s) => s.text).join(" ");
}

export function minWritingSampleWords(task: WritingTask): number {
  return task === 1 ? 150 : 260;
}

export function minTask1SegmentWords(type: Task1SegmentType): number {
  switch (type) {
    case "introduction":
      return 25;
    case "overview":
      return 30;
    case "detail_1":
      return 40;
    case "detail_2":
      return 40;
  }
}

export function minTask2SegmentWords(type: Task2SegmentType): number {
  switch (type) {
    case "introduction":
      return 40;
    case "body_1":
      return 70;
    case "body_2":
      return 70;
    case "conclusion":
      return 35;
  }
}

export function writingSampleSentenceCount(sample: WritingSampleAnswer): number {
  const text = writingSampleFullText(sample);
  return text.split(/[.!?]+/).filter((s) => s.trim().length > 4).length;
}

export function minWritingSampleSentences(task: WritingTask): number {
  return task === 1 ? 8 : 12;
}

export function isWritingSampleLongEnough(
  sample: WritingSampleAnswer,
  task: WritingTask,
): boolean {
  if (writingSampleWordCount(sample) < minWritingSampleWords(task)) return false;
  if (writingSampleSentenceCount(sample) < minWritingSampleSentences(task)) {
    return false;
  }
  if (task === 1) {
    if (sample.segments.length !== 4) return false;
    return TASK1_SEGMENT_ORDER.every((type, i) => {
      if (sample.segments[i]?.type !== type) return false;
      const words =
        sample.segments[i]?.text.split(/\s+/).filter(Boolean).length ?? 0;
      return words >= minTask1SegmentWords(type);
    });
  }
  if (sample.segments.length !== 4) return false;
  return TASK2_SEGMENT_ORDER.every((type, i) => {
    if (sample.segments[i]?.type !== type) return false;
    const words =
      sample.segments[i]?.text.split(/\s+/).filter(Boolean).length ?? 0;
    return words >= minTask2SegmentWords(type);
  });
}

export function isWritingSampleBand65Quality(
  sample: WritingSampleAnswer,
  task: WritingTask,
): boolean {
  if (!isWritingSampleLongEnough(sample, task)) return false;

  const text = writingSampleFullText(sample);
  const hasComplexGrammar =
    /\b(which|that|where|while|whereas|although|however|therefore|because|since|as a result)\b/i.test(
      text,
    );
  if (!hasComplexGrammar) return false;

  if (task === 1) {
    const overview = sample.segments.find((s) => s.type === "overview");
    if (!overview) return false;
    if (
      !/\b(overall|in general|the main trend|the most notable|the highest|the lowest|compared to|whereas|while)\b/i.test(
        overview.text,
      )
    ) {
      return false;
    }
  } else {
    const intro = sample.segments.find((s) => s.type === "introduction");
    if (!intro) return false;
    if (
      !/\b(believe|argue|think|agree|disagree|view|position|opinion|maintain|suggest)\b/i.test(
        intro.text,
      )
    ) {
      return false;
    }
  }

  return true;
}

export function cacheKeyForWritingSamples(
  promptId: string,
  task: WritingTask,
): string {
  return `${task}:${promptId}`;
}

function hasValidTask1Structure(sample: WritingSampleAnswer): boolean {
  if (sample.segments.length !== 4) return false;
  return TASK1_SEGMENT_ORDER.every(
    (type, i) => sample.segments[i]?.type === type,
  );
}

function hasValidTask2Structure(sample: WritingSampleAnswer): boolean {
  if (sample.segments.length !== 4) return false;
  return TASK2_SEGMENT_ORDER.every(
    (type, i) => sample.segments[i]?.type === type,
  );
}

export function readCachedWritingSamples(
  promptId: string,
  task: WritingTask,
): WritingSampleAnswersBundle | null {
  if (typeof window === "undefined") return null;
  try {
    const key = cacheKeyForWritingSamples(promptId, task);
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WritingSampleAnswersBundle;
    if (!parsed?.samples?.length) return null;
    const validStructure = parsed.samples.every((s) =>
      task === 1 ? hasValidTask1Structure(s) : hasValidTask2Structure(s),
    );
    if (!validStructure) return null;
    const tooShort = parsed.samples.some(
      (s) => !isWritingSampleBand65Quality(s, task),
    );
    if (tooShort) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedWritingSamples(
  promptId: string,
  task: WritingTask,
  bundle: WritingSampleAnswersBundle,
): void {
  if (typeof window === "undefined") return;
  try {
    const key = cacheKeyForWritingSamples(promptId, task);
    localStorage.setItem(
      `${CACHE_PREFIX}${key}`,
      JSON.stringify({ ...bundle, task }),
    );
  } catch {
    /* quota */
  }
}

export function appendCachedWritingSample(
  promptId: string,
  task: WritingTask,
  sample: WritingSampleAnswer,
): WritingSampleAnswersBundle {
  const prev = readCachedWritingSamples(promptId, task);
  const bundle: WritingSampleAnswersBundle = {
    samples: [...(prev?.samples ?? []), sample],
    generatedAt: new Date().toISOString(),
    task,
  };
  writeCachedWritingSamples(promptId, task, bundle);
  return bundle;
}

export const WRITING_SAMPLE_SEGMENT_STYLES: Record<
  WritingSampleSegmentType,
  { className: string; labelKey: string; dotClass: string }
> = {
  introduction: {
    className: "border-l-2 border-sky-500/70 pl-3 dark:border-sky-400/60",
    labelKey: "writingSampleStructureIntro",
    dotClass: "bg-sky-500",
  },
  overview: {
    className:
      "border-l-2 border-emerald-500/70 pl-3 dark:border-emerald-400/60",
    labelKey: "writingSampleStructureOverview",
    dotClass: "bg-emerald-500",
  },
  detail_1: {
    className: "border-l-2 border-amber-500/70 pl-3 dark:border-amber-400/60",
    labelKey: "writingSampleStructureDetail1",
    dotClass: "bg-amber-500",
  },
  detail_2: {
    className:
      "border-l-2 border-violet-500/70 pl-3 dark:border-violet-400/60",
    labelKey: "writingSampleStructureDetail2",
    dotClass: "bg-violet-500",
  },
  body_1: {
    className:
      "border-l-2 border-emerald-500/70 pl-3 dark:border-emerald-400/60",
    labelKey: "writingSampleStructureBody1",
    dotClass: "bg-emerald-500",
  },
  body_2: {
    className: "border-l-2 border-amber-500/70 pl-3 dark:border-amber-400/60",
    labelKey: "writingSampleStructureBody2",
    dotClass: "bg-amber-500",
  },
  conclusion: {
    className:
      "border-l-2 border-violet-500/70 pl-3 dark:border-violet-400/60",
    labelKey: "writingSampleStructureConclusion",
    dotClass: "bg-violet-500",
  },
};

export function defaultWritingSampleTags(task: WritingTask): string[] {
  if (task === 1) {
    return [
      "Trend-focused",
      "Comparison angle",
      "Highest/lowest features",
      "Time-period contrast",
      "Overview-first",
    ];
  }
  return [
    "Agree strongly",
    "Balanced view",
    "Problem-solution",
    "Personal example",
    "Society angle",
  ];
}
