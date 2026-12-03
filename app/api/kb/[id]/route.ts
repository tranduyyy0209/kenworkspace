import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import {
  KB_DATE_RE,
  KB_FULL_SELECT,
  KB_HTML_MAX,
  KB_TITLE_MAX,
  mapKbDocument,
  type KbDocumentRow,
} from "@/lib/kb-documents";
import { kbIndexDocumentSafe } from "@/lib/kb-search-server";
import { sanitizeTiptapUserHtml } from "@/lib/sanitize-html-app";
import { supabaseForUserData } from "@/lib/supabase-server";

type Ctx = { params: Promise<{ id: string }> };

export const maxDuration = 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request, ctx: Ctx) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const db = supabaseForUserData();
  const { data, error } = await db
    .from("kb_documents")
    .select(KB_FULL_SELECT)
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) {
    console.error("[kb] get", error);
    return NextResponse.json({ error: "Không tải được tài liệu." }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json(mapKbDocument(data as KbDocumentRow));
}

const patchSchema = z
  .object({
    title: z.string().trim().min(1).max(KB_TITLE_MAX).optional(),
    html: z.string().max(KB_HTML_MAX).optional(),
    policyDate: z.string().regex(KB_DATE_RE).nullable().optional(),
    sourceNote: z.string().trim().max(300).nullable().optional(),
    isPriority: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "Empty patch" });

export async function PATCH(req: Request, ctx: Ctx) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = patchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }
  const p = parsed.data;
  // Starring alone is not an edit of the document: keep "Sửa lần cuối" unchanged.
  const onlyStar = Object.keys(p).length === 1 && p.isPriority !== undefined;
  const update: Record<string, unknown> = onlyStar ? {} : { updated_at: new Date().toISOString() };
  if (p.isPriority !== undefined) update.is_priority = p.isPriority;
  if (p.title !== undefined) update.title = p.title;
  if (p.html !== undefined) update.html = sanitizeTiptapUserHtml(p.html);
  if (p.policyDate !== undefined) update.policy_date = p.policyDate;
  if (p.sourceNote !== undefined) update.source_note = p.sourceNote || null;

  const db = supabaseForUserData();
  const { data, error } = await db
    .from("kb_documents")
    .update(update)
    .eq("id", id)
    .eq("user_id", user.id)
    .select(KB_FULL_SELECT)
    .maybeSingle();
  if (error) {
    console.error("[kb] patch", error);
    return NextResponse.json({ error: "Không lưu được thay đổi." }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const doc = mapKbDocument(data as KbDocumentRow);
  const indexWarning =
    p.html !== undefined || p.title !== undefined
      ? await kbIndexDocumentSafe(db, { userId: user.id, docId: doc.id, title: doc.title, html: doc.html })
      : null;
  return NextResponse.json({ ...doc, indexWarning });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const db = supabaseForUserData();
  const { data, error } = await db
    .from("kb_documents")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) {
    console.error("[kb] delete", error);
    return NextResponse.json({ error: "Không xoá được tài liệu." }, { status: 500 });
  }
  if (!data?.length) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
