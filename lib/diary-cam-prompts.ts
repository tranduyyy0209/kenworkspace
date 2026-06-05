import { engnovateSpeakingContent } from "@/lib/engnovate-speaking-generated/content";
import { camQuestionId } from "@/lib/speaking-cam-questions";
import type { DiaryPrompt } from "@/lib/diary-prompts";

const CAM_SET_NUMBERS = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20] as const;
const CAM_TEST_NUMBERS = [1, 2, 3, 4] as const;

export type DiaryCamPromptMeta = {
  setId: string;
  testId: string;
  questionId: string;
  topicLabel: string;
};

export type DiaryCamPart2Prompt = DiaryPrompt & {
  tier: "deep";
  cam: DiaryCamPromptMeta;
  cueCardText: string;
};

function camSetId(n: number): string {
  return `cambridge-${n}`;
}

function camTestId(n: number): string {
  return `test-${n}`;
}

function topicLabel(setNum: number, testNum: number): string {
  return `Cam ${setNum} · Test ${testNum}`;
}

function buildOnePrompt(setNum: number, testNum: number): DiaryCamPart2Prompt | null {
  const setId = camSetId(setNum);
  const testId = camTestId(testNum);
  const content = engnovateSpeakingContent[`${setId}|${testId}`];
  const cue = content?.part2?.[0];
  if (!cue?.text?.trim()) return null;

  const cueCardText = cue.text.trim();
  const label = topicLabel(setNum, testNum);

  return {
    id: `cam-p2-${setNum}-t${testNum}`,
    tier: "deep",
    prompt: cueCardText,
    cueCardText,
    hint: "Write your Part 2 long turn in English (aim for 150+ words). Cover every bullet on the card.",
    cam: {
      setId,
      testId,
      questionId: camQuestionId(setId, testId, "2", cue.number),
      topicLabel: label,
    },
  };
}

/** 40 IELTS Cam Speaking Part 2 cue cards (sets 10–20, tests 1–4). */
export const DIARY_CAM_PART2_PROMPTS: DiaryCamPart2Prompt[] = (() => {
  const out: DiaryCamPart2Prompt[] = [];
  for (const setNum of CAM_SET_NUMBERS) {
    for (const testNum of CAM_TEST_NUMBERS) {
      const p = buildOnePrompt(setNum, testNum);
      if (p) out.push(p);
    }
  }
  return out;
})();

export function diaryCamPromptIndexForDate(ymd: string, poolSize: number): number {
  if (poolSize <= 0) return 0;
  let h = 2166136261;
  for (let i = 0; i < ymd.length; i++) {
    h ^= ymd.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % poolSize;
}

/** Minimum words before IELTS-style diary feedback (Part 2 long turn). */
export const DIARY_CAM_CHECK_MIN_WORDS = 80;

export function isDiaryCamPrompt(prompt: DiaryPrompt): prompt is DiaryCamPart2Prompt {
  return Boolean(
    (prompt as DiaryCamPart2Prompt).cam?.questionId &&
      (prompt as DiaryCamPart2Prompt).cueCardText,
  );
}
