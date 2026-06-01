import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";

export const runtime = "nodejs";

const addSchema = z.object({
  lines: z.array(z.string().trim().min(1)).min(1).max(500),
});

function normalizeLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/** GET — return pool count. */
export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = supabaseForUserData();
  const { count, error } = await db
    .from("dolphin_card_pool")
    .select("line", { count: "exact", head: true })
    .eq("user_id", user.id);
  if (error) return NextResponse.json({ error: "Failed to load pool" }, { status: 500 });
  return NextResponse.json({ count: count ?? 0 });
}

/** POST — add lines to pool. Body: { lines: string[] } */
export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = addSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });

  const uniq = new Set<string>();
  for (const raw of parsed.data.lines) {
    const line = normalizeLine(raw);
    if (!line) continue;
    uniq.add(line);
  }
  const lines = [...uniq];
  if (lines.length === 0) return NextResponse.json({ added: 0 });

  const db = supabaseForUserData();
  const { error } = await db.from("dolphin_card_pool").upsert(
    lines.map((line) => ({ user_id: user.id, line })),
    { onConflict: "user_id,line" },
  );
  if (error) return NextResponse.json({ error: "Failed to save pool" }, { status: 500 });

  const { count } = await db
    .from("dolphin_card_pool")
    .select("line", { count: "exact", head: true })
    .eq("user_id", user.id);
  return NextResponse.json({ added: lines.length, count: count ?? null });
}

/** DELETE — clear entire pool. */
export async function DELETE(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = supabaseForUserData();
  const { error } = await db.from("dolphin_card_pool").delete().eq("user_id", user.id);
  if (error) return NextResponse.json({ error: "Failed to clear pool" }, { status: 500 });
  return NextResponse.json({ ok: true, count: 0 });
}
