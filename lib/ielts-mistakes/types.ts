import type { IeltsMistakeCategory } from "@/lib/ielts-mistakes/rules";

export type IeltsMistakeSkill = "reading" | "listening" | "writing" | "speaking";

export const IELTS_MISTAKE_SKILLS: readonly IeltsMistakeSkill[] = [
  "reading",
  "listening",
  "writing",
  "speaking",
];

export const IELTS_MISTAKE_SKILL_LABELS: Record<IeltsMistakeSkill, string> = {
  reading: "Reading",
  listening: "Listening",
  writing: "Writing",
  speaking: "Speaking",
};

export type IeltsMistakeSource = "manual" | "import" | "review";

export type IeltsMistake = {
  id: string;
  skill: IeltsMistakeSkill;
  setId: string | null;
  testId: string | null;
  part: number | null;
  questionNumbers: number[];
  category: IeltsMistakeCategory;
  note: string;
  fix: string;
  userAnswer: string;
  targetWord: string;
  redoStage: number;
  redoDueAt: string | null;
  redoAttempts: number;
  redoLastCorrect: boolean | null;
  redoLastAt: string | null;
  source: IeltsMistakeSource;
  createdAt: string;
  updatedAt: string;
};

export type IeltsParaphraseCard = {
  id: string;
  mistakeId: string | null;
  front: string;
  back: string;
  context: string;
  box: number;
  dueAt: string;
  reviews: number;
  lapses: number;
  lastReviewedAt: string | null;
  createdAt: string;
  /** Short meaning of the pair (Vietnamese), set when the AI tidied the card. */
  meaning: string;
  /** When the AI rewrote it as question wording → passage wording (null = not yet). */
  refinedAt: string | null;
  /** Kind of paraphrase (see PARAPHRASE_PATTERNS); "" until the AI has tagged it. */
  pattern: ParaphrasePattern | "";
  /** One-line tip (Vietnamese) on how to spot this pair. */
  tip: string;
  /** Three near-miss wrong answers for the quiz (question-style wording). */
  distractors: string[];
  /** Set when the card (vocabulary, not a paraphrase) was copied to Flashcards. */
  flashcardId: string | null;
};

/**
 * How the test reworded the question's idea. Learning the kind, not just the
 * pair, is what carries over to a new test.
 */
export const PARAPHRASE_PATTERNS = [
  "synonym",
  "negation",
  "example",
  "number",
  "explanation",
  "word-form",
] as const;
export type ParaphrasePattern = (typeof PARAPHRASE_PATTERNS)[number];

export const IELTS_MISTAKE_SELECT =
  "id,skill,set_id,test_id,part,question_numbers,category,note,fix,user_answer,target_word,redo_stage,redo_due_at,redo_attempts,redo_last_correct,redo_last_at,source,created_at,updated_at";

/** Columns that exist since the first migration. */
export const IELTS_PARAPHRASE_CARD_SELECT_BASE =
  "id,mistake_id,front,back,context,box,due_at,reviews,lapses,last_reviewed_at,created_at";
/** Plus meaning / refined_at (scripts/sql/ielts_mistakes.sql, 2026-12-16). */
export const IELTS_PARAPHRASE_CARD_SELECT = `${IELTS_PARAPHRASE_CARD_SELECT_BASE},meaning,refined_at,pattern,tip,distractors,flashcard_id`;

export type IeltsMistakeRow = {
  id: string;
  skill: string;
  set_id: string | null;
  test_id: string | null;
  part: number | null;
  question_numbers: number[] | null;
  category: string;
  note: string | null;
  fix: string | null;
  user_answer: string | null;
  target_word: string | null;
  redo_stage: number | null;
  redo_due_at: string | null;
  redo_attempts: number | null;
  redo_last_correct: boolean | null;
  redo_last_at: string | null;
  source: string;
  created_at: string;
  updated_at: string;
};

export type IeltsParaphraseCardRow = {
  id: string;
  mistake_id: string | null;
  front: string;
  back: string | null;
  context: string | null;
  box: number | null;
  due_at: string;
  reviews: number | null;
  lapses: number | null;
  last_reviewed_at: string | null;
  created_at: string;
  meaning?: string | null;
  refined_at?: string | null;
  pattern?: string | null;
  tip?: string | null;
  distractors?: unknown;
  flashcard_id?: string | null;
};

