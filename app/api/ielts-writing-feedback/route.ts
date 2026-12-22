import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import OpenAI from "openai";
import { createOpenAI } from "@/lib/openai-client";
import {
  buildWritingFeedbackRescorePrompt,
  buildWritingFeedbackSystemPrompt,
  buildWritingFeedbackUserText,
  essayPlainTextFromHtml,
  minWordsForWritingFeedback,
  parseWritingFeedbackJson,
  writingBandsLookUniformlyScored,
  writingFeedbackRequestSchema,
  writingFeedbackWordCount,
  type WritingFeedbackResult,
} from "@/lib/ielts-writing-feedback";

export const maxDuration = 60;

/** Stronger model reduces “everything is 6.0” clustering (mini is prone to that). */
function feedbackModel(): string {
  const candidates = [
    process.env.OPENAI_WRITING_FEEDBACK_MODEL?.trim(),
    process.env.OPENAI_VISION_MODEL?.trim(),
    process.env.OPENAI_MODEL?.trim(),
    "gpt-4o",
  ];
  for (const m of candidates) {
    if (m && !/audio|realtime/i.test(m)) return m;
  }
  return "gpt-4o";
}

/**
 * One call wrote the whole feedback (~11k characters) and took ~35-40 s, but
 * Netlify cuts a request at 30 s (502 "Could not load suggestions"). The
 * feedback is now written in 4 parts at the same time, so the wait is the
 * slowest part (~15 s). Only the scores part is required; a part that fails or
 * runs out of time is left empty.
 */
const FEEDBACK_PARTS: readonly (readonly string[])[] = [
  ["overall_band", "criteria", "next_steps"],
  ["edits", "vocabulary"],
  ["paragraph_feedback"],
  ["structure_guide", "improved_answer"],
];
/** Everything must be done before Netlify's 30 s limit. */
const FEEDBACK_DEADLINE_MS = 27_000;

async function requestFeedbackPart(
  openai: OpenAI,
  task: 1 | 2,
  locale: "en" | "vi",
  userContent: string | OpenAI.Chat.Completions.ChatCompletionContentPart[],
  keys: readonly string[],
  timeoutMs: number,
  extraSystem?: string,
): Promise<Record<string, unknown>> {
  if (timeoutMs < 2_000) throw new Error("no_time_left");
  const only = `Return ONLY a JSON object with these top-level keys: ${keys.join(", ")}. Leave out every other key: the other sections are written separately, at the same time.`;
  const system = [buildWritingFeedbackSystemPrompt(task, locale), extraSystem, only]
    .filter(Boolean)
    .join("\n\n");
  // The schema in the user message lists every section, so repeat the limit
  // there too (last), or the model writes the whole feedback anyway.
  const partNote = `\n\n---\nTHIS CALL: ${only} The schema above still applies to those keys.`;
  const content: string | OpenAI.Chat.Completions.ChatCompletionContentPart[] =
    typeof userContent === "string"
      ? userContent + partNote
      : [...userContent, { type: "text", text: partNote }];
  const response = await openai.chat.completions.create(
    {
      model: feedbackModel(),
      temperature: 0.35,
      messages: [
        { role: "system", content: system },
        { role: "user", content },
      ],
      response_format: { type: "json_object" },
      max_tokens: 3000,
    },
    { timeout: timeoutMs, maxRetries: 0 },
  );
  const choice = response.choices[0];
  const answer = choice?.message?.content?.trim();
  if (!answer) throw new Error("empty_response");
  if (choice.finish_reason === "length") throw new Error("response_truncated");
  const parsed = JSON.parse(answer) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of keys) if (k in parsed) out[k] = parsed[k];
  return out;
}

