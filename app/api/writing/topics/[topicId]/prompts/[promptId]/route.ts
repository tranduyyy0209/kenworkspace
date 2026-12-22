import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";

export async function PATCH(
  req: Request,
  {
    params,
  }: { params: Promise<{ topicId: string; promptId: string }> },
) {
  // Changes shared data with server rights: signed-in users only.
  if (!(await getAuthUser(req))) {
    return NextResponse.json({ error: "Sign in to make this change." }, { status: 401 });
  }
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
    const supabase = supabaseForUserData();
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
  req: Request,
  {
    params,
  }: { params: Promise<{ topicId: string; promptId: string }> },
) {
  // Changes shared data with server rights: signed-in users only.
  if (!(await getAuthUser(req))) {
    return NextResponse.json({ error: "Sign in to make this change." }, { status: 401 });
  }
  const { topicId, promptId } = await params;
  try {
    const supabase = supabaseForUserData();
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
