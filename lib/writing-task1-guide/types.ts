import type { GuideLocaleCopy } from "./locale-copy";
import type { WritingTask1TypeId } from "@/lib/writing-hub-metadata";

export type WritingTask1GuideSection =
  | "introduction"
  | "overview"
  | "body1"
  | "body2";

export type WritingTask1PreWriteStep = {
  title?: GuideLocaleCopy;
  body: GuideLocaleCopy;
  bullets?: GuideLocaleCopy[];
};

export type WritingTask1GuideSentence = {
  id: number;
  section: WritingTask1GuideSection;
  sectionLabel: string;
  goal: GuideLocaleCopy;
  hint?: GuideLocaleCopy;
  theory?: GuideLocaleCopy;
  /** Model sentences shown in the "Writing tips" panel. */
  examples?: string[];
  /** Common mistakes shown in the "Writing tips" panel. */
  avoid?: string[];
};

export type WritingTask1GuideChartType =
  | "static_table"
  | "line"
  | "bar"
  | "pie"
  | "table"
  | "map"
  | "process";

export type WritingTask1Guide = {
  /** Hub family: dynamic | comparison | maps | process */
  family: WritingTask1TypeId;
  chartType: WritingTask1GuideChartType;
  introNote: GuideLocaleCopy;
  preWriteSteps: WritingTask1PreWriteStep[];
  sentences: WritingTask1GuideSentence[];
  tableCaption?: string;
  tableHeaders?: string[];
  tableRows?: string[][];
};

export type WritingTask1GuideProgress = {
  /** 0 = none, 1 = understand chart, 2 = body grouping done (ready to write) */
  preWriteStepsDone: number;
  preWriteDone: boolean;
  currentStep: number;
  /** Furthest sentence the student has advanced to (for back navigation). */
  maxStepReached: number;
  sentenceDrafts: string[];
  /** True after AI checked the sentence with unchanged text. */
  sentenceChecked: boolean[];
};

export type GuideChecklistId =
  | "understand"
  | "grouping"
  | "introduction"
  | "overview"
  | "body1"
  | "body2";

export const GUIDE_CHECKLIST_ORDER: GuideChecklistId[] = [
  "understand",
  "grouping",
  "introduction",
  "overview",
  "body1",
  "body2",
];

export function guideSectionSentenceRange(
  section: WritingTask1GuideSection,
  guide: WritingTask1Guide,
): { start: number; end: number; steps: number[] } {
  const steps: number[] = [];
  for (let i = 0; i < guide.sentences.length; i++) {
    if (guide.sentences[i]?.section === section) steps.push(i + 1);
  }
  return {
    start: steps[0] ?? 1,
    end: steps[steps.length - 1] ?? 1,
    steps,
  };
}

export function isGuideSectionComplete(
  section: WritingTask1GuideSection,
  progress: WritingTask1GuideProgress,
  guide: WritingTask1Guide,
): boolean {
  const { steps } = guideSectionSentenceRange(section, guide);
  return steps.every((step) => {
    const idx = step - 1;
    return Boolean(progress.sentenceDrafts[idx]?.trim());
  });
}

export function guidePreWriteStepsDone(progress: WritingTask1GuideProgress): number {
  if (typeof progress.preWriteStepsDone === "number") {
    return Math.min(2, Math.max(0, progress.preWriteStepsDone));
  }
  return progress.preWriteDone ? 2 : 0;
}

export function isGuideChecklistUnlocked(
  id: GuideChecklistId,
  progress: WritingTask1GuideProgress,
  guide: WritingTask1Guide,
): boolean {
  const pre = guidePreWriteStepsDone(progress);
  switch (id) {
    case "understand":
      return true;
    case "grouping":
      return pre >= 1;
    case "introduction":
      return pre >= 2;
    case "overview":
      return (
        progress.preWriteDone &&
        isGuideSectionComplete("introduction", progress, guide)
      );
    case "body1":
      return (
        progress.preWriteDone &&
        isGuideSectionComplete("overview", progress, guide)
      );
    case "body2":
      return (
        progress.preWriteDone &&
        isGuideSectionComplete("body1", progress, guide)
      );
    default:
      return false;
  }
}

