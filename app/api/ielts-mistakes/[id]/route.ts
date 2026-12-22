import { NextResponse } from "next/server";
import { forgetSpellingSeed } from "@/lib/ielts-mistakes/spelling.server";
import { z } from "zod";
import {
  db,
  dbErrorResponse,
  mistakeFieldsSchema,
  mistakeLocationSchema,
  requireUser,
  apiError,
} from "@/lib/ielts-mistakes/db.server";
import { canRedoQuestions } from "@/lib/ielts-mistakes/answer-key.server";
import { REDO_DONE_STAGE, nextRedoState } from "@/lib/ielts-mistakes/schedule";
import {
  IELTS_MISTAKE_SELECT,
  mapIeltsMistakeRow,
  partForQuestion,
  type IeltsMistakeRow,
  type IeltsMistakeSkill,
} from "@/lib/ielts-mistakes/types";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

const idSchema = z.string().uuid();

const patchSchema = mistakeLocationSchema
  .partial()
  .extend(mistakeFieldsSchema.partial().shape);

/** PATCH — edit a mistake. Changing the test / questions re-checks whether it can be redone. */
export async function PATCH(req: Request, { params }: Ctx) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  forgetSpellingSeed(user.id);
  const { id } = await params;
  if (!idSchema.safeParse(id).success) {
    return apiError("not_found", 404);
  }

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return apiError("invalid", 400);
  }
  const input = parsed.data;

  try {
    const { data: current, error: readErr } = await db()
      .from("ielts_mistakes")
      .select(IELTS_MISTAKE_SELECT)
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (readErr) throw readErr;
    if (!current) return apiError("not_found", 404);
    const cur = mapIeltsMistakeRow(current as IeltsMistakeRow);

    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (input.category !== undefined) update.category = input.category;
    if (input.note !== undefined) update.note = input.note.trim();
    if (input.fix !== undefined) update.fix = input.fix.trim();
    if (input.userAnswer !== undefined) update.user_answer = input.userAnswer.trim();
    if (input.targetWord !== undefined) update.target_word = input.targetWord.trim();

    const locationChanged =
      input.skill !== undefined ||
      input.setId !== undefined ||
      input.testId !== undefined ||
      input.part !== undefined ||
      input.questionNumbers !== undefined;

    if (locationChanged) {
      const skill = (input.skill ?? cur.skill) as IeltsMistakeSkill;
      const setId = input.setId !== undefined ? input.setId : cur.setId;
      const testId = input.testId !== undefined ? input.testId : cur.testId;
      const questionNumbers =
        input.questionNumbers !== undefined
          ? [...new Set(input.questionNumbers)].sort((a, b) => a - b)
          : cur.questionNumbers;
      const part =
        input.part !== undefined
          ? input.part
          : questionNumbers[0]
            ? partForQuestion(skill, questionNumbers[0])
            : cur.part;
      Object.assign(update, {
        skill,
        set_id: setId,
        test_id: testId,
        part,
        question_numbers: questionNumbers,
      });

      const sameQuestion =
        skill === cur.skill &&
        setId === cur.setId &&
        testId === cur.testId &&
        questionNumbers.join(",") === cur.questionNumbers.join(",");
      if (!sameQuestion) {
        // A different question starts its redo schedule over.
        const redoable = canRedoQuestions(skill, setId, testId, questionNumbers);
        Object.assign(update, {
          redo_stage: 0,
          redo_due_at: redoable ? nextRedoState(0, false).dueAt : null,
          redo_last_correct: null,
        });
      } else if (cur.redoStage >= REDO_DONE_STAGE) {
        update.redo_due_at = null;
      }
    }

    const { data, error } = await db()
      .from("ielts_mistakes")
      .update(update)
      .eq("id", id)
      .eq("user_id", user.id)
      .select(IELTS_MISTAKE_SELECT)
      .single();
    if (error) throw error;
    return NextResponse.json({ mistake: mapIeltsMistakeRow(data as IeltsMistakeRow) });
  } catch (e) {
    return dbErrorResponse("PATCH", e);
  }
}

/** DELETE — remove a mistake. Its paraphrase cards stay (they are still useful). */
export async function DELETE(req: Request, { params }: Ctx) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const { id } = await params;
  if (!idSchema.safeParse(id).success) {
    return apiError("not_found", 404);
  }
  try {
    const { error } = await db()
      .from("ielts_mistakes")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    return dbErrorResponse("DELETE", e);
  }
}
