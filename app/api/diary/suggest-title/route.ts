import { NextResponse } from "next/server";
import { openAiAccessDeniedResponse, userHasOpenAiAccess } from "@/lib/openai-feature-access";
import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";
import {
  buildDiaryTitledEntry,
  clampDiaryTitleTheme,
} from "@/lib/diary-note-utils";
import { getAuthUser } from "@/lib/get-auth-user";
import { diaryHtmlToCheckText } from "@/lib/diary-check-text";

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MODEL = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";

const DIARY_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const bodySchema = z.object({
  text: z.string().min(1).max(12000),
  diaryDate: z.string().regex(DIARY_DATE_RE),
  locale: z.enum(["en", "vi"]).optional(),
});

const responseSchema = z.object({
  theme: z.string().min(1).max(40),
});

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!userHasOpenAiAccess(user.username)) return openAiAccessDeniedResponse();

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "Title suggestion unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const plain = body.text.includes("<")
    ? diaryHtmlToCheckText(body.text)
    : body.text.trim();
  if (plain.split(/\s+/).filter(Boolean).length < 8) {
    return NextResponse.json(
      { error: "Write a bit more before suggesting a title." },
      { status: 400 },
    );
  }

  const locale = body.locale === "vi" ? "vi" : "en";
  const diaryDate = body.diaryDate.trim();

  const prompt = `Read this personal diary entry. Pick a TWO-WORD English label for the main mood/topic — like a notebook tab, not an essay title.

Diary:
"""
${plain.slice(0, 6000)}
"""

Respond with ONLY valid JSON:
{ "theme": "TwoWords" }

Rules:
- EXACTLY two words (e.g. "Health Struggle", "IELTS Grind", "Lazy Sunday").
- Plain, human, slightly informal — NOT polished marketing or AI headline voice.
- BAD (too long / AI): "Struggles with Health and IELTS Progress", "Navigating Daily Challenges".
- GOOD: "Health Struggle", "Eye Strain", "Speaking Practice".
- No date, no weekday, no year, no dash, no punctuation at the end.`;

  try {
    const resp = await openai.chat.completions.create({
      model: MODEL,
      messages: [
        {
          role: "system",
          content:
            "You output only valid JSON with a two-word diary label. Sound human, not like ChatGPT titles.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.25,
      max_tokens: 40,
    });

    const raw = resp.choices[0]?.message?.content?.trim() ?? "{}";
    const json = raw.replace(/^```(?:json)?\n?/i, "").replace(/\n?```$/i, "");
    const parsed = responseSchema.parse(JSON.parse(json));
    const theme = clampDiaryTitleTheme(parsed.theme, 2);
    if (!theme) {
      return NextResponse.json({ error: "Empty theme" }, { status: 500 });
    }

    const title = buildDiaryTitledEntry(diaryDate, theme, locale);
    return NextResponse.json({ title, theme });
  } catch (e) {
    console.error("diary suggest-title", e);
    return NextResponse.json({ error: "Could not suggest title" }, { status: 500 });
  }
}
