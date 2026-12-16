import { NextResponse } from "next/server";
import { z } from "zod";
import {
  apiError,
  db,
  dbErrorResponse,
  requireUser,
} from "@/lib/ielts-mistakes/db.server";
import {
  CHECKLIST_SKILLS,
  PART_QUESTIONS,
  isScoredByCount,
  partCount,
  type ChecklistEntry,
} from "@/lib/ielts-checklist/model";

export const runtime = "nodejs";

const SELECT = "set_id,test_id,skill,part,done,correct,band,note,updated_at";

type Row = {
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

function toEntry(r: Row): ChecklistEntry {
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

/** GET — the user's ticks and scores. Nothing is ticked automatically. */
export async function GET(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  try {
    const { data, error } = await db().from("ielts_test_checklist").select(SELECT).eq("user_id", user.id);
    if (error) throw error;
    return NextResponse.json({ entries: ((data ?? []) as Row[]).map(toEntry) });
  } catch (e) {
    return dbErrorResponse("checklist list", e);
  }
}

const cellSchema = z
  .object({
    setId: z.string().regex(/^cambridge-(1\d|2[01])$/),
    testId: z.string().regex(/^test-[1-4]$/),
    skill: z.enum(CHECKLIST_SKILLS),
    part: z.number().int().min(0).max(4),
    done: z.boolean(),
    correct: z.number().int().min(0).max(14).nullable(),
    band: z.number().min(0).max(9).multipleOf(0.5).nullable(),
    note: z.string().max(500),
  })
  .refine((c) => c.part <= partCount(c.skill), { path: ["part"] })
  .refine(
    (c) => c.part === 0 || c.correct == null || c.correct <= PART_QUESTIONS[c.skill][c.part - 1],
    { path: ["correct"] },
  )
  .refine((c) => c.correct == null || isScoredByCount(c.skill), { path: ["correct"] })
  .refine((c) => c.band == null || !isScoredByCount(c.skill), { path: ["band"] });

/** PUT — save one cell (tick, score, note). */
export async function PUT(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const parsed = cellSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError("invalid", 400);
  const c = parsed.data;
  try {
    const { data, error } = await db()
      .from("ielts_test_checklist")
      .upsert(
        {
          user_id: user.id,
          set_id: c.setId,
          test_id: c.testId,
          skill: c.skill,
          part: c.part,
          done: c.part === 0 ? false : c.done,
          correct: c.part === 0 ? null : c.correct,
          band: c.part === 0 ? null : c.band,
          note: c.note.trim(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,set_id,test_id,skill,part" },
      )
      .select(SELECT)
      .single();
    if (error) throw error;
    return NextResponse.json({ entry: toEntry(data as Row) });
  } catch (e) {
    return dbErrorResponse("checklist save", e);
  }
}
