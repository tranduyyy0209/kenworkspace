/**
 * IELTS progress checklist: every Cambridge test (Cam 10–21, Test 1–4) × the four
 * skills, ticked part by part, with the score of each part.
 */
import { rawScoreToBand } from "@/lib/listening-utils";

export const CHECKLIST_SKILLS = ["reading", "listening", "speaking", "writing"] as const;
export type ChecklistSkill = (typeof CHECKLIST_SKILLS)[number];

export const CHECKLIST_CAMS = Array.from({ length: 12 }, (_, i) => 10 + i);
export const CHECKLIST_TESTS = [1, 2, 3, 4] as const;

/** Questions in each part (Reading / Listening). Writing / Speaking are scored by band. */
export const PART_QUESTIONS: Record<ChecklistSkill, readonly number[]> = {
  reading: [13, 13, 14],
  listening: [10, 10, 10, 10],
  writing: [0, 0],
  speaking: [0, 0, 0],
};

export function partCount(skill: ChecklistSkill): number {
  return PART_QUESTIONS[skill].length;
}

export function isScoredByCount(skill: ChecklistSkill): boolean {
  return skill === "reading" || skill === "listening";
}

/** "P1" / "T1" (Writing has tasks). */
export function partLabel(skill: ChecklistSkill, part: number): string {
  return `${skill === "writing" ? "T" : "P"}${part}`;
}

export function setIdOf(cam: number): string {
  return `cambridge-${cam}`;
}

export function testIdOf(test: number): string {
  return `test-${test}`;
}

/** One ticked / scored part. Part 0 is the note for the whole test + skill. */
export type ChecklistEntry = {
  setId: string;
  testId: string;
  skill: ChecklistSkill;
  part: number;
  done: boolean;
  correct: number | null;
  band: number | null;
  note: string;
  updatedAt: string;
};

export function cellKey(setId: string, testId: string, skill: ChecklistSkill, part: number): string {
  return `${setId}|${testId}|${skill}|${part}`;
}

/** What one part cell shows: only what the user ticked and typed. */
export type PartCell = {
  done: boolean;
  correct: number | null;
  band: number | null;
  note: string;
};

export function resolvePartCell(entry: ChecklistEntry | undefined): PartCell {
  if (!entry) return { done: false, correct: null, band: null, note: "" };
  return { done: entry.done, correct: entry.correct, band: entry.band, note: entry.note };
}

/** IELTS rounding: x.25 goes up to x.5, x.75 up to the next whole band. */
export function roundBand(x: number): number {
  return Math.floor(x * 2 + 0.5) / 2;
}

export type SkillTotal =
  | { kind: "count"; correct: number; total: number; band: number | null }
  | { kind: "band"; band: number };

/**
 * The whole skill's result, only once every part is done and scored.
 * Reading / Listening: summed correct answers and the band (same table as the tests).
 * Writing: (Task 1 + 2 × Task 2) / 3. Speaking: the average of the parts.
 */
export function skillTotal(skill: ChecklistSkill, cells: PartCell[]): SkillTotal | null {
  if (cells.length !== partCount(skill) || cells.some((c) => !c.done)) return null;
  if (isScoredByCount(skill)) {
    if (cells.some((c) => c.correct == null)) return null;
    const correct = cells.reduce((n, c) => n + (c.correct ?? 0), 0);
    const total = PART_QUESTIONS[skill].reduce((a, b) => a + b, 0);
    return { kind: "count", correct, total, band: rawScoreToBand(correct) };
  }
  if (cells.some((c) => c.band == null)) return null;
  const bands = cells.map((c) => c.band ?? 0);
  const raw = skill === "writing" ? (bands[0] + 2 * bands[1]) / 3 : bands.reduce((a, b) => a + b, 0) / bands.length;
  return { kind: "band", band: roundBand(raw) };
}

/** Where to open this test in the app. */
/**
 * One part of a test, opened straight on it: Reading / Listening in section mode
 * (only that part's questions), Writing scrolled to the task, Speaking on the part.
 * Part 0 = the whole test.
 */
export function partHref(skill: ChecklistSkill, setId: string, testId: string, part: number): string {
  const base = testHref(skill, setId, testId);
  if (part < 1 || part > partCount(skill)) return base;
  if (skill === "reading" || skill === "listening") {
    const counts = PART_QUESTIONS[skill];
    const from = counts.slice(0, part - 1).reduce((a, b) => a + b, 0) + 1;
    const to = from + counts[part - 1] - 1;
    return `${base}?part=${part}&from=${from}&to=${to}`;
  }
  return skill === "writing" ? `${base}?task=${part}` : `${base}?part=${part}`;
}

export function testHref(skill: ChecklistSkill, setId: string, testId: string): string {
  switch (skill) {
    case "reading":
      return `/reading/${setId}/${testId}`;
    case "listening":
      return `/listening/${setId}/${testId}`;
    case "writing":
      return `/ielts-writing/${setId}/${testId}`;
    case "speaking":
      return `/ielts-speaking/cam/${setId}/${testId}`;
  }
}
