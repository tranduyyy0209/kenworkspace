import { NextResponse } from "next/server";
import OpenAI from "openai";
import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";
import { requireOpenAiUser } from "@/lib/require-openai-user";

export const maxDuration = 60;

/**
 * "Get ideas" for one IELTS Writing prompt — prompt-specific brainstorming
 * (not generic templates). Task 2: stance, arguments with examples, vocab.
 * Task 1: overview + key features read from the chart image.
 */

const bodySchema = z.object({
  task: z.union([z.literal(1), z.literal(2)]),
  prompt: z.string().min(10).max(8000),
  imageUrl: z
    .string()
    .max(800_000)
    .refine((v) => v.startsWith("data:image/") || /^https?:\/\//i.test(v))
    .nullable()
    .optional(),
  locale: z.enum(["en", "vi"]).default("vi"),
});

function ideasModel(): string {
  for (const m of [
    process.env.OPENAI_WRITING_FEEDBACK_MODEL?.trim(),
    process.env.OPENAI_VISION_MODEL?.trim(),
    "gpt-4o",
  ]) {
    if (m && !/audio|realtime/i.test(m)) return m;
  }
  return "gpt-4o";
}

function systemPrompt(task: 1 | 2, locale: "en" | "vi"): string {
  const lang =
    locale === "vi"
      ? "Language: fields mustAnswer, stance, explain, rebuttal, meaning, paragraphPlan and pitfall in natural Vietnamese. Fields thesis, point, example, overview, feature, data and vocabulary phrase in English (things the student may reuse in the essay)."
      : "Write everything in English.";
  if (task === 2) {
    return `You are an IELTS Writing Task 2 coach helping a band 6–7 student who is stuck for ideas on THIS exact prompt. Be concrete and specific to the topic — never generic essay templates.

Return ONLY JSON:
{
  "essayType": "opinion | discussion | advantages_disadvantages | problem_solution | two_part",
  "mustAnswer": ["each part of the question the essay must address, 1 short line each"],
  "stance": "a clear, easy-to-defend position for this prompt, 1 sentence",
  "thesis": "one model thesis sentence in English for that position",
  "arguments": [
    {"point": "main idea (topic sentence idea)", "explain": "why/how, 1–2 lines", "example": "a specific, realistic example (country, group, situation, statistic-style)"}
  ],
  "otherSide": {"point": "the strongest opposing idea", "rebuttal": "how to concede/answer it, 1 line"},
  "vocabulary": [{"phrase": "topic-specific collocation in English", "meaning": "short meaning/use"}],
  "pitfall": "the most common way students go off-topic or misread THIS prompt"
}
Give 3 arguments and 6–8 vocabulary items. ${lang}`;
  }
  return `You are an IELTS Writing Task 1 coach helping a band 6–7 student plan a report for THIS exact chart/diagram. Read the attached image carefully; use real labels and numbers from it. If no image is attached, rely on the prompt text and say figures must be checked.

Return ONLY JSON:
{
  "visualType": "line graph | bar chart | pie chart | table | process | map | mixed",
  "overview": ["2 main overall trends/comparisons that belong in the overview (no numbers)"],
  "keyFeatures": [{"feature": "a key feature to report", "data": "the exact figures/labels from the chart that support it"}],
  "paragraphPlan": ["Body 1: which items/period to group together", "Body 2: ..."],
  "vocabulary": [{"phrase": "useful phrase for this chart type/data in English", "meaning": "short meaning/use"}],
  "pitfall": "the most common mistake on THIS chart (e.g. listing every number, wrong tense, missing overview)"
}
Give 4–6 key features and 6–8 vocabulary items. ${lang}`;
}

export async function POST(req: Request) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Missing API key" }, { status: 503 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const { task, prompt, imageUrl, locale } = parsed.data;

  const text = `Task ${task} prompt:\n${prompt}`;
  const userContent: string | OpenAI.Chat.Completions.ChatCompletionContentPart[] =
    task === 1 && imageUrl
      ? [
          { type: "text", text: `${text}\n\nThe chart/diagram is attached.` },
          { type: "image_url", image_url: { url: imageUrl, detail: "high" } },
        ]
      : text;

  const openai = createOpenAI({ apiKey });
  const run = (content: typeof userContent) =>
    openai.chat.completions.create({
      model: ideasModel(),
      temperature: 0.5,
      max_tokens: 1800,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt(task, locale) },
        { role: "user", content },
      ],
    });

  try {
    let response;
    try {
      response = await run(userContent);
    } catch (err) {
      // Image could not be fetched/decoded — retry from the prompt text only.
      if (typeof userContent === "string") throw err;
      response = await run(`${text}\n\n(No image available.)`);
    }
    const raw = response.choices[0]?.message?.content?.trim();
    if (!raw) throw new Error("empty_response");
    const ideas = JSON.parse(raw) as Record<string, unknown>;
    return NextResponse.json({ task, ideas, usedImage: task === 1 && Boolean(imageUrl) });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("ielts-writing-ideas", task, message);
    const noCredits = /credits|quota|billing/i.test(message);
    return NextResponse.json(
      {
        error: noCredits
          ? "OpenAI account is out of credits."
          : "Could not generate ideas. Try again.",
      },
      { status: noCredits ? 402 : 500 },
    );
  }
}
