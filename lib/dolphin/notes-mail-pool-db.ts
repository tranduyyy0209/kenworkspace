import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseForUserData } from "@/lib/supabase-server";
import type { NotesMailProvider } from "@/lib/dolphin/types";

export function normalizeNotesMailPoolLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export async function getNotesMailPoolCount(
  userId: string,
  provider: NotesMailProvider,
  db: SupabaseClient = supabaseForUserData(),
): Promise<number> {
  const { count, error } = await db
    .from("dolphin_notes_mail_pool")
    .select("line", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("provider", provider);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/** Remove one line from pool (exact or normalized match). Returns remaining count. */
export async function removeNotesMailPoolLine(
  userId: string,
  provider: NotesMailProvider,
  rawLine: string,
  db: SupabaseClient = supabaseForUserData(),
): Promise<number> {
  const line = normalizeNotesMailPoolLine(rawLine);
  if (!line) return getNotesMailPoolCount(userId, provider, db);

  const { error } = await db
    .from("dolphin_notes_mail_pool")
    .delete()
    .eq("user_id", userId)
    .eq("provider", provider)
    .eq("line", line);

  if (error) throw new Error(error.message);

  return getNotesMailPoolCount(userId, provider, db);
}

/** Delete all pool lines for one provider (or every provider when omitted). */
export async function clearNotesMailPool(
  userId: string,
  provider?: NotesMailProvider,
  db: SupabaseClient = supabaseForUserData(),
): Promise<void> {
  let q = db.from("dolphin_notes_mail_pool").delete().eq("user_id", userId);
  if (provider) q = q.eq("provider", provider);
  const { error } = await q;
  if (error) throw new Error(error.message);
}

/**
 * Draw one random line and remove it from the pool immediately (one-time use).
 */
export async function drawNotesMailPoolLine(
  userId: string,
  provider: NotesMailProvider,
  db: SupabaseClient = supabaseForUserData(),
): Promise<{ line: string | null; count: number }> {
  const { data, error } = await db
    .from("dolphin_notes_mail_pool")
    .select("line")
    .eq("user_id", userId)
    .eq("provider", provider)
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
  const count = await removeNotesMailPoolLine(userId, provider, picked, db);
  return { line: picked, count };
}
