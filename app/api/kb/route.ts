import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import {
  isMissingKbTableError,
  KB_DATE_RE,
  KB_FULL_SELECT,
  KB_HTML_MAX,
  KB_MISSING_TABLE_MESSAGE,
  KB_SUMMARY_SELECT,
  KB_TITLE_MAX,
  mapKbDocument,
  mapKbSummary,
  type KbDocumentRow,
} from "@/lib/kb-documents";
import { kbIndexDocumentSafe } from "@/lib/kb-search-server";
import { sanitizeTiptapUserHtml } from "@/lib/sanitize-html-app";
import { supabaseForUserData } from "@/lib/supabase-server";

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = supabaseForUserData();
  const { data, error } = await db
    .from("kb_documents")
    .select(KB_SUMMARY_SELECT)
    .eq("user_id", user.id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(1000);
  if (error) {
    if (isMissingKbTableError(error)) {
      return NextResponse.json({ error: KB_MISSING_TABLE_MESSAGE, code: "missing_table" }, { status: 503 });
    }
    console.error("[kb] list", error);
    return NextResponse.json({ error: "Không tải được danh sách tài liệu." }, { status: 500 });
  }
  return NextResponse.json(((data ?? []) as KbDocumentRow[]).map(mapKbSummary));
}

const createSchema = z.object({
  title: z.string().trim().min(1).max(KB_TITLE_MAX),
  html: z.string().max(KB_HTML_MAX),
  policyDate: z.string().regex(KB_DATE_RE).nullable().optional(),
  sourceNote: z.string().trim().max(300).nullable().optional(),
});

export const maxDuration = 60;

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = createSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Thiếu tên tài liệu hoặc dữ liệu không hợp lệ." }, { status: 400 });
  }
  const { title, html, policyDate, sourceNote } = parsed.data;

  const db = supabaseForUserData();
  // New documents go to the bottom of the user's manual order.
  const last = await db
    .from("kb_documents")
    .select("sort_order")
    .eq("user_id", user.id)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const nextOrder = ((last.data as { sort_order?: number } | null)?.sort_order ?? -1) + 1;

  const { data, error } = await db
    .from("kb_documents")
    .insert({
      sort_order: nextOrder,
      user_id: user.id,
      title,
      html: sanitizeTiptapUserHtml(html),
      policy_date: policyDate ?? null,
      source_note: sourceNote || null,
    })
    .select(KB_FULL_SELECT)
    .single();
  if (error || !data) {
    if (isMissingKbTableError(error)) {
      return NextResponse.json({ error: KB_MISSING_TABLE_MESSAGE, code: "missing_table" }, { status: 503 });
    }
    console.error("[kb] create", error);
    return NextResponse.json({ error: "Không lưu được tài liệu." }, { status: 500 });
  }
  const doc = mapKbDocument(data as KbDocumentRow);
  const indexWarning = await kbIndexDocumentSafe(db, {
    userId: user.id,
    docId: doc.id,
    title: doc.title,
    html: doc.html,
  });
  return NextResponse.json({ ...doc, indexWarning }, { status: 201 });
}
