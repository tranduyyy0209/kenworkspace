import { NextResponse } from "next/server";
import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { sanitizeTiptapUserHtml } from "@/lib/sanitize-html-app";

/**
 * One PDF page → clean HTML fragment.
 * Normal case: the page's text layer (PDFs exported by Claude etc.), AI only restores structure.
 * Fallback: a rendered page image when the page has no text layer (scanned PDF).
 */
export const maxDuration = 60;

const MAX_IMAGE_CHARS = 6_000_000; // ~4.5 MB base64 data URL

const bodySchema = z
  .object({
    text: z.string().max(40_000).optional(),
    image: z
      .string()
      .max(MAX_IMAGE_CHARS)
      .regex(/^data:image\/(jpeg|png|webp);base64,/)
      .optional(),
  })
  .refine((v) => Boolean(v.text?.trim() || v.image), { message: "text or image required" });

const RULES = `Rules:
- Keep the ORIGINAL language (usually Vietnamese, with full diacritics). Never translate, summarise, reword, drop or add information.
- Numbers, fees, limits, percentages, dates, codes and product names must stay EXACT.
- Restore structure: <h2>/<h3> for headings, <p>, <ul>/<ol>/<li>, <strong>/<em>, and <table><tr><th>/<td> for tabular data (no inline styles).
- Drop page chrome: page numbers, repeated headers/footers, watermarks.
- Output ONLY the HTML fragment. No <html>/<body>, no markdown fences, no commentary.`;

const TEXT_PROMPT = `You receive the raw text layer of one page of an internal banking policy / training document. Line breaks and spacing may be broken (columns, table cells split across lines). Rebuild it as clean semantic HTML.
${RULES}
- If the page has no real content, return an empty string.`;

const IMAGE_PROMPT = `You transcribe a scanned page of an internal banking policy / training document into clean semantic HTML.
${RULES}
- If a word or number is unreadable, write [không rõ] instead of guessing.
- If the page has no document text, return an empty string.`;

function stripFences(s: string): string {
  return s
    .trim()
    .replace(/^```(?:html)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
}

export async function POST(req: Request) {
  const auth = await requireOpenAiUser(req);
  if (auth instanceof NextResponse) return auth;

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dữ liệu trang không hợp lệ." }, { status: 400 });
  }
  const { text, image } = parsed.data;
  const useText = Boolean(text?.trim());

  const model = process.env.KB_OCR_MODEL?.trim() || "gpt-4.1-mini";

  try {
    const openai = createOpenAI({ apiKey });
    const res = await openai.chat.completions.create({
      model,
      temperature: 0,
      max_tokens: 8000,
      messages: useText
        ? [
            { role: "system", content: TEXT_PROMPT },
            { role: "user", content: text!.trim() },
          ]
        : [
            { role: "system", content: IMAGE_PROMPT },
            {
              role: "user",
              content: [{ type: "image_url", image_url: { url: image!, detail: "high" } }],
            },
          ],
    });
    const raw = res.choices[0]?.message?.content ?? "";
    const html = sanitizeTiptapUserHtml(stripFences(raw));
    const truncated = res.choices[0]?.finish_reason === "length";
    return NextResponse.json({ html, truncated });
  } catch (e) {
    console.error("[kb/convert]", e);
    return NextResponse.json({ error: "AI không xử lý được trang này, thử lại." }, { status: 502 });
  }
}
