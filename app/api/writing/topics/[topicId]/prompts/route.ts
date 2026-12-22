import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ topicId: string }> },
) {
  const { topicId } = await params;
  try {
    const supabase = supabaseForUserData();
    const { data, error } = await supabase
      .from("writing_prompts")
      .select("id,topic_id,task,prompt_text,image_url,sort_order,created_at")
      .eq("topic_id", topicId)
      .order("task", { ascending: true })
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (error) throw error;
    return NextResponse.json(data ?? []);
  } catch (e) {
    console.error("writing prompts GET", e);
    return NextResponse.json({ error: "Failed to load prompts" }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ topicId: string }> },
) {
  const { topicId } = await params;
  // Writes use the service role: only signed-in users may add.
  if (!(await getAuthUser(req))) {
    return NextResponse.json({ error: "Sign in to add writing prompts." }, { status: 401 });
  }
  try {
    const body = await req.json();
    const task = body?.task === 2 ? 2 : 1;
    const promptText =
      typeof body?.promptText === "string" ? body.promptText.trim() : "";
    if (!promptText) {
      return NextResponse.json({ error: "promptText required" }, { status: 400 });
    }
    const imageUrl =
      typeof body?.imageUrl === "string" && body.imageUrl.trim()
        ? body.imageUrl.trim()
        : null;
    const sortOrder =
      typeof body?.sortOrder === "number" ? body.sortOrder : 0;

    const supabase = supabaseForUserData();
    const { data, error } = await supabase
      .from("writing_prompts")
      .insert({
        topic_id: topicId,
        task,
        prompt_text: promptText,
        image_url: imageUrl,
        sort_order: sortOrder,
      })
      .select("id,topic_id,task,prompt_text,image_url,sort_order,created_at")
      .single();
    if (error) throw error;
    return NextResponse.json(data);
  } catch (e) {
    console.error("writing prompts POST", e);
    const hint =
      !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
        ? " (hint: set SUPABASE_SERVICE_ROLE_KEY or allow insert via RLS)"
        : "";
    return NextResponse.json(
      { error: `Failed to add prompt${hint}` },
      { status: 500 },
    );
  }
}