export function isGuideChecklistComplete(
  id: GuideChecklistId,
  progress: WritingTask1GuideProgress,
  guide: WritingTask1Guide,
): boolean {
  const pre = guidePreWriteStepsDone(progress);
  switch (id) {
    case "understand":
      return pre >= 1;
    case "grouping":
      return pre >= 2;
    case "introduction":
      return isGuideSectionComplete("introduction", progress, guide);
    case "overview":
      return isGuideSectionComplete("overview", progress, guide);
    case "body1":
      return isGuideSectionComplete("body1", progress, guide);
    case "body2":
      return isGuideSectionComplete("body2", progress, guide);
    default:
      return false;
  }
}

export function activeGuideChecklistId(
  progress: WritingTask1GuideProgress,
  guide: WritingTask1Guide,
): GuideChecklistId {
  for (const id of GUIDE_CHECKLIST_ORDER) {
    if (!isGuideChecklistUnlocked(id, progress, guide)) return id;
    if (!isGuideChecklistComplete(id, progress, guide)) return id;
  }
  return "body2";
}

export function emptyGuideProgress(sentenceCount: number): WritingTask1GuideProgress {
  return {
    preWriteStepsDone: 0,
    preWriteDone: false,
    currentStep: 1,
    maxStepReached: 1,
    sentenceDrafts: Array.from({ length: sentenceCount }, () => ""),
    sentenceChecked: Array.from({ length: sentenceCount }, () => false),
  };
}

export function parseGuideProgress(
  raw: unknown,
  sentenceCount: number,
): WritingTask1GuideProgress {
  const base = emptyGuideProgress(sentenceCount);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const o = raw as Record<string, unknown>;
  const drafts = Array.isArray(o.sentenceDrafts)
    ? o.sentenceDrafts.map((s) => (typeof s === "string" ? s : ""))
    : base.sentenceDrafts;
  while (drafts.length < sentenceCount) drafts.push("");
  const checked = Array.isArray(o.sentenceChecked)
    ? o.sentenceChecked.map((c) => Boolean(c))
    : base.sentenceChecked;
  while (checked.length < sentenceCount) checked.push(false);
  const preWriteDone = Boolean(o.preWriteDone);
  const preWriteStepsDone =
    typeof o.preWriteStepsDone === "number"
      ? Math.min(2, Math.max(0, Math.floor(o.preWriteStepsDone)))
      : preWriteDone
        ? 2
        : 0;
  const currentStep =
    typeof o.currentStep === "number" && o.currentStep >= 1
      ? Math.min(sentenceCount, Math.floor(o.currentStep))
      : 1;
  let lastDraftStep = 0;
  for (let i = Math.min(drafts.length, sentenceCount) - 1; i >= 0; i--) {
    if (drafts[i]?.trim()) {
      lastDraftStep = i + 1;
      break;
    }
  }
  const maxStepReached =
    typeof o.maxStepReached === "number" && o.maxStepReached >= 1
      ? Math.min(sentenceCount, Math.floor(o.maxStepReached))
      : Math.max(currentStep, lastDraftStep, 1);
  return {
    preWriteStepsDone,
    preWriteDone,
    currentStep,
    maxStepReached,
    sentenceDrafts: drafts.slice(0, sentenceCount),
    sentenceChecked: checked.slice(0, sentenceCount),
  };
}

export function mergeGuideSentencesToPlainText(
  drafts: string[],
  guide: WritingTask1Guide,
): string {
  const parts: string[] = [];
  let lastSection: WritingTask1GuideSection | null = null;
  for (let i = 0; i < guide.sentences.length; i++) {
    const text = drafts[i]?.trim();
    if (!text) continue;
    const section = guide.sentences[i]?.section;
    if (section && section !== lastSection && parts.length > 0) {
      parts.push("");
    }
    parts.push(text);
    lastSection = section ?? lastSection;
  }
  return parts.join("\n\n");
}

export function mergeGuideSentencesToHtml(
  drafts: string[],
  guide: WritingTask1Guide,
): string {
  const plain = mergeGuideSentencesToPlainText(drafts, guide);
  if (!plain) return "";
  return plain
    .split(/\n\n+/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
