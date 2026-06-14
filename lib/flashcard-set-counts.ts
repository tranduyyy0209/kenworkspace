import { supabaseServer } from "@/lib/supabase-server";

export type FlashcardSetCounts = {
  cardCount: number;
  activeCount: number;
};

type RpcRow = {
  set_id: string;
  card_count: number | string;
  active_count: number | string;
};

/** Prefer DB aggregate RPC; fall back to scanning rows if RPC not deployed yet. */
export async function loadFlashcardSetCounts(
  userId: string,
  setIds: string[],
): Promise<Map<string, FlashcardSetCounts>> {
  const out = new Map<string, FlashcardSetCounts>();
  for (const id of setIds) {
    out.set(id, { cardCount: 0, activeCount: 0 });
  }
  if (setIds.length === 0) return out;

  const { data: rpcData, error: rpcErr } = await supabaseServer.rpc(
    "flashcard_set_card_counts",
    { p_user_id: userId },
  );

  if (!rpcErr && Array.isArray(rpcData)) {
    for (const row of rpcData as RpcRow[]) {
      const sid = row.set_id as string;
      if (!out.has(sid)) continue;
      out.set(sid, {
        cardCount: Number(row.card_count) || 0,
        activeCount: Number(row.active_count) || 0,
      });
    }
    return out;
  }

  const { data: cardRows, error: cardErr } = await supabaseServer
    .from("flashcard_cards")
    .select("set_id,is_active")
    .eq("user_id", userId)
    .in("set_id", setIds);
  if (cardErr) throw cardErr;

  for (const row of cardRows ?? []) {
    const sid = row.set_id as string;
    const cur = out.get(sid);
    if (!cur) continue;
    cur.cardCount += 1;
    if (row.is_active === true) cur.activeCount += 1;
  }
  return out;
}
