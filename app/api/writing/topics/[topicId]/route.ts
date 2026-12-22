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
      .from("writing_topics")
      .select("id,name,is_public,created_at")
      .eq("id", topicId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(data);
  } catch (e) {
    console.error("writing topic GET", e);
    return NextResponse.json({ error: "Failed to load topic" }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ topicId: string }> },
) {
  // Changes shared data with server rights: signed-in users only.
  if (!(await getAuthUser(req))) {
    return NextResponse.json({ error: "Sign in to make this change." }, { status: 401 });
  }
  const { topicId } = await params;
  try {
    const body = await req.json();
    const updates: Record<string, unknown> = {};
    if (typeof body?.name === "string" && body.name.trim()) {
      updates.name = body.name.trim();
    }
    if (typeof body?.isPublic === "boolean") {
      updates.is_public = body.isPublic;
    }
    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "No updates" }, { status: 400 });
    }
    const supabase = supabaseForUserData();
    const { error } = await supabase
      .from("writing_topics")
      .update(updates)
      .eq("id", topicId);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("writing topic PATCH", e);
    return NextResponse.json({ error: "Failed to update topic" }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ topicId: string }> },
) {
  // Changes shared data with server rights: signed-in users only.
  if (!(await getAuthUser(req))) {
    return NextResponse.json({ error: "Sign in to make this change." }, { status: 401 });
  }
  const { topicId } = await params;
  try {
    const supabase = supabaseForUserData();
    const { error } = await supabase.from("writing_topics").delete().eq("id", topicId);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("writing topic DELETE", e);
    return NextResponse.json({ error: "Failed to delete topic" }, { status: 500 });
  }
}
