import { NextResponse } from "next/server";
import { forgetSpellingSeed } from "@/lib/ielts-mistakes/spelling.server";
import { z } from "zod";
import {
  cardFieldsSchema,
  db,
  dbErrorResponse,
  mistakeFieldsSchema,
  mistakeLocationSchema,
  requireUser,
  apiError, cardSelect } from "@/lib/ielts-mistakes/db.server";
import { canRedoQuestions } from "@/lib/ielts-mistakes/answer-key.server";
import { nextRedoState } from "@/lib/ielts-mistakes/schedule";
import {
  IELTS_MISTAKE_SELECT,
  formatMistakeWhere,
  mapIeltsMistakeRow,
  mapIeltsParaphraseCardRow,
  partForQuestion,
  type IeltsMistakeRow,
  type IeltsMistakeSkill,
  type IeltsParaphraseCardRow,
} from "@/lib/ielts-mistakes/types";

export const runtime = "nodejs";

/** GET — the user's whole mistake log and paraphrase cards. */
export async function GET(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;

  try {
    const [mistakesRes, cardsRes] = await Promise.all([
      db()
        .from("ielts_mistakes")
        .select(IELTS_MISTAKE_SELECT)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(2000),
      db()
        .from("ielts_paraphrase_cards")
        .select(await cardSelect())
        .eq("user_id", user.id)
        .order("created_at", { ascending: true })
        .limit(3000),
    ]);
    if (mistakesRes.error) throw mistakesRes.error;
    if (cardsRes.error) throw cardsRes.error;

    return NextResponse.json({
      mistakes: (mistakesRes.data ?? []).map((r) => mapIeltsMistakeRow(r as IeltsMistakeRow)),
      cards: (cardsRes.data ?? []).map((r) =>
        mapIeltsParaphraseCardRow(r as unknown as IeltsParaphraseCardRow),
      ),
    });
  } catch (e) {
    return dbErrorResponse("GET", e);
  }
}

const createSchema = mistakeLocationSchema.extend(mistakeFieldsSchema.shape).extend({
  // "review" = logged from the test review screen; "import" rows only come from /import.
  source: z.enum(["manual", "review"]).optional(),
  card: cardFieldsSchema.nullable().optional(),
});

/** POST — log one mistake (optionally with a paraphrase card). */
export async function POST(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  forgetSpellingSeed(user.id);

  const body = await req.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid", 400);
  }
  const input = parsed.data;
  const source = input.source ?? "manual";
  const skill = input.skill as IeltsMistakeSkill;
  const questionNumbers = [...new Set(input.questionNumbers ?? [])].sort((a, b) => a - b);
  const part = input.part ?? (questionNumbers[0] ? partForQuestion(skill, questionNumbers[0]) : null);
  const setId = input.setId ?? null;
  const testId = input.testId ?? null;

  // A fresh mistake is redone tomorrow (not now: right after the review it is still in memory).
  const redoDueAt = canRedoQuestions(skill, setId, testId, questionNumbers)
    ? nextRedoState(0, false).dueAt
    : null;

  try {
    const { data, error } = await db()
      .from("ielts_mistakes")
      .insert({
        user_id: user.id,
        skill,
        set_id: setId,
        test_id: testId,
        part,
        question_numbers: questionNumbers,
        category: input.category,
        note: input.note?.trim() ?? "",
        fix: input.fix?.trim() ?? "",
        user_answer: input.userAnswer?.trim() ?? "",
        target_word: input.targetWord?.trim() ?? "",
        redo_stage: 0,
        redo_due_at: redoDueAt,
        source,
      })
      .select(IELTS_MISTAKE_SELECT)
      .single();
    if (error) throw error;
    const mistake = mapIeltsMistakeRow(data as IeltsMistakeRow);

    let card = null;
    if (input.card?.front) {
      const { data: cardRow, error: cardErr } = await db()
        .from("ielts_paraphrase_cards")
        .insert({
          user_id: user.id,
          mistake_id: mistake.id,
          front: input.card.front.trim(),
          back: input.card.back?.trim() ?? "",
          context: (input.card.context?.trim() || formatMistakeWhere(mistake)).slice(0, 300),
        })
        .select(await cardSelect())
        .single();
      if (cardErr) throw cardErr;
      card = mapIeltsParaphraseCardRow(cardRow as unknown as IeltsParaphraseCardRow);
    }

    return NextResponse.json({ mistake, card });
  } catch (e) {
    return dbErrorResponse("POST", e);
  }
}
