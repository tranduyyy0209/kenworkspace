import { NextResponse } from "next/server";
import { supabaseForUserData } from "@/lib/supabase-server";

const CACHE_SECONDS = 300;

let cachedCounts: { data: Record<string, number>; at: number } | null = null;

function getSupabase() {
  return supabaseForUserData();
}

/** GET /api/writing/prompt-counts — aggregated writing topic prompt counts. */
export async function GET() {
  try {
    const now = Date.now();
    if (cachedCounts && now - cachedCounts.at < CACHE_SECONDS * 1000) {
      return NextResponse.json(cachedCounts.data, {
        headers: {
          "Cache-Control": `public, max-age=${CACHE_SECONDS}, stale-while-revalidate=60`,
        },
      });
    }

    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("writing_prompts")
      .select("topic_id");
    if (error) throw error;

    const counts: Record<string, number> = {};
    for (const r of data ?? []) {
      const id = r.topic_id as string;
      counts[id] = (counts[id] ?? 0) + 1;
    }

    cachedCounts = { data: counts, at: now };
    return NextResponse.json(counts, {
      headers: {
        "Cache-Control": `public, max-age=${CACHE_SECONDS}, stale-while-revalidate=60`,
      },
    });
  } catch (e) {
    console.error("writing prompt-counts GET", e);
    return NextResponse.json({ error: "Failed to load counts" }, { status: 500 });
  }
}
