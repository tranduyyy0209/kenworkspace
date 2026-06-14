import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseForUserData } from "@/lib/supabase-server";

/** Single shared row — all Preply tool accounts see the same schedule. */
export const PREPLY_TIMELINE_SHARED_ID = "shared";

export type SharedPreplyTimelineRow = {
  phases: unknown;
  updatedAt: string | null;
};

export async function getSharedPreplyTimeline(
  db: SupabaseClient = supabaseForUserData(),
): Promise<SharedPreplyTimelineRow> {
  const { data, error } = await db
    .from("dolphin_preply_timeline")
    .select("phases, updated_at")
    .eq("id", PREPLY_TIMELINE_SHARED_ID)
    .maybeSingle();

  if (error) throw new Error(error.message);

  return {
    phases: data?.phases ?? null,
    updatedAt:
      typeof data?.updated_at === "string" ? data.updated_at : null,
  };
}

export async function upsertSharedPreplyTimeline(
  phases: unknown,
  db: SupabaseClient = supabaseForUserData(),
): Promise<string> {
  const now = new Date().toISOString();
  const { error } = await db.from("dolphin_preply_timeline").upsert(
    {
      id: PREPLY_TIMELINE_SHARED_ID,
      phases,
      updated_at: now,
    },
    { onConflict: "id" },
  );
  if (error) throw new Error(error.message);
  return now;
}