async function requestWritingFeedback(
  openai: OpenAI,
  task: 1 | 2,
  locale: "en" | "vi",
  userContent: string | OpenAI.Chat.Completions.ChatCompletionContentPart[],
  rescoreText: string,
): Promise<{ feedback: WritingFeedbackResult; bandsRescored: boolean }> {
  const started = Date.now();
  const remaining = () => FEEDBACK_DEADLINE_MS - (Date.now() - started);
  const settled = await Promise.allSettled(
    FEEDBACK_PARTS.map((keys) =>
      requestFeedbackPart(openai, task, locale, userContent, keys, remaining()),
    ),
  );
  const core = settled[0];
  if (core.status === "rejected") throw core.reason;

  // Scores first (required), then each other part only if it fits the shape.
  let merged: Record<string, unknown> = {
    edits: [],
    next_steps: [],
    improved_answer: "",
    paragraph_feedback: [],
    vocabulary: [],
    ...core.value,
  };
  let feedback = parseWritingFeedbackJson(JSON.stringify(merged));
  for (const part of settled.slice(1)) {
    if (part.status !== "fulfilled") {
      console.warn("ielts-writing-feedback part failed:", String(part.reason).slice(0, 200));
      continue;
    }
    const next = { ...merged, ...part.value };
    try {
      feedback = parseWritingFeedbackJson(JSON.stringify(next));
      merged = next;
    } catch {
      /* keep the feedback without this part */
    }
  }

  let bandsRescored = false;
  if (writingBandsLookUniformlyScored(feedback.criteria) && remaining() > 10_000) {
    try {
      const rescored = await requestFeedbackPart(
        openai,
        task,
        locale,
        `${rescoreText}\n\n---\nPrevious JSON (adjust bands only):\n${JSON.stringify({ overall_band: feedback.overall_band, criteria: feedback.criteria })}`,
        FEEDBACK_PARTS[0],
        remaining(),
        buildWritingFeedbackRescorePrompt(locale),
      );
      const next = parseWritingFeedbackJson(JSON.stringify({ ...merged, ...rescored }));
      if (!writingBandsLookUniformlyScored(next.criteria)) {
        feedback = next;
        bandsRescored = true;
      }
    } catch {
      /* keep the first scores */
    }
  }
  return { feedback, bandsRescored };
}

export async function POST(req: Request) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Grammar check unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = writingFeedbackRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { task, prompt, imageUrl, essayHtml, locale = "en" } = parsed.data;
  const essay = essayPlainTextFromHtml(essayHtml);
  const words = writingFeedbackWordCount(essayHtml);
  const minWords = minWordsForWritingFeedback(task);

  if (words < minWords) {
    return NextResponse.json(
      {
        error: "essay_too_short",
        wordCount: words,
        minWords,
      },
      { status: 400 },
    );
  }

  const openai = createOpenAI({ apiKey });
  const userText = buildWritingFeedbackUserText(task, prompt, essay);

  let userContent: string | OpenAI.Chat.Completions.ChatCompletionContentPart[] =
    userText;

  if (task === 1 && imageUrl) {
    userContent = [
      {
        type: "text",
        text: `${userText}\n\nThe chart/diagram for this task is attached. Base Task Achievement comments on what you see in the image.`,
      },
      {
        type: "image_url",
        image_url: { url: imageUrl, detail: "high" },
      },
    ];
  }

  try {
    const { feedback, bandsRescored } = await requestWritingFeedback(
      openai,
      task,
      locale,
      userContent,
      userText,
    );

    const uniformBands = writingBandsLookUniformlyScored(feedback.criteria);

    return NextResponse.json({
      task,
      wordCount: words,
      feedback,
      usedImage: task === 1 && Boolean(imageUrl),
      uniformBands,
      bandsRescored,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("ielts-writing-feedback", task, message);

    if (task === 1 && imageUrl && message.toLowerCase().includes("image")) {
      try {
        const { feedback } = await requestWritingFeedback(
          openai,
          task,
          locale,
          `${userText}\n\n(Image could not be loaded — judge Task Achievement from the prompt text only, and mention that visual accuracy could not be verified.)`,
          userText,
        );
        return NextResponse.json({
          task,
          wordCount: words,
          feedback,
          usedImage: false,
          imageFallback: true,
        });
      } catch {
        /* fall through */
      }
    }

    return NextResponse.json(
      {
        error: "Could not generate feedback. Try again.",
        ...(process.env.NODE_ENV !== "production" ? { detail: message } : {}),
      },
      { status: 500 },
    );
  }
}
