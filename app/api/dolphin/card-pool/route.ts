import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  addCardPoolLines,
  clearCardPool,
  getCardPoolCount,
  normalizeCardPoolLine,
} from "@/lib/dolphin/card-pool-db";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";

const addSchema = z.object({
  lines: z.array(z.string().trim().min(1)).min(1).max(500),
});

async function requirePreplyUser(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!userHasPreplyFeatureAccess(user.username)) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { user };
}

/** GET — shared card pool count. */
export async function GET(req: NextRequest) {
  const auth = await requirePreplyUser(req);
  if (auth.error) return auth.error;

  try {
    const count = await getCardPoolCount();
    return NextResponse.json({ count });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Failed to load pool";
    return NextResponse.json({ error: detail }, { status: 500 });
  }
}

/** POST — add lines to shared card pool. */
export async function POST(req: NextRequest) {
  const auth = await requirePreplyUser(req);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = addSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });

  const lines = parsed.data.lines
    .map(normalizeCardPoolLine)
    .filter(Boolean);
  if (lines.length === 0) return NextResponse.json({ added: 0 });

  try {
    const count = await addCardPoolLines(lines);
    return NextResponse.json({ added: lines.length, count });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Failed to save pool";
    return NextResponse.json({ error: detail }, { status: 500 });
  }
}

/** DELETE — clear shared card pool. */
export async function DELETE(req: NextRequest) {
  const auth = await requirePreplyUser(req);
  if (auth.error) return auth.error;

  try {
    await clearCardPool();
    return NextResponse.json({ ok: true, count: 0 });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Failed to clear pool";
    return NextResponse.json({ error: detail }, { status: 500 });
  }
}
