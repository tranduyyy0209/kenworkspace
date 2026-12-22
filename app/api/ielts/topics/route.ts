import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { createClient } from "@supabase/supabase-js";
function getSupabase() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key)
        throw new Error("Missing Supabase env");
    return createClient(url, key);
}
export async function GET() {
    try {
        const supabase = getSupabase();
        const { data, error } = await supabase
            .from("ielts_topics")
            .select("id,name,is_public,created_at")
            .order("created_at", { ascending: false });
        if (error)
            throw error;
        const topics = (data ?? []).map((r) => ({
            id: r.id,
            name: r.name,
            isPublic: r.is_public !== false,
            createdAt: r.created_at,
        }));
        return NextResponse.json(topics);
    }
    catch (e) {
        console.error("ielts topics GET", e);
        return NextResponse.json({ error: "Failed to load topics" }, { status: 500 });
    }
}
export async function POST(req: Request) {
  // Changes shared data with server rights: signed-in users only.
  if (!(await getAuthUser(req))) {
    return NextResponse.json({ error: "Sign in to make this change." }, { status: 401 });
  }
    try {
        const body = await req.json();
        const name = typeof body?.name === "string" ? body.name.trim() || "New topic" : "New topic";
        const supabase = getSupabase();
        const { data, error } = await supabase
            .from("ielts_topics")
            .insert({ name, is_public: true })
            .select("id,name,is_public,created_at")
            .single();
        if (error)
            throw error;
        return NextResponse.json({
            id: data.id,
            name: data.name,
            isPublic: data.is_public !== false,
            createdAt: data.created_at,
        });
    }
    catch (e) {
        console.error("ielts topics POST", e);
        return NextResponse.json({ error: "Failed to create topic" }, { status: 500 });
    }
}
