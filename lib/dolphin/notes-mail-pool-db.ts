import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeProfileNotesContent } from "@/lib/dolphin/parse-profile-login-creds";
import { supabaseForUserData } from "@/lib/supabase-server";
import type { NotesMailProvider } from "@/lib/dolphin/types";

export function normalizeNotesMailPoolLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/** All string forms that might match a row in the pool for the same account line. */
export function notesMailPoolLineCandidates(raw: string): string[] {
  const seen = new Set<string>();
  const add = (s: string) => {
    const trimmed = s.trim();
    if (!trimmed) return;
    seen.add(trimmed);
    const normalized = normalizeNotesMailPoolLine(trimmed);
    if (normalized) seen.add(normalized);
    const canonical = normalizeProfileNotesContent(trimmed)?.pipeLine;
    if (canonical) seen.add(canonical);
  };
  add(raw);
  return [...seen];
}

export function notesMailPoolEmailFromLine(line: string): string | null {
  const creds = normalizeProfileNotesContent(line)?.creds;
  if (creds?.email) return creds.email.trim().toLowerCase();
  const first = line.split("|")[0]?.trim().toLowerCase();
  return first && first.includes("@") ? first : null;
}

export async function getNotesMailPoolCount(
  provider: NotesMailProvider,
  db: SupabaseClient = supabaseForUserData(),
): Promise<number> {
  const { count, error } = await db
    .from("dolphin_notes_mail_pool")
    .select("line", { count: "exact", head: true })
    .eq("provider", provider);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/**
 * Remove one line from shared pool. Tries exact/canonical forms, then email prefix.
 * Returns remaining count for provider.
 */
export async function removeNotesMailPoolLine(
  provider: NotesMailProvider,
  rawLine: string,
  db: SupabaseClient = supabaseForUserData(),
): Promise<number> {
  const candidates = notesMailPoolLineCandidates(rawLine);
  if (candidates.length === 0) return getNotesMailPoolCount(provider, db);

  for (const line of candidates) {
    const { data, error } = await db
      .from("dolphin_notes_mail_pool")
      .delete()
      .eq("provider", provider)
      .eq("line", line)
      .select("line");
    if (error) throw new Error(error.message);
    if ((data ?? []).length > 0) {
      return getNotesMailPoolCount(provider, db);
    }
  }

  const email = notesMailPoolEmailFromLine(rawLine);
  if (email) {
    const { data: rows, error: findErr } = await db
      .from("dolphin_notes_mail_pool")
      .select("line")
      .eq("provider", provider)
      .ilike("line", `${email}|%`);
    if (findErr) throw new Error(findErr.message);
    const match = (rows ?? [])[0] as { line?: string } | undefined;
    if (match?.line) {
      const { error: delErr } = await db
        .from("dolphin_notes_mail_pool")
        .delete()
        .eq("provider", provider)
        .eq("line", match.line);
      if (delErr) throw new Error(delErr.message);
    }
  }

  return getNotesMailPoolCount(provider, db);
}

/** Clear shared mail pool for one provider (or all providers when omitted). */
export async function clearNotesMailPool(
  provider?: NotesMailProvider,
  db: SupabaseClient = supabaseForUserData(),
): Promise<void> {
  let q = db.from("dolphin_notes_mail_pool").delete().neq("line", "");
  if (provider) q = q.eq("provider", provider);
  const { error } = await q;
  if (error) throw new Error(error.message);
}

/**
 * Draw one random line from the shared pool and remove it immediately.
 */
export async function drawNotesMailPoolLine(
  provider: NotesMailProvider,
  db: SupabaseClient = supabaseForUserData(),
): Promise<{ line: string | null; count: number }> {
  const { data, error } = await db
    .from("dolphin_notes_mail_pool")
    .select("line")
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
  const count = await removeNotesMailPoolLine(provider, picked, db);
  return { line: picked, count };
}
