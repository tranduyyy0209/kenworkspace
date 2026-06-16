import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";

/** Part 1 & 3 structure */
export type SampleAnswerPart13SegmentType =
  | "opinion"
  | "reason"
  | "example";

/** Part 2 monologue structure */
export type SampleAnswerPart2SegmentType =
  | "context"
  | "content"
  | "reason_feeling"
  | "conclusion";

export type SampleAnswerSegmentType =
  | SampleAnswerPart13SegmentType
  | SampleAnswerPart2SegmentType;

export type SampleAnswerSegment = {
  type: SampleAnswerSegmentType;
  text: string;
};

export type SampleAnswer = {
  id: string;
  tag: string;
  segments: SampleAnswerSegment[];
};

export type SampleAnswersBundle = {
  samples: SampleAnswer[];
  generatedAt: string;
  part?: SpeakingPart;
};

const CACHE_PREFIX = "speaking-sample-answers:v7:";

export const DEFAULT_SAMPLE_ANSWER_BATCH_SIZE = 5;

export const PART2_SEGMENT_ORDER: SampleAnswerPart2SegmentType[] = [
  "context",
  "content",
  "reason_feeling",
  "conclusion",
];

export const PART13_SEGMENT_ORDER: SampleAnswerPart13SegmentType[] = [
  "opinion",
  "reason",
  "example",
];

export function segmentTypesForPart(
  part: SpeakingPart,
): SampleAnswerSegmentType[] {
  return part === "2" ? [...PART2_SEGMENT_ORDER] : [...PART13_SEGMENT_ORDER];
}

export function sampleAnswerWordCount(sample: SampleAnswer): number {
  return sampleAnswerFullText(sample).split(/\s+/).filter(Boolean).length;
}

export function sampleAnswerFullText(sample: SampleAnswer): string {
  return sample.segments.map((s) => s.text).join(" ");
}

export function minSampleAnswerWords(part: SpeakingPart): number {
  if (part === "2") return 110;
  if (part === "3") return 55;
  return 34;
}

export function minPart2SegmentWords(
  type: SampleAnswerPart2SegmentType,
): number {
  switch (type) {
    case "context":
      return 28;
    case "content":
      return 48;
    case "reason_feeling":
      return 28;
    case "conclusion":
      return 18;
  }
}

export function sampleAnswerSentenceCount(sample: SampleAnswer): number {
  const text = sampleAnswerFullText(sample);
  return text.split(/[.!?]+/).filter((s) => s.trim().length > 4).length;
}

export function minSampleAnswerSentences(part: SpeakingPart): number {
  if (part === "2") return 8;
  if (part === "3") return 5;
  return 3;
}

/** Reject Band-5-style templates (simple SVO chains, bare "For example"). */
export function isSampleAnswerBand65Quality(
  sample: SampleAnswer,
  part: SpeakingPart,
): boolean {
  if (!isSampleAnswerLongEnough(sample, part)) return false;

  const text = sampleAnswerFullText(sample);
  const hasComplexGrammar =
    /\b(who|which|that|where|when|although|even though|while|unless|so that|which means|what I)\b/i.test(
      text,
    );
  if (!hasComplexGrammar) return false;

  const band5Openers = sample.segments.filter((s) =>
    /^(Well, I |I usually |I think |For example,|That's because|Yes, I )/i.test(
      s.text.trim(),
    ),
  ).length;
  if (band5Openers >= 2) return false;

  if (part === "1" || part === "3") {
    const [opinion, reason, example] = sample.segments;
    if (!opinion || !reason || !example) return false;
    const segWords = (t: string) => t.split(/\s+/).filter(Boolean).length;
    if (segWords(opinion.text) < 7) return false;
    if (segWords(reason.text) < 11) return false;
    if (segWords(example.text) < 11) return false;
    if (
      !/\b(because|since|as|so that|which means|the reason|mainly)\b/i.test(
        reason.text,
      )
    ) {
      return false;
    }
    if (!/\b(who|which|that|where|when)\b/i.test(example.text)) return false;
  }

  return true;
}

export function isSampleAnswerLongEnough(
  sample: SampleAnswer,
  part: SpeakingPart,
): boolean {
  if (sampleAnswerWordCount(sample) < minSampleAnswerWords(part)) return false;
  if (sampleAnswerSentenceCount(sample) < minSampleAnswerSentences(part)) {
    return false;
  }
  if (part === "2") {
    if (sample.segments.length !== 4) return false;
    return PART2_SEGMENT_ORDER.every((type, i) => {
      if (sample.segments[i]?.type !== type) return false;
      const words = sample.segments[i]?.text.split(/\s+/).filter(Boolean).length ?? 0;
      return words >= minPart2SegmentWords(type);
    });
  }
  if (sample.segments.length !== 3) return false;
  return PART13_SEGMENT_ORDER.every(
    (type, i) => sample.segments[i]?.type === type,
  );
}

