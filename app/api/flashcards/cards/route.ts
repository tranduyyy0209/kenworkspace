import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseServer } from "@/lib/supabase-server";

/** GET — all vocabulary cards for the user (for global practice). */
export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { data: setRows, error: setErr } = await supabaseServer
      .from("flashcard_sets")
      .select("id,name")
      .eq("user_id", user.id);
    if (setErr) throw setErr;

    const setNameById = new Map(
      (setRows ?? []).map((r) => [r.id as string, r.name as string]),
    );
    const setIds = [...setNameById.keys()];
    if (setIds.length === 0) {
      return NextResponse.json({ cards: [] });
    }

    const { data: cardRows, error: cardErr } = await supabaseServer
      .from("flashcard_cards")
      .select(
        "id,set_id,word,definition,example,part_of_speech,ipa,is_active,created_at",
      )
      .eq("user_id", user.id)
      .in("set_id", setIds)
      .order("is_active", { ascending: false })
      .order("created_at", { ascending: false });

    if (cardErr) throw cardErr;

    const cards = (cardRows ?? []).map((r) => ({
      id: r.id as string,
      setId: r.set_id as string,
      setName: setNameById.get(r.set_id as string) ?? "",
      word: (r.word as string).trim(),
      definition: (r.definition as string) ?? "",
      example: (r.example as string) ?? "",
      partOfSpeech: (r.part_of_speech as string) ?? "other",
      ipa: (r.ipa as string)?.trim() || undefined,
      isActive: r.is_active === true,
      createdAt: r.created_at as string,
    }));

    return NextResponse.json({ cards });
  } catch (e) {
    console.error("[flashcards/cards GET]", e);
    return NextResponse.json({ error: "Failed to load cards" }, { status: 500 });
  }
}
