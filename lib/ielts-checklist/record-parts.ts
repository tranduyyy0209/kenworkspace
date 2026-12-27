import { toast } from "react-toastify";
import { markDailyTask } from "@/components/daily-tasks/daily-tasks-auto-detect";
import { authFetch } from "@/lib/auth-context";
import {
  PART_QUESTIONS,
  partLabel,
  type ChecklistEntry,
  type ChecklistSkill,
} from "@/lib/ielts-checklist/model";

/** A part was ticked in Progress outside the Progress table; `detail` is its entry. */
export const CHECKLIST_ENTRY_EVENT = "ielts-checklist-entry";

/** Doing a part completes that skill's IELTS daily task for today. */
export const DAILY_TASK_FOR_SKILL: Record<ChecklistSkill, string> = {
  reading: "ielts_reading_passage",
  listening: "ielts_listening_part",
  writing: "ielts_watch",
  speaking: "ielts_speaking_practice",
};

export type PartScore = { part: number; correct: number | null; band: number | null };

/**
 * Correct answers of each part that was done. With `range` (section practice) a part counts only
 * when all its questions were in it; in a whole test, when at least half of it was answered, so
 * a part left blank is not ticked with 0.
 */
export function countPartScores(
  skill: "reading" | "listening",
  answers: Record<number, string>,
  isCorrect: (qNum: number) => boolean,
  range: { from: number; to: number } | null,
): PartScore[] {
  const scores: PartScore[] = [];
  let first = 1;
  PART_QUESTIONS[skill].forEach((count, i) => {
    const questions = Array.from({ length: count }, (_, k) => first + k);
    first += count;
    if (range && (range.from > questions[0] || range.to < questions[count - 1])) return;
    const answered = questions.filter((q) => answers[q]?.trim()).length;
    if (answered < (range ? 1 : count / 2)) return;
    scores.push({ part: i + 1, correct: questions.filter(isCorrect).length, band: null });
  });
  return scores;
}

/**
 * Tick finished Reading / Listening / Writing parts in Progress with their score; the learner's
 * own notes stay. Only Cambridge 10–21 is in the table. Never throws.
 */
export async function recordPartScores(input: {
  skill: Exclude<ChecklistSkill, "speaking">;
  setId: string;
  testId: string;
  parts: PartScore[];
}): Promise<void> {
  const { skill, setId, testId, parts } = input;
  if (parts.length === 0 || !/^cambridge-(1\d|2[01])$/.test(setId) || !/^test-[1-4]$/.test(testId)) return;
  markDailyTask(DAILY_TASK_FOR_SKILL[skill]);
  try {
    const res = await authFetch("/api/ielts-checklist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ skill, setId, testId, parts }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { entries } = (await res.json()) as { entries: ChecklistEntry[] };
    for (const entry of entries) {
      window.dispatchEvent(new CustomEvent(CHECKLIST_ENTRY_EVENT, { detail: entry }));
    }
    const summary = parts
      .map((p) => {
        const score = p.correct != null ? `${p.correct}/${PART_QUESTIONS[skill][p.part - 1]}` : `band ${p.band}`;
        return `${partLabel(skill, p.part)} ${score}`;
      })
      .join(", ");
    toast.success(`Saved to Progress: ${summary}`);
  } catch (e) {
    console.error("progress save", e);
    toast.error("Your score was not saved to Progress. You can tick it there yourself.");
  }
}
