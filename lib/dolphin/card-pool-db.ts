import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseForUserData } from "@/lib/supabase-server";

export function normalizeCardPoolLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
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
  const uniq = new Set<string>();
  for (const raw of lines) {
    const line = normalizeCardPoolLine(raw);
    if (line) uniq.add(line);
  }
  const normalized = [...uniq];
  if (normalized.length === 0) return getCardPoolCount(db);

  const { error } = await db.from("dolphin_card_pool").upsert(
    normalized.map((line) => ({ line })),
    { onConflict: "line" },
  );
  if (error) throw new Error(error.message);
  return getCardPoolCount(db);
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
