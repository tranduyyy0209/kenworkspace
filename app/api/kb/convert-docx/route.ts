import { NextResponse } from "next/server";
import mammoth from "mammoth";
import { getAuthUser } from "@/lib/get-auth-user";
import { KB_HTML_MAX } from "@/lib/kb-documents";
import { sanitizeTiptapUserHtml } from "@/lib/sanitize-html-app";

/** Word (.docx) → HTML via mammoth. Deterministic, no AI. */
export const maxDuration = 30;

const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart/form-data" }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof Blob)) {
    return NextResponse.json({ error: "Thiếu file." }, { status: 400 });
  }
  const name = (file as Blob & { name?: string }).name ?? "";
  if (!/\.docx$/i.test(name)) {
    return NextResponse.json({ error: "Chỉ nhận file .docx (Word)." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File quá lớn (tối đa 5 MB)." }, { status: 413 });
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await mammoth.convertToHtml({ buffer });
    let html = sanitizeTiptapUserHtml(result.value);
    let imagesDropped = false;
    if (html.length > KB_HTML_MAX) {
      // Embedded images are inlined as base64; drop them if the document gets too large.
      html = html.replace(/<img\b[^>]*>/gi, "");
      imagesDropped = true;
    }
    if (html.length > KB_HTML_MAX) {
      return NextResponse.json({ error: "Tài liệu quá dài để lưu." }, { status: 413 });
    }
    return NextResponse.json({ html, imagesDropped });
  } catch (e) {
    console.error("[kb/convert-docx]", e);
    return NextResponse.json({ error: "Không đọc được file Word này." }, { status: 422 });
  }
}
