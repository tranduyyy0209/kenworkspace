import { NextResponse } from "next/server";

/** Postgres 22P02 when cam:* id is sent to a uuid question_id column. */
export function camQuestionIdMigrationResponse(err: unknown): NextResponse | null {
  if (
    err &&
    typeof err === "object" &&
    "code" in err &&
    (err as { code: string }).code === "22P02"
  ) {
    return NextResponse.json(
      {
        error:
          "Supabase: run scripts/sql/ielts_practice_cam_question_ids.sql in the SQL editor (question_id must be text for cam:* ids).",
        code: "cam_question_id_migration",
      },
      { status: 503 },
    );
  }
  return null;
}