export function mapIeltsMistakeRow(r: IeltsMistakeRow): IeltsMistake {
  return {
    id: r.id,
    skill: r.skill as IeltsMistakeSkill,
    setId: r.set_id,
    testId: r.test_id,
    part: r.part,
    questionNumbers: (r.question_numbers ?? []).map(Number).filter(Number.isFinite),
    category: r.category as IeltsMistakeCategory,
    note: r.note ?? "",
    fix: r.fix ?? "",
    userAnswer: r.user_answer ?? "",
    targetWord: r.target_word ?? "",
    redoStage: r.redo_stage ?? 0,
    redoDueAt: r.redo_due_at,
    redoAttempts: r.redo_attempts ?? 0,
    redoLastCorrect: r.redo_last_correct,
    redoLastAt: r.redo_last_at,
    source: (r.source as IeltsMistakeSource) ?? "manual",
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function mapIeltsParaphraseCardRow(r: IeltsParaphraseCardRow): IeltsParaphraseCard {
  return {
    id: r.id,
    mistakeId: r.mistake_id,
    front: r.front,
    back: r.back ?? "",
    context: r.context ?? "",
    box: r.box ?? 0,
    dueAt: r.due_at,
    reviews: r.reviews ?? 0,
    lapses: r.lapses ?? 0,
    lastReviewedAt: r.last_reviewed_at,
    createdAt: r.created_at,
    meaning: r.meaning ?? "",
    refinedAt: r.refined_at ?? null,
    pattern: (PARAPHRASE_PATTERNS as readonly string[]).includes(r.pattern ?? "")
      ? (r.pattern as ParaphrasePattern)
      : "",
    tip: r.tip ?? "",
    distractors: Array.isArray(r.distractors)
      ? (r.distractors as unknown[]).filter((d): d is string => typeof d === "string" && d.trim() !== "").slice(0, 3)
      : [],
    flashcardId: r.flashcard_id ?? null,
  };
}

/** "cambridge-13" → 13. */
export function cambridgeNumberOf(setId: string | null): number | null {
  const m = setId?.match(/^cambridge-(\d+)$/);
  return m ? Number(m[1]) : null;
}

/** "test-2" → 2. */
export function testNumberOf(testId: string | null): number | null {
  const m = testId?.match(/^test-(\d+)$/);
  return m ? Number(m[1]) : null;
}

/** "Cam 13 · Test 1" (or "" when the test is unknown). */
export function formatMistakeTest(setId: string | null, testId: string | null): string {
  const cam = cambridgeNumberOf(setId);
  const test = testNumberOf(testId);
  if (cam == null) return "";
  return test != null ? `Cam ${cam} · Test ${test}` : `Cam ${cam}`;
}

/** "Q19–20" / "Q4" / "". */
function formatQuestionNumbers(nums: number[]): string {
  if (nums.length === 0) return "";
  const sorted = [...nums].sort((a, b) => a - b);
  const contiguous = sorted.every((n, i) => i === 0 || n === sorted[i - 1] + 1);
  if (sorted.length > 1 && contiguous) return `Q${sorted[0]}–${sorted[sorted.length - 1]}`;
  return `Q${sorted.join(", ")}`;
}

/** "Cam 13 · Test 1 · Reading P2 · Q19–20" */
export function formatMistakeWhere(m: Pick<IeltsMistake, "skill" | "setId" | "testId" | "part" | "questionNumbers">): string {
  const skillPart = `${IELTS_MISTAKE_SKILL_LABELS[m.skill]}${m.part ? ` P${m.part}` : ""}`;
  return [formatMistakeTest(m.setId, m.testId), skillPart, formatQuestionNumbers(m.questionNumbers)]
    .filter(Boolean)
    .join(" · ");
}

/** The Flashcards set the Mistake log's vocabulary cards are copied into. */
export const MISTAKE_VOCAB_SET_NAME = "IELTS Mistake log — vocabulary";

/** True for text that only says where a question is (see formatMistakeWhere). */
export function isMistakeWhere(text: string): boolean {
  return / · (?:Reading|Listening|Writing|Speaking)(?: P\d)?(?: · Q\d[\d–, ]*)?$/.test(text.trim());
}

/** Reading parts: 1–13, 14–26, 27–40. Listening: 10 per part. */
export function partForQuestion(skill: IeltsMistakeSkill, q: number): number | null {
  if (skill === "reading") return q <= 13 ? 1 : q <= 26 ? 2 : 3;
  if (skill === "listening") return Math.min(4, Math.max(1, Math.floor((q - 1) / 10) + 1));
  return null;
}

export function questionRangeForPart(
  skill: IeltsMistakeSkill,
  part: number,
): [number, number] | null {
  if (skill === "reading") {
    return part === 1 ? [1, 13] : part === 2 ? [14, 26] : part === 3 ? [27, 40] : null;
  }
  if (skill === "listening" && part >= 1 && part <= 4) {
    return [(part - 1) * 10 + 1, part * 10];
  }
  return null;
}
