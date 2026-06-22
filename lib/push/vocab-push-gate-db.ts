import type { SupabaseClient } from "@supabase/supabase-js";
import { scheduleAfterVocabPass } from "@/lib/push/vocab-push-schedule";

export type VocabPushGateRow = {
  user_id: string;
  word_key: string;
  flashcard_id: string | null;
  word: string;
  definition: string;
  example: string;
  part_of_speech: string | null;
  ipa: string | null;
  source: "flashcard" | "ielts";
  retry_sent: boolean;
  first_pushed_at: string;
  updated_at: string;
};

export function isMissingVocabPushGateTable(err: unknown): boolean {
  const e = err as { code?: string; message?: string; details?: string; hint?: string };
  const code = String(e?.code ?? "").trim();
  const joined = [e?.message, e?.details, e?.hint]
    .filter((x): x is string => typeof x === "string")
    .join(" ")
    .toLowerCase();
  const mentionsTable = joined.includes("vocab_push_gate");
  if (!mentionsTable) return false;
  if (code === "42P01" || code === "PGRST205") return true;
  return (
    joined.includes("does not exist") ||
    joined.includes("schema cache") ||
    joined.includes("could not find") ||
    joined.includes("relation") ||
    joined.includes("undefined table")
  );
}

export function isMissingNextSendAtColumn(err: unknown): boolean {
  const joined = [err]
    .flatMap((e) => {
      const x = e as { message?: string; details?: string; hint?: string };
      return [x?.message, x?.details, x?.hint];
    })
    .filter((x): x is string => typeof x === "string")
    .join(" ")
    .toLowerCase();
  return joined.includes("next_send_at");
}

export async function fetchVocabPushGates(
  db: SupabaseClient,
  userIds: string[],
): Promise<Map<string, VocabPushGateRow>> {
  const map = new Map<string, VocabPushGateRow>();
  if (userIds.length === 0) return map;

  const chunkSize = 200;
  for (let i = 0; i < userIds.length; i += chunkSize) {
    const chunk = userIds.slice(i, i + chunkSize);
    const { data, error } = await db
      .from("vocab_push_gate")
      .select("*")
      .in("user_id", chunk);
    if (error) {
      if (isMissingVocabPushGateTable(error)) return map;
      throw error;
    }
    for (const row of data ?? []) {
      map.set(row.user_id as string, row as VocabPushGateRow);
    }
  }
  return map;
}

export async function fetchVocabNextSendAt(
  db: SupabaseClient,
  userIds: string[],
): Promise<Map<string, Date | null>> {
  const map = new Map<string, Date | null>();
  for (const id of userIds) map.set(id, null);
  if (userIds.length === 0) return map;

  const chunkSize = 200;
  for (let i = 0; i < userIds.length; i += chunkSize) {
    const chunk = userIds.slice(i, i + chunkSize);
    const { data, error } = await db
      .from("vocab_push_cursor")
      .select("user_id,next_send_at")
      .in("user_id", chunk);
    if (error) {
      if (isMissingNextSendAtColumn(error)) return map;
      if (isMissingVocabPushGateTable(error)) return map;
      throw error;
    }
    for (const row of data ?? []) {
      const raw = row.next_send_at as string | null | undefined;
      map.set(
        row.user_id as string,
        raw ? new Date(raw) : null,
      );
    }
  }
  return map;
}

export async function upsertVocabNextSendAt(
  db: SupabaseClient,
  userId: string,
  at: Date,
): Promise<void> {
  const iso = at.toISOString();
  const now = new Date().toISOString();
  const { data: existing, error: selErr } = await db
    .from("vocab_push_cursor")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (selErr && !isMissingNextSendAtColumn(selErr)) throw selErr;
  if (existing) {
    const { error } = await db
      .from("vocab_push_cursor")
      .update({ next_send_at: iso, updated_at: now })
      .eq("user_id", userId);
    if (error && !isMissingNextSendAtColumn(error)) throw error;
    return;
  }
  const { error: insErr } = await db.from("vocab_push_cursor").insert({
    user_id: userId,
    word_offset: 0,
    next_send_at: iso,
    updated_at: now,
  });
  if (insErr && !isMissingNextSendAtColumn(insErr)) throw insErr;
}

export async function clearVocabNextSendAt(
  db: SupabaseClient,
  userId: string,
): Promise<void> {
  const { error } = await db
    .from("vocab_push_cursor")
    .update({
      next_send_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);
  if (error && !isMissingNextSendAtColumn(error)) throw error;
}

export async function insertVocabPushGate(
  db: SupabaseClient,
  row: Omit<VocabPushGateRow, "retry_sent" | "first_pushed_at" | "updated_at"> & {
    retry_sent?: boolean;
    first_pushed_at?: string;
  },
): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await db.from("vocab_push_gate").upsert(
    {
      ...row,
      retry_sent: row.retry_sent ?? false,
      first_pushed_at: row.first_pushed_at ?? now,
      updated_at: now,
    },
    { onConflict: "user_id" },
  );
  if (error) throw error;
}

export async function markVocabGateRetrySent(
  db: SupabaseClient,
  userId: string,
): Promise<void> {
  const { error } = await db
    .from("vocab_push_gate")
    .update({
      retry_sent: true,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);
  if (error) throw error;
}

export async function deleteVocabPushGate(
  db: SupabaseClient,
  userId: string,
): Promise<void> {
  const { error } = await db.from("vocab_push_gate").delete().eq("user_id", userId);
  if (error) throw error;
}

/** Drop gates that block all future word pushes (unsubscribed user, ignored for days, etc.). */
export const STALE_VOCAB_GATE_MS = 36 * 60 * 60 * 1000;
const STUCK_AFTER_RETRY_MS = 6 * 60 * 60 * 1000;

export async function pruneStaleVocabPushGates(
  db: SupabaseClient,
  opts?: { subscribedUserIds?: ReadonlySet<string> },
): Promise<number> {
  const { data, error } = await db
    .from("vocab_push_gate")
    .select("user_id,first_pushed_at,retry_sent");
  if (error) {
    if (isMissingVocabPushGateTable(error)) return 0;
    throw error;
  }

  const now = Date.now();
  let pruned = 0;
  for (const row of data ?? []) {
    const userId = row.user_id as string;
    const pushedAt = new Date(row.first_pushed_at as string).getTime();
    const ageMs = now - pushedAt;
    const unsubscribed =
      opts?.subscribedUserIds != null && !opts.subscribedUserIds.has(userId);
    const stale = ageMs > STALE_VOCAB_GATE_MS;
    const stuckAfterRetry =
      row.retry_sent === true && ageMs > STUCK_AFTER_RETRY_MS;
    if (!unsubscribed && !stale && !stuckAfterRetry) continue;
    await deleteVocabPushGate(db, userId);
    pruned += 1;
  }
  return pruned;
}

export async function completeVocabPushGatePass(
  db: SupabaseClient,
  userId: string,
  bumpOffset: () => Promise<void>,
): Promise<void> {
  await deleteVocabPushGate(db, userId);
  await bumpOffset();
  await upsertVocabNextSendAt(db, userId, scheduleAfterVocabPass());
}
