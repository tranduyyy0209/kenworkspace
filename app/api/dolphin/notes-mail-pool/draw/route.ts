import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { drawNotesMailPoolLine } from "@/lib/dolphin/notes-mail-pool-db";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";

const bodySchema = z.object({ provider: z.enum(["gmail", "hotmail"]) });

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!userHasPreplyFeatureAccess(user.username)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  try {
    const result = await drawNotesMailPoolLine(parsed.data.provider);
    return NextResponse.json(result);
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Failed to draw";
    return NextResponse.json({ error: detail }, { status: 500 });
  }
}
