import { normalizeUsername } from "@/lib/auth-credentials";
import type { SupabaseClient } from "@supabase/supabase-js";

const GUEST_PREFIX = "guest_";

export function isIeltsGuestUsername(raw: string): boolean {
  return normalizeUsername(raw).startsWith(GUEST_PREFIX);
}

/** Resolve auth_users row for public IELTS save; auto-provision guest_* accounts. */
export async function resolvePublicAuthor(
  db: SupabaseClient,
  rawUsername: string,
): Promise<{ id: string; username: string } | null> {
  const username = normalizeUsername(rawUsername);
  if (!username) return null;

  const { data: existing, error } = await db
    .from("auth_users")
    .select("id, username")
    .eq("username", username)
    .maybeSingle();
  if (error) throw error;
  if (existing) return existing;

  if (!isIeltsGuestUsername(username)) return null;

  const { data: created, error: insertErr } = await db
    .from("auth_users")
    .insert({ username, email: null, password_hash: null })
    .select("id, username")
    .single();
  if (insertErr) {
    // Two requests for a new guest at once: the other one created it first.
    if (insertErr.code === "23505") {
      const { data: again, error: againErr } = await db
        .from("auth_users")
        .select("id, username")
        .eq("username", username)
        .maybeSingle();
      if (againErr) throw againErr;
      if (again) return again;
    }
    throw insertErr;
  }
  return created;
}
