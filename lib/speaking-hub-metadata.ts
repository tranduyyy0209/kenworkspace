import { getSpeakingCamContent } from "@/lib/speaking-cam-content";
import { inferPart2TopicType } from "@/lib/speaking-part2-guide";
import { PART2_GUIDE_STEPS } from "@/lib/speaking-part2-guide";
import {
  SPEAKING_PART1_TOPICS,
  SPEAKING_PART2_TYPES,
  SPEAKING_PART3_TOPICS,
  type SpeakingPart1TopicId,
  type SpeakingPart2TypeId,
  type SpeakingPart3TopicId,
  type SpeakingPracticeTopicId,
} from "@/lib/speaking-hub-options";

const P1_LABEL = Object.fromEntries(
  SPEAKING_PART1_TOPICS.map((t) => [t.id, t.label]),
) as Record<SpeakingPart1TopicId, string>;

const P2_LABEL = Object.fromEntries(
  SPEAKING_PART2_TYPES.map((t) => [t.id, t.label]),
) as Record<SpeakingPart2TypeId, string>;

const P3_LABEL = Object.fromEntries(
  SPEAKING_PART3_TOPICS.map((t) => [t.id, t.label]),
) as Record<SpeakingPart3TopicId, string>;

const P1_RULES: Array<{ id: SpeakingPart1TopicId; pattern: RegExp }> = [
  { id: "hometown", pattern: /hometown|home town|where you live|neighbourhood|hometown/ },
  { id: "work", pattern: /\bwork\b|\bjob\b|\bemploy|\bcareer\b/ },
  { id: "study", pattern: /\bstudy\b|\bschool\b|\buniversit|\bacademic|\bsubject\b/ },
  { id: "food", pattern: /\bfood\b|\bcook|\bmeal\b|\brestaurant|\beat\b/ },
  { id: "technology", pattern: /technology|internet|computer|phone|online|social media/ },
  { id: "travel", pattern: /travel|holiday|vacation|trip|tourist/ },
  { id: "music", pattern: /music|song|instrument|concert/ },
  { id: "sport", pattern: /sport|exercise|fitness|gym|football/ },
  { id: "family", pattern: /family|parent|child|relative|brother|sister/ },
  { id: "weather", pattern: /weather|climate|season|rain|temperature/ },
];

const P3_RULES: Array<{ id: SpeakingPart3TopicId; pattern: RegExp }> = [
  { id: "education", pattern: /school|universit|education|student|learn|child/ },
  { id: "technology", pattern: /technology|internet|computer|ai |artificial/ },
  { id: "environment", pattern: /environment|climate|pollution|nature|animal/ },
  { id: "health", pattern: /health|medical|hospital|diet|exercise/ },
  { id: "work", pattern: /\bwork\b|\bjob\b|\bemploy|\bsalary|\bcareer/ },
  { id: "media", pattern: /media|advertis|television|film|news/ },
  { id: "society", pattern: /society|culture|community|generation|people/ },
];

function classifyPart1Topic(text: string): SpeakingPart1TopicId {
  const q = text.toLowerCase();
  for (const rule of P1_RULES) {
    if (rule.pattern.test(q)) return rule.id;
  }
  return "general";
}

function classifyPart3Topic(text: string): SpeakingPart3TopicId {
  const q = text.toLowerCase();
  for (const rule of P3_RULES) {
    if (rule.pattern.test(q)) return rule.id;
  }
  return "society";
}

function classifyPart2DisplayType(text: string): SpeakingPart2TypeId {
  const q = text.toLowerCase();
  if (/\b(gift|object|device|phone|book|tool|equipment)\b/.test(q)) {
    return "object";
  }
  if (/\b(skill|learn|learning|language|ability)\b/.test(q)) {
    return "skill";
  }
  const base = inferPart2TopicType(text);
  if (base === "people") return "person";
  if (base === "place") return "place";
  if (base === "activity") return "activity";
  return "experience";
}

