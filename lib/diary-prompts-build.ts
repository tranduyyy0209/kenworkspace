import type { DiaryContextTag } from "@/lib/diary-context";

const CONTEXT_HINTS: Record<DiaryContextTag, string> = {
  ielts: "Write in English if you can—even a few words.",
  chess: "One move, idea, or feeling is enough.",
  coding: "Errors, wins, and feelings all count.",
  career: "One concrete moment from work or study.",
  relationship: "Feeling matters more than perfect grammar.",
};

export type BuiltDiaryPrompt = {
  id: string;
  tier: "context";
  prompt: string;
  hint: string;
  contextTag: DiaryContextTag;
};

export function buildContextPrompts(
  tag: DiaryContextTag,
  prompts: readonly string[],
): BuiltDiaryPrompt[] {
  const hint = CONTEXT_HINTS[tag];
  return prompts.map((prompt, i) => ({
    id: `ctx-${tag}-${String(i + 1).padStart(3, "0")}`,
    tier: "context" as const,
    contextTag: tag,
    prompt,
    hint,
  }));
}

export type DiaryPromptTierGeneral = "easy" | "casual" | "fun" | "deep";

export type GeneralDiaryPrompt = {
  id: string;
  tier: DiaryPromptTierGeneral;
  prompt: string;
  hint: string;
};

export function buildTierPrompts(
  tier: DiaryPromptTierGeneral,
  prompts: readonly string[],
  hint: string,
  idPrefix: string,
): GeneralDiaryPrompt[] {
  return prompts.map((prompt, i) => ({
    id: `${idPrefix}-${String(i + 1).padStart(3, "0")}`,
    tier,
    prompt,
    hint,
  }));
}
