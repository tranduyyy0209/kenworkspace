import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, dbErrorResponse, requireUser } from "@/lib/ielts-mistakes/db.server";
import { CHECKLIST_SELECT, toChecklistEntry, type ChecklistRow } from "@/lib/ielts-checklist/row.server";
import { loadSpeakingPartResult, recordSpeakingPart } from "@/lib/speaking-part-result.server";

export const runtime = "nodejs";

const partSchema = z.object({
  setId: z.string().regex(/^cambridge-(1\d|2[01])$/),
  testId: z.string().regex(/^test-[1-4]$/),
  part: z.enum(["1", "2", "3"]),
});

/** GET ?setId&testId&part — the answers of that part with their feedback. */
export async function GET(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const parsed = partSchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return apiError("invalid", 400);
  try {
    const { setId, testId, part } = parsed.data;
    const result = await loadSpeakingPartResult(setId, testId, part);
    return NextResponse.json(result ?? { questions: [], band: null });
  } catch (e) {
    return dbErrorResponse("speaking part result", e);
  }
}

/** POST — answers of this part were just scored: tick it in Progress with its band. */
export async function POST(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const parsed = partSchema
    .extend({ finished: z.boolean() })
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError("invalid", 400);
  try {
    const saved = await recordSpeakingPart(user.id, parsed.data, CHECKLIST_SELECT);
    return NextResponse.json(
      saved
        ? { entry: toChecklistEntry(saved.row as ChecklistRow), scored: saved.scored, total: saved.total }
        : { entry: null },
    );
  } catch (e) {
    return dbErrorResponse("speaking part save", e);
  }
}
