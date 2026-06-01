import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";

export const runtime = "nodejs";

/** POST — draw one random card line and remove it from pool. */
export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = supabaseForUserData();
  const { data, error } = await db
    .from("dolphin_card_pool")
    .select("line")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) return NextResponse.json({ error: "Failed to draw" }, { status: 500 });

  const lines = (data ?? [])
    .map((r) => String((r as { line: unknown }).line ?? ""))
    .filter(Boolean);
  if (lines.length === 0) return NextResponse.json({ line: null, count: 0 });

  const picked = lines[Math.floor(Math.random() * lines.length)]!;

  const { error: delErr } = await db
    .from("dolphin_card_pool")
    .delete()
    .eq("user_id", user.id)
    .eq("line", picked);
  if (delErr) return NextResponse.json({ error: "Failed to remove drawn line" }, { status: 500 });

  const { count } = await db
    .from("dolphin_card_pool")
    .select("line", { count: "exact", head: true })
    .eq("user_id", user.id);

  return NextResponse.json({ line: picked, count: count ?? null });
}
