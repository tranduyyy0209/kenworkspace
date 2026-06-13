import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseForUserData } from "@/lib/supabase-server";

export function normalizeCardPoolLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export type BankCardRow = {
  line: string;
  displayName: string;
  isUsed: boolean;
  createdAt: string;
};

function mapBankCardRow(raw: Record<string, unknown>): BankCardRow | null {
  const line = String(raw.line ?? "").trim();
  if (!line) return null;
  return {
    line,
    displayName: String(raw.display_name ?? ""),
    isUsed: Boolean(raw.is_used),
    createdAt: String(raw.created_at ?? ""),
  };
}

export async function listBankCards(
  limit = 200,
  db: SupabaseClient = supabaseForUserData(),
): Promise<BankCardRow[]> {
  const { data, error } = await db
    .from("dolphin_card_pool")
    .select("line, display_name, is_used, created_at")
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((r) => mapBankCardRow(r as Record<string, unknown>))
    .filter((r): r is BankCardRow => r !== null);
}

export async function updateBankCard(
  line: string,
  patch: { displayName?: string; isUsed?: boolean },
  db: SupabaseClient = supabaseForUserData(),
): Promise<BankCardRow | null> {
  const normalized = normalizeCardPoolLine(line);
  if (!normalized) return null;
  const body: Record<string, unknown> = {};
  if (patch.displayName !== undefined) body.display_name = patch.displayName.trim();
  if (patch.isUsed !== undefined) body.is_used = patch.isUsed;
  if (Object.keys(body).length === 0) return null;

  const { data, error } = await db
    .from("dolphin_card_pool")
    .update(body)
    .eq("line", normalized)
    .select("line, display_name, is_used, created_at")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return mapBankCardRow(data as Record<string, unknown>);
}

export async function addBankCards(
  entries: { line: string; displayName?: string }[],
  db: SupabaseClient = supabaseForUserData(),
): Promise<number> {
  const byLine = new Map<string, { line: string; display_name: string }>();
  for (const raw of entries) {
    const line = normalizeCardPoolLine(raw.line);
    if (!line) continue;
    byLine.set(line, {
      line,
      display_name: (raw.displayName ?? "").trim(),
    });
  }
  const rows = [...byLine.values()];
  if (rows.length === 0) return getCardPoolCount(db);

  const { error } = await db.from("dolphin_card_pool").upsert(rows, {
    onConflict: "line",
  });
  if (error) throw new Error(error.message);
  return getCardPoolCount(db);
}

export async function getCardPoolCount(
  db: SupabaseClient = supabaseForUserData(),
): Promise<number> {
  const { count, error } = await db
    .from("dolphin_card_pool")
    .select("line", { count: "exact", head: true });
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function listCardPoolLines(
  limit = 200,
  db: SupabaseClient = supabaseForUserData(),
): Promise<string[]> {
  const { data, error } = await db
    .from("dolphin_card_pool")
    .select("line")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((r) => String((r as { line: unknown }).line ?? ""))
    .filter(Boolean);
}

export async function clearCardPool(
  db: SupabaseClient = supabaseForUserData(),
): Promise<void> {
  const { error } = await db.from("dolphin_card_pool").delete();
  if (error) throw new Error(error.message);
}

export async function addCardPoolLines(
  lines: string[],
  db: SupabaseClient = supabaseForUserData(),
): Promise<number> {
  return addBankCards(
    lines.map((line) => ({ line })),
    db,
  );
}

export async function removeCardPoolLine(
  line: string,
  db: SupabaseClient = supabaseForUserData(),
): Promise<number> {
  const normalized = normalizeCardPoolLine(line);
  if (!normalized) return getCardPoolCount(db);

  const { error } = await db
    .from("dolphin_card_pool")
    .delete()
    .eq("line", normalized);
  if (error) throw new Error(error.message);
  return getCardPoolCount(db);
}

/** Pick one random line; card stays in pool until explicitly removed. */
export async function drawCardPoolLine(
  db: SupabaseClient = supabaseForUserData(),
): Promise<{ line: string | null; count: number }> {
  const { data, error } = await db
    .from("dolphin_card_pool")
    .select("line")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) throw new Error(error.message);

  const lines = (data ?? [])
    .map((r) => String((r as { line: unknown }).line ?? ""))
    .filter(Boolean);
  if (lines.length === 0) {
    return { line: null, count: 0 };
  }

  const picked = lines[Math.floor(Math.random() * lines.length)]!;
  return { line: picked, count: lines.length };
}
