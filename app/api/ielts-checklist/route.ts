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
} from "@/lib/ielts-checklist/model";
import { CHECKLIST_SELECT, toChecklistEntry, type ChecklistRow } from "@/lib/ielts-checklist/row.server";

export const runtime = "nodejs";

/** GET — the user's ticks and scores. Finished parts are ticked by the app (POST; Speaking: ./speaking). */
export async function GET(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  try {
    const { data, error } = await db().from("ielts_test_checklist").select(CHECKLIST_SELECT).eq("user_id", user.id);
    if (error) throw error;
    return NextResponse.json({ entries: ((data ?? []) as ChecklistRow[]).map(toChecklistEntry) });
  } catch (e) {
    return dbErrorResponse("checklist list", e);
  }
}

const cellFields = z.object({
  setId: z.string().regex(/^cambridge-(1\d|2[01])$/),
  testId: z.string().regex(/^test-[1-4]$/),
  skill: z.enum(CHECKLIST_SKILLS),
  part: z.number().int().min(0).max(4),
  done: z.boolean(),
  correct: z.number().int().min(0).max(14).nullable(),
  band: z.number().min(0).max(9).multipleOf(0.5).nullable(),
  note: z.string().max(500),
});

const cellSchema = cellFields
  .refine((c) => c.part <= partCount(c.skill), { path: ["part"] })
  .refine(
    (c) => c.part === 0 || c.correct == null || c.correct <= PART_QUESTIONS[c.skill][c.part - 1],
    { path: ["correct"] },
  )
  .refine((c) => c.correct == null || isScoredByCount(c.skill), { path: ["correct"] })
  .refine((c) => c.band == null || !isScoredByCount(c.skill), { path: ["band"] });

const scoresSchema = z
  .object({
    setId: cellFields.shape.setId,
    testId: cellFields.shape.testId,
    skill: z.enum(["reading", "listening", "writing"]),
    parts: z
      .array(
        z.object({
          part: z.number().int().min(1).max(4),
          correct: cellFields.shape.correct,
          band: cellFields.shape.band,
        }),
      )
      .min(1)
      .max(4),
  })
  .refine((c) => new Set(c.parts.map((p) => p.part)).size === c.parts.length, { path: ["parts"] })
  .refine(
    (c) =>
      c.parts.every(
        (p) =>
          p.part <= partCount(c.skill) &&
          (isScoredByCount(c.skill)
            ? p.band == null && p.correct != null && p.correct <= PART_QUESTIONS[c.skill][p.part - 1]
            : p.correct == null && p.band != null),
      ),
    { path: ["parts"] },
  );

/** POST — parts were just finished in a test: tick them with their score, keeping the notes. */
export async function POST(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const parsed = scoresSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError("invalid", 400);
  const { setId, testId, skill, parts } = parsed.data;
  try {
    const { data, error } = await db()
      .from("ielts_test_checklist")
      .upsert(
        parts.map((p) => ({
          user_id: user.id,
          set_id: setId,
          test_id: testId,
          skill,
          part: p.part,
          done: true,
          correct: p.correct,
          band: p.band,
          updated_at: new Date().toISOString(),
        })),
        { onConflict: "user_id,set_id,test_id,skill,part" },
      )
      .select(CHECKLIST_SELECT);
    if (error) throw error;
    return NextResponse.json({ entries: ((data ?? []) as ChecklistRow[]).map(toChecklistEntry) });
  } catch (e) {
    return dbErrorResponse("checklist scores", e);
  }
}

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
      .select(CHECKLIST_SELECT)
      .single();
    if (error) throw error;
    return NextResponse.json({ entry: toChecklistEntry(data as ChecklistRow) });
  } catch (e) {
    return dbErrorResponse("checklist save", e);
  }
}