export function cacheKeyForSampleAnswers(
  questionId: string,
  part: SpeakingPart,
): string {
  return `${part}:${questionId}`;
}

export function readCachedSampleAnswers(
  questionId: string,
  part: SpeakingPart,
): SampleAnswersBundle | null {
  if (typeof window === "undefined") return null;
  try {
    const key = cacheKeyForSampleAnswers(questionId, part);
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SampleAnswersBundle;
    if (!parsed?.samples?.length) return null;
    if (part === "2") {
      const validStructure = parsed.samples.every((s) =>
        hasValidPart2Structure(s),
      );
      if (!validStructure) return null;
    } else {
      const validStructure = parsed.samples.every((s) =>
        hasValidPart13Structure(s),
      );
      if (!validStructure) return null;
    }
    const tooShort = parsed.samples.some(
      (s) => !isSampleAnswerBand65Quality(s, part),
    );
    if (tooShort) return null;
    return parsed;
  } catch {
    return null;
  }
}

function hasValidPart2Structure(sample: SampleAnswer): boolean {
  if (sample.segments.length !== 4) return false;
  return PART2_SEGMENT_ORDER.every(
    (type, i) => sample.segments[i]?.type === type,
  );
}

function hasValidPart13Structure(sample: SampleAnswer): boolean {
  if (sample.segments.length !== 3) return false;
  return PART13_SEGMENT_ORDER.every(
    (type, i) => sample.segments[i]?.type === type,
  );
}

export function writeCachedSampleAnswers(
  questionId: string,
  part: SpeakingPart,
  bundle: SampleAnswersBundle,
): void {
  if (typeof window === "undefined") return;
  try {
    const key = cacheKeyForSampleAnswers(questionId, part);
    localStorage.setItem(
      `${CACHE_PREFIX}${key}`,
      JSON.stringify({ ...bundle, part }),
    );
  } catch {
    /* quota */
  }
}

export function appendCachedSampleAnswer(
  questionId: string,
  part: SpeakingPart,
  sample: SampleAnswer,
): SampleAnswersBundle {
  const prev = readCachedSampleAnswers(questionId, part);
  const bundle: SampleAnswersBundle = {
    samples: [...(prev?.samples ?? []), sample],
    generatedAt: new Date().toISOString(),
    part,
  };
  writeCachedSampleAnswers(questionId, part, bundle);
  return bundle;
}

export const SAMPLE_SEGMENT_STYLES: Record<
  SampleAnswerSegmentType,
  { className: string; labelKey: string; dotClass: string }
> = {
  opinion: {
    className: "border-l-2 border-sky-500/70 pl-3 dark:border-sky-400/60",
    labelKey: "speakingSampleStructureOpinion",
    dotClass: "bg-sky-500",
  },
  reason: {
    className:
      "border-l-2 border-emerald-500/70 pl-3 dark:border-emerald-400/60",
    labelKey: "speakingSampleStructureReason",
    dotClass: "bg-emerald-500",
  },
  example: {
    className: "border-l-2 border-amber-500/70 pl-3 dark:border-amber-400/60",
    labelKey: "speakingSampleStructureExample",
    dotClass: "bg-amber-500",
  },
  context: {
    className: "border-l-2 border-sky-500/70 pl-3 dark:border-sky-400/60",
    labelKey: "speakingSampleStructureContext",
    dotClass: "bg-sky-500",
  },
  content: {
    className:
      "border-l-2 border-emerald-500/70 pl-3 dark:border-emerald-400/60",
    labelKey: "speakingSampleStructureContent",
    dotClass: "bg-emerald-500",
  },
  reason_feeling: {
    className:
      "border-l-2 border-amber-500/70 pl-3 dark:border-amber-400/60",
    labelKey: "speakingSampleStructureReasonFeeling",
    dotClass: "bg-amber-500",
  },
  conclusion: {
    className:
      "border-l-2 border-violet-500/70 pl-3 dark:border-violet-400/60",
    labelKey: "speakingSampleStructureConclusion",
    dotClass: "bg-violet-500",
  },
};

export function defaultSampleAnswerTags(part: SpeakingPart): string[] {
  if (part === "2") {
    return [
      "Personal story",
      "Past memory",
      "Descriptive detail",
      "Band 6 monologue",
      "Feeling-focused",
    ];
  }
  if (part === "3") {
    return [
      "Opinion + Reason",
      "Personal example",
      "Compare two sides",
      "Society angle",
      "Future prediction",
    ];
  }
  return [
    "Personal experience",
    "Health-focused",
    "Routine & habit",
    "Story-based",
    "Opinion + Reason + Example",
  ];
}
