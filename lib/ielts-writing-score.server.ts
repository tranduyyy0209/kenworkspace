import "server-only";
import type OpenAI from "openai";
import {
  buildWritingFeedbackRescorePrompt,
  buildWritingFeedbackSystemPrompt,
  parseWritingFeedbackJson,
  writingBandsLookUniformlyScored,
  type WritingFeedbackResult,
} from "@/lib/ielts-writing-feedback";

/**
 * Not OPENAI_MODEL: on real essays (2026-12-26) gpt-4.1-mini put trivial slips first and
 * "corrected" right sentences; gpt-4.1 found the costly mistakes, and was faster.
 */
function feedbackModel(): string {
  const m = process.env.OPENAI_WRITING_FEEDBACK_MODEL?.trim();
  return m && !/audio|realtime/i.test(m) ? m : "gpt-4.1";
}

/**
 * Written in parts at the same time: Netlify cuts a request at 30 s, and one
 * call for everything is slower than its slowest part. The corrected essay may
 * fail or run out of time (left empty); the scores and the mistakes may not.
 */
const SCORES = ["criteria"] as const;
const FEEDBACK_PARTS: readonly (readonly string[])[] = [
  SCORES,
  ["scan", "main_issue", "fixes"],
  ["improved_answer"],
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

export async function requestWritingFeedback(
  openai: OpenAI,
  task: 1 | 2,
  locale: "en" | "vi",
  userContent: string | OpenAI.Chat.Completions.ChatCompletionContentPart[],
  rescoreText: string,
  essay: string,
): Promise<{ feedback: WritingFeedbackResult; bandsRescored: boolean }> {
  const started = Date.now();
  const remaining = () => FEEDBACK_DEADLINE_MS - (Date.now() - started);
  const [scores, mistakes, corrected] = await Promise.allSettled(
    FEEDBACK_PARTS.map((keys) =>
      requestFeedbackPart(openai, task, locale, userContent, keys, remaining()),
    ),
  );
  if (scores.status === "rejected") throw scores.reason;
  if (mistakes.status === "rejected") throw mistakes.reason;
  if (corrected.status === "rejected") {
    console.warn("ielts-writing-feedback part failed:", String(corrected.reason).slice(0, 200));
  }
  const merged: Record<string, unknown> = {
    ...scores.value,
    ...mistakes.value,
    improved_answer: "",
    ...(corrected.status === "fulfilled" ? corrected.value : {}),
  };
  let feedback = parseWritingFeedbackJson(JSON.stringify(merged), essay);

  let bandsRescored = false;
  if (writingBandsLookUniformlyScored(feedback.criteria) && remaining() > 10_000) {
    try {
      const rescored = await requestFeedbackPart(
        openai,
        task,
        locale,
        `${rescoreText}\n\n---\nPrevious JSON (adjust bands only):\n${JSON.stringify({ criteria: feedback.criteria })}`,
        SCORES,
        remaining(),
        buildWritingFeedbackRescorePrompt(locale),
      );
      const next = parseWritingFeedbackJson(JSON.stringify({ ...merged, ...rescored }), essay);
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
