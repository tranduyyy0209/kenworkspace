import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { extractDocumentText, preparePlainText, type ExtractedDocument } from "@/lib/study-kit-extract";
import { matchCvToJdWithOpenAI, rewriteCvForJdWithOpenAI } from "@/lib/cv-jd-match-openai";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_CV_FILE_BYTES = 8 * 1024 * 1024;
const ALLOWED_CV_EXTENSIONS = [".pdf", ".docx", ".txt"];

const jdSchema = z.string().trim().min(20, "JD_TOO_SHORT").max(20_000, "JD_TOO_LONG");
const cvTextSchema = z.string().trim().min(20, "CV_TOO_SHORT").max(120_000, "CV_TOO_LONG");

const EXTRACT_CLIENT_CODES = new Set(["UNSUPPORTED_TYPE", "EMPTY_TEXT", "PDF_NO_TEXT"]);

export async function POST(req: Request) {
  const user = await requireOpenAiUser(req);
  if (user instanceof NextResponse) return user;

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return NextResponse.json({ code: "SERVER_CONFIG" }, { status: 500 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ code: "BAD_FORM" }, { status: 400 });
  }

  const cvMode = form.get("cvMode");
  const jdRaw = form.get("jdText");
  const action = form.get("action") === "rewrite" ? "rewrite" : "match";
  if (cvMode !== "paste" && cvMode !== "file") {
    return NextResponse.json({ code: "BAD_FORM" }, { status: 400 });
  }
  const jdParsed = jdSchema.safeParse(typeof jdRaw === "string" ? jdRaw : "");
  if (!jdParsed.success) {
    return NextResponse.json({ code: jdParsed.error.issues[0]?.message ?? "JD_INVALID" }, { status: 400 });
  }

  let cv: ExtractedDocument;
  try {
    if (cvMode === "paste") {
      const cvRaw = form.get("cvText");
      const cvParsed = cvTextSchema.safeParse(typeof cvRaw === "string" ? cvRaw : "");
      if (!cvParsed.success) {
        return NextResponse.json({ code: cvParsed.error.issues[0]?.message ?? "CV_INVALID" }, { status: 400 });
      }
      cv = preparePlainText(cvParsed.data, "cv.txt");
    } else {
      const file = form.get("cvFile");
      if (!(file instanceof File)) {
        return NextResponse.json({ code: "CV_FILE_MISSING" }, { status: 400 });
      }
      if (file.size > MAX_CV_FILE_BYTES) {
        return NextResponse.json({ code: "CV_FILE_TOO_LARGE" }, { status: 400 });
      }
      const lowerName = file.name.toLowerCase();
      if (!ALLOWED_CV_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
        return NextResponse.json({ code: "UNSUPPORTED_TYPE" }, { status: 400 });
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      cv = await extractDocumentText(buffer, file.name, file.type);
    }
  } catch (e: unknown) {
    const code = e instanceof Error ? e.message : "EXTRACT_FAILED";
    if (EXTRACT_CLIENT_CODES.has(code)) {
      return NextResponse.json({ code }, { status: 400 });
    }
    console.error("cv-match extract_error", e);
    return NextResponse.json({ code: "EXTRACT_FAILED" }, { status: 400 });
  }

  const jd = preparePlainText(jdParsed.data, "jd.txt");

  try {
    const openai = new OpenAI({ apiKey });
    if (action === "rewrite") {
      const result = await rewriteCvForJdWithOpenAI(openai, cv.text, jd.text);
      return NextResponse.json({
        ...result,
        cvTruncated: cv.truncated,
        jdTruncated: jd.truncated,
      });
    }
    const result = await matchCvToJdWithOpenAI(openai, cv.text, jd.text);
    return NextResponse.json({
      ...result,
      cvTruncated: cv.truncated,
      jdTruncated: jd.truncated,
    });
  } catch (err) {
    console.error("cv-match openai_failed", err);
    return NextResponse.json({ code: "OPENAI_FAILED" }, { status: 500 });
  }
}