function cueCardHeadline(text: string): string {
  const line =
    text
      .split("\n")[0]
      ?.replace(/^describe\s+/i, "Describe ")
      .trim() ?? text.trim();
  return line.length > 90 ? `${line.slice(0, 87)}…` : line;
}

function cueCardPreview(text: string, maxLines = 3): string {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, maxLines)
    .join("\n");
}

function practiceTopicsFromMeta(meta: {
  part1TopicIds: SpeakingPart1TopicId[];
  part2TypeId: SpeakingPart2TypeId;
  part3TopicIds: SpeakingPart3TopicId[];
}): SpeakingPracticeTopicId[] {
  const out = new Set<SpeakingPracticeTopicId>();
  const p2 = meta.part2TypeId;
  if (p2 === "person") out.add("people");
  if (p2 === "place" || p2 === "object") out.add("places");
  if (p2 === "experience" || p2 === "activity") out.add("experience");
  for (const id of meta.part1TopicIds) {
    if (id === "travel") out.add("travel");
    if (id === "food") out.add("food");
    if (id === "technology") out.add("technology");
    if (id === "study" || id === "work") out.add("education");
    if (id === "work") out.add("work");
    if (id === "family") out.add("people");
  }
  for (const id of meta.part3TopicIds) {
    if (id === "education") out.add("education");
    if (id === "technology") out.add("technology");
    if (id === "environment") out.add("environment");
    if (id === "health") out.add("health");
    if (id === "work") out.add("work");
    if (id === "society") out.add("people");
  }
  if (out.size === 0) out.add("experience");
  return [...out];
}

type SpeakingHubTestMeta = {
  part1TopicIds: SpeakingPart1TopicId[];
  part1TopicLabels: string[];
  part2TypeId: SpeakingPart2TypeId;
  part2TypeLabel: string;
  part3TopicIds: SpeakingPart3TopicId[];
  part3TopicLabels: string[];
  practiceTopicIds: SpeakingPracticeTopicId[];
  cueHeadline: string;
  cuePreview: string;
  partSummaries: string[];
  guideIdeaCount: number;
};

export function getSpeakingHubTestMeta(
  setId: string,
  testId: string,
): SpeakingHubTestMeta | null {
  const content = getSpeakingCamContent(setId, testId);
  if (!content) return null;

  const part1TopicIds = [
    ...new Set(content.part1.map((q) => classifyPart1Topic(q.text))),
  ];
  const part1TopicLabels = part1TopicIds.map((id) => P1_LABEL[id]);

  const part2Text = content.part2[0]?.text ?? "";
  const part2TypeId = classifyPart2DisplayType(part2Text);
  const part2TypeLabel = P2_LABEL[part2TypeId];

  const part3TopicIds = [
    ...new Set(content.part3.slice(0, 3).map((q) => classifyPart3Topic(q.text))),
  ];
  const part3TopicLabels = part3TopicIds.map((id) => P3_LABEL[id]);

  const practiceTopicIds = practiceTopicsFromMeta({
    part1TopicIds,
    part2TypeId,
    part3TopicIds,
  });

  const cueHeadline = part2Text ? cueCardHeadline(part2Text) : "Part 2 cue card";
  const cuePreview = part2Text ? cueCardPreview(part2Text) : "";

  const partSummaries = [
    part1TopicLabels.length
      ? `Part 1: ${part1TopicLabels.slice(0, 3).join(", ")}`
      : "Part 1",
    part2Text ? `Part 2: ${cueHeadline}` : "Part 2",
    part3TopicLabels.length
      ? `Part 3: ${part3TopicLabels.slice(0, 3).join(", ")}`
      : "Part 3",
  ];

  return {
    part1TopicIds,
    part1TopicLabels,
    part2TypeId,
    part2TypeLabel,
    part3TopicIds,
    part3TopicLabels,
    practiceTopicIds,
    cueHeadline,
    cuePreview,
    partSummaries,
    guideIdeaCount: PART2_GUIDE_STEPS.length,
  };
}
