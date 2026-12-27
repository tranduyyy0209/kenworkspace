import "server-only";
import type { ChecklistEntry } from "@/lib/ielts-checklist/model";

export const CHECKLIST_SELECT = "set_id,test_id,skill,part,done,correct,band,note,updated_at";

export type ChecklistRow = {
  set_id: string;
  test_id: string;
  skill: ChecklistEntry["skill"];
  part: number;
  done: boolean;
  correct: number | null;
  band: number | string | null;
  note: string | null;
  updated_at: string;
};

export function toChecklistEntry(r: ChecklistRow): ChecklistEntry {
  return {
    setId: r.set_id,
    testId: r.test_id,
    skill: r.skill,
    part: r.part,
    done: r.done,
    correct: r.correct,
    band: r.band == null ? null : Number(r.band),
    note: r.note ?? "",
    updatedAt: r.updated_at,
  };
}
