import { NextResponse } from "next/server";
import { z } from "zod";
import { db, dbErrorResponse, requireUser, apiError } from "@/lib/ielts-mistakes/db.server";
import { nextRedoState } from "@/lib/ielts-mistakes/schedule";
import {
  IELTS_MISTAKE_SELECT,
  mapIeltsMistakeRow,
  type IeltsMistakeRow,
} from "@/lib/ielts-mistakes/types";

export const runtime = "nodejs";

const bodySchema = z.union([z.object({ correct: z.boolean() }), z.object({ skip: z.literal(true) })]);

/** A skipped question comes back tomorrow (not counted as an attempt). */
const SKIP_DELAY_MS = 20 * 60 * 60 * 1000;

/** POST — record one redo attempt and move the question along its schedule; or skip it until tomorrow. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    return apiError("not_found", 404);
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return apiError("invalid", 400);
  }

  try {
    const { data: current, error: readErr } = await db()
      .from("ielts_mistakes")
      .select("redo_stage,redo_attempts,redo_due_at")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (readErr) throw readErr;
    if (!current) return apiError("not_found", 404);

    const now = new Date().toISOString();
    const update =
      "skip" in parsed.data
        ? { redo_due_at: new Date(Date.now() + SKIP_DELAY_MS).toISOString(), updated_at: now }
        : (() => {
            const correct = (parsed.data as { correct: boolean }).correct;
            const next = nextRedoState(current.redo_stage ?? 0, correct);
            return {
              redo_stage: next.stage,
              redo_due_at: next.dueAt,
              redo_attempts: (current.redo_attempts ?? 0) + 1,
              redo_last_correct: correct,
              redo_last_at: now,
              updated_at: now,
            };
          })();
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
    return dbErrorResponse("redo", e);
  }
}
