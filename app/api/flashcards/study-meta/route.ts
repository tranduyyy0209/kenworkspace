import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseServer } from "@/lib/supabase-server";

/** Lightweight meta for daily production progress (all active cards). */
export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { data, error } = await supabaseServer
      .from("flashcard_cards")
      .select("id")
      .eq("user_id", user.id)
      .eq("is_active", true);
    if (error) throw error;
    const activeCardIds = (data ?? []).map((r) => r.id as string);
    return NextResponse.json({ activeCardIds });
  } catch (e) {
    console.error("flashcards study-meta GET", e);
    return NextResponse.json(
      { error: "Failed to load study meta" },
      { status: 500 },
    );
  }
}
