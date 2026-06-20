import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";
import {
  PART2_GUIDE_STEPS,
  pickLocalized,
  type Part2TopicType,
} from "@/lib/speaking-part2-guide";

export type SpeakingMission = {
  id: string;
  label: string;
  template?: string;
};

export type SpeakingMissionEval = {
  id: string;
  covered: boolean;
  hint?: string;
};

export const DEFAULT_PART1_MISSIONS: SpeakingMission[] = [
  { id: "answer", label: "Direct answer" },
  { id: "explain", label: "Explain / reason" },
];

export const DEFAULT_PART3_MISSIONS: SpeakingMission[] = [
  { id: "opinion", label: "State your opinion" },
  { id: "reason", label: "Give a reason" },
  { id: "extra", label: "Add another idea" },
  { id: "result", label: "Result / conclusion" },
];

export function part2Missions(
  topicType: Part2TopicType,
  locale: "en" | "vi",
): SpeakingMission[] {
  return PART2_GUIDE_STEPS.map((step) => ({
    id: step.id,
    label: pickLocalized(step.label, locale),
    template: pickLocalized(step.templates[topicType], locale),
  }));
}

export function defaultMissionsForPart(
  part: SpeakingPart,
  locale: "en" | "vi",
): SpeakingMission[] {
  if (part === "2") {
    return part2Missions("experience", locale);
  }
  if (part === "3") {
    return DEFAULT_PART3_MISSIONS.map((m) => ({
      ...m,
      label: locale === "vi" ? defaultPart3LabelVi(m.id) : m.label,
    }));
  }
  return DEFAULT_PART1_MISSIONS.map((m) => ({
    ...m,
    label: locale === "vi" ? defaultPart1LabelVi(m.id) : m.label,
  }));
}

function defaultPart1LabelVi(id: string): string {
  switch (id) {
    case "answer":
      return "Trả lời trực tiếp";
    case "explain":
      return "Giải thích / lý do";
    default:
      return id;
  }
}

function defaultPart3LabelVi(id: string): string {
  switch (id) {
    case "opinion":
      return "Nêu quan điểm";
    case "reason":
      return "Đưa lý do";
    case "extra":
      return "Thêm ý khác";
    case "result":
      return "Kết quả / kết luận";
    default:
      return id;
  }
}

const MISSIONS_CACHE_PREFIX = "ielts-speaking-missions:";

const PART1_EXCLUDED_MISSION_IDS = new Set(["example"]);

/** Drop legacy Part 1 "example" step from cached or AI-generated lists. */
export function sanitizePart1Missions(
  missions: SpeakingMission[],
): SpeakingMission[] {
  return missions.filter((m) => !PART1_EXCLUDED_MISSION_IDS.has(m.id));
}

export function missionsCacheKey(questionId: string): string {
  return `${MISSIONS_CACHE_PREFIX}${questionId}`;
}

export function readCachedMissions(questionId: string): SpeakingMission[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(missionsCacheKey(questionId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SpeakingMission[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function writeCachedMissions(
  questionId: string,
  missions: SpeakingMission[],
): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(missionsCacheKey(questionId), JSON.stringify(missions));
  } catch {
    /* ignore quota */
  }
}
