import { NextResponse } from "next/server";
import { z } from "zod";
import type OpenAI from "openai";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { createOpenAI } from "@/lib/openai-client";
import { essayPlainTextFromHtml, task1ImageUrlSchema } from "@/lib/ielts-writing-feedback";
import { task1DataCheckResultSchema } from "@/lib/writing-task1-data-check";

export const runtime = "nodejs";
export const maxDuration = 30;

const requestSchema = z.object({
  prompt: z.string().min(10).max(8000),
  imageUrl: task1ImageUrlSchema.nullable().optional(),
  essayHtml: z.string().max(120_000),
  locale: z.enum(["en", "vi"]).optional(),
});

const MODEL = process.env.IELTS_TASK1_CHECK_MODEL?.trim() || "gpt-4.1-mini";

const SYSTEM = `You check the DATA in an IELTS Writing Task 1 report against its chart / table / diagram.

List every factual claim in the report that can be checked against the visual: numbers, percentages, years, dates, units, categories, rankings ("the highest", "doubled"), trends ("rose", "fell") and comparisons.

For each claim:
- "quote": the exact words from the report (short, max ~15 words);
- "verdict": "ok" (matches the visual, allowing reasonable approximation like "about 40%" for 38%), "wrong" (contradicts the visual: wrong number, wrong year, wrong category, wrong trend, impossible value like "$99,0000", wrong unit), or "unclear" (cannot be read from the visual);
- "fix": for "wrong" only, what the visual actually shows (short); "" otherwise;
- "note": one short sentence; in the language requested.

Also list in "missing" up to 3 KEY features of the visual the report never mentions (the main trend, the highest / lowest, a striking change). Keep each under 20 words.

Do NOT judge grammar or style. Do NOT invent data you cannot see. Return ONLY JSON: {"items":[{"quote","verdict","fix","note"}],"missing":[string]}`;

function svgFromDataUrl(url: string): string {
  const comma = url.indexOf(",");
  const meta = url.slice(0, comma);
  const body = url.slice(comma + 1);
  try {
    return meta.includes(";base64") ? Buffer.from(body, "base64").toString("utf8") : decodeURIComponent(body);
  } catch {
    return "";
  }
}

/** POST — checks the numbers and facts in a Task 1 report against its visual. */
export async function POST(req: Request) {
  const user = await requireOpenAiUser(req);
  if (user instanceof NextResponse) return user;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "AI not configured" }, { status: 503 });

  const parsed = requestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { prompt, imageUrl, essayHtml, locale = "en" } = parsed.data;
  const essay = essayPlainTextFromHtml(essayHtml).trim();
  if (essay.split(/\s+/).length < 30) return NextResponse.json({ error: "essay_too_short" }, { status: 400 });

  const text = `Language for "note" and "missing": ${locale === "vi" ? "Vietnamese" : "English"}.

TASK PROMPT:
${prompt}

REPORT:
${essay}`;
  const content: OpenAI.Chat.Completions.ChatCompletionContentPart[] = [{ type: "text", text }];
  // Charts drawn by the app are SVG, which cannot be sent as an image: their
  // labels and values go in as text instead.
  if (imageUrl?.startsWith("data:image/svg")) {
    const svg = svgFromDataUrl(imageUrl);
    const labels = svg
      .replace(/<(style|defs)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 6000);
    if (labels) content[0] = { type: "text", text: `${text}\n\nCHART (text read from the drawn chart: titles, axis labels, legend, values):\n${labels}` };
  } else if (imageUrl) {
    content.push({ type: "image_url", image_url: { url: imageUrl, detail: "high" } });
  }

  try {
    const openai = createOpenAI({ apiKey });
    const res = await openai.chat.completions.create({
      model: MODEL,
      temperature: 0.1,
      max_tokens: 2000,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content },
      ],
    });
    const raw = res.choices[0]?.message?.content ?? "";
    const result = task1DataCheckResultSchema.safeParse(JSON.parse(raw));
    if (!result.success) return NextResponse.json({ error: "invalid_shape" }, { status: 502 });
    return NextResponse.json({ ...result.data, usedImage: content.length > 1 || Boolean(imageUrl?.startsWith("data:image/svg")) });
  } catch (e) {
    console.error("task1-data-check", e);
    return NextResponse.json({ error: "check_failed" }, { status: 500 });
  }
}
