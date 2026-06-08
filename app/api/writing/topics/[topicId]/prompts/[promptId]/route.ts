import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Missing Supabase env");
  return createClient(url, key);
}

export async function PATCH(
  req: Request,
  {
    params,
  }: { params: Promise<{ topicId: string; promptId: string }> },
) {
  const { topicId, promptId } = await params;
  try {
    const body = await req.json();
    const updates: Record<string, unknown> = {};
    if (typeof body?.promptText === "string") {
      updates.prompt_text = body.promptText.trim();
    }
    if (body?.imageUrl === null || typeof body?.imageUrl === "string") {
      updates.image_url =
        typeof body.imageUrl === "string" && body.imageUrl.trim()
          ? body.imageUrl.trim()
          : null;
    }
    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "No updates" }, { status: 400 });
    }
    const supabase = getSupabase();
    const { error } = await supabase
      .from("writing_prompts")
      .update(updates)
      .eq("id", promptId)
      .eq("topic_id", topicId);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("writing prompt PATCH", e);
    return NextResponse.json({ error: "Failed to update prompt" }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  {
    params,
  }: { params: Promise<{ topicId: string; promptId: string }> },
) {
  const { topicId, promptId } = await params;
  try {
    const supabase = getSupabase();
    const { error } = await supabase
      .from("writing_prompts")
      .delete()
      .eq("id", promptId)
      .eq("topic_id", topicId);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("writing prompt DELETE", e);
    return NextResponse.json({ error: "Failed to delete prompt" }, { status: 500 });
  }
}
