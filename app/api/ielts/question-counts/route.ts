import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const CACHE_SECONDS = 300;

let cachedCounts: { data: Record<string, number>; at: number } | null = null;

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Missing Supabase env");
  return createClient(url, key);
}

/** GET /api/ielts/question-counts — aggregated topic counts with short cache. */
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
    const { data, error } = await supabase.from("ielts_questions").select("topic_id");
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
    console.error("ielts question-counts GET", e);
    return NextResponse.json({ error: "Failed to load counts" }, { status: 500 });
  }
}
