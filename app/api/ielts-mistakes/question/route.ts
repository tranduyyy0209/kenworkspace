import { NextResponse } from "next/server";
import { requireUser, apiError } from "@/lib/ielts-mistakes/db.server";
import { optionNotesFor } from "@/lib/ielts-mistakes/option-notes";
import { buildRedoQuestion } from "@/lib/ielts-mistakes/question-context.server";

export const runtime = "nodejs";

/**
 * GET ?skill=reading&setId=cambridge-13&testId=test-1&q=9,10
 * The questions of one mistake, ready to be answered again.
 */
export async function GET(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;

  const url = new URL(req.url);
  const skill = url.searchParams.get("skill");
  const setId = url.searchParams.get("setId") ?? "";
  const testId = url.searchParams.get("testId") ?? "";
  const qs = (url.searchParams.get("q") ?? "")
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 40)
    .slice(0, 10);

  if (
    (skill !== "reading" && skill !== "listening") ||
    !/^cambridge-\d{1,2}$/.test(setId) ||
    !/^test-\d$/.test(testId) ||
    qs.length === 0
  ) {
    return apiError("question_missing_info", 400);
  }

  try {
    const built = (
      await Promise.all(qs.map((q) => buildRedoQuestion(skill, setId, testId, q)))
    ).filter((q) => q != null);
    // Both halves of a choose-TWO pair are the same question: ask it once.
    const seen = new Set<string>();
    const questions = built.filter((q) => {
      const key = `${q.questionText}|${JSON.stringify(q.expected)}`;
      if (!q.questionText || !seen.has(key)) {
        seen.add(key);
        return true;
      }
      return false;
    });
    if (questions.length === 0) {
      return apiError("no_answer_key", 404);
    }
    return NextResponse.json({
      questions: questions.map((q) => ({ ...q, optionNotes: optionNotesFor(q) })),
    });
  } catch (e) {
    console.error("[ielts-mistakes] question", e);
    return apiError("question_load_failed", 500);
  }
}
