import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";

export async function GET() {
  try {
    const supabase = supabaseForUserData();
    const { data, error } = await supabase
      .from("writing_topics")
      .select("id,name,is_public,created_at")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return NextResponse.json(data ?? []);
  } catch (e) {
    console.error("writing topics GET", e);
    return NextResponse.json({ error: "Failed to load topics" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  // Writes use the service role: only signed-in users may add.
  if (!(await getAuthUser(req))) {
    return NextResponse.json({ error: "Sign in to add writing topics." }, { status: 401 });
  }
  try {
    const body = await req.json();
    const name =
      typeof body?.name === "string" ? body.name.trim() || "New writing set" : "New writing set";
    const supabase = supabaseForUserData();
    const { data, error } = await supabase
      .from("writing_topics")
      .insert({ name })
      .select("id,name,is_public,created_at")
      .single();
    if (error) throw error;
    return NextResponse.json(data);
  } catch (e) {
    console.error("writing topics POST", e);
    const hint =
      !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
        ? " (hint: set SUPABASE_SERVICE_ROLE_KEY or allow insert via RLS)"
        : "";
    return NextResponse.json(
      { error: `Failed to create topic${hint}` },
      { status: 500 },
    );
  }
}
