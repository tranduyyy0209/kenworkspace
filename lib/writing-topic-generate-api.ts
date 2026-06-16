import { z } from "zod";
import {
  parseTask1ChartSpec,
  task1ChartSpecSchema,
} from "@/lib/writing-task1-chart/types";
import { encodeChartSpecUrl } from "@/lib/writing-task1-chart/storage";

export type GeneratedWritingPrompt = {
  task: 1 | 2;
  promptText: string;
  chartType?: string;
  imageUrl?: string | null;
};

export const writingTopicGenerateRequestSchema = z.object({
  action: z.literal("prompts"),
  topicName: z.string().min(1).max(200),
  locale: z.enum(["en", "vi"]).optional(),
});

export type WritingTopicGenerateRequest = z.infer<
  typeof writingTopicGenerateRequestSchema
>;

const generatedPromptSchema = z.object({
  task: z.union([z.literal(1), z.literal(2)]),
  promptText: z.string().min(10).max(2000),
  chartType: z
    .enum(["line", "bar", "pie", "table", "map", "process"])
    .optional(),
  chartSpec: task1ChartSpecSchema.optional(),
});

export function buildTopicGenerateSystemPrompt(): string {
  return `You generate IELTS Academic Writing practice prompts for custom topic decks.
Respond in JSON only. All prompt text must be in English.`;
}

export function buildTopicPromptsPrompt(
  topicName: string,
  locale: "en" | "vi",
): string {
  const langNote =
    locale === "vi"
      ? "Topic name may be Vietnamese — still write all prompts in English."
      : "";

  return `Topic deck: "${topicName}"
${langNote}

Generate IELTS Academic Writing practice prompts for this topic.

Return JSON:
{
  "prompts": [
    { "task": 1, "promptText": "...", "chartType": "map", "chartSpec": { "type": "map", ... } },
    { "task": 2, "promptText": "..." }
  ]
}

Counts (strict):
- Task 1: 4 prompts — one each of: line graph, bar chart, pie chart, table, map (before/after), process diagram (vary across the 4).
  Each prompt MUST include chartType and chartSpec matching the visual described.
  chartSpec must follow the type schema (realistic IELTS data, English labels).
  Format promptText: "The chart/graph/table/map/diagram below shows… Summarise…"
- Task 2: 4 essay prompts — varied question types (opinion, discussion, problem-solution, advantages/disadvantages).

Rules:
- Every prompt must clearly relate to "${topicName}".
- Task 1: include enough detail so a student knows what data to describe.
- Task 2: one clear question, 1–3 sentences max.
- Do NOT duplicate or near-duplicate prompts.
- task must be 1 or 2 (number, not string).`;
}

/** Web-augmented: search recent predicted IELTS Writing lists, then emit JSON prompts. */
export function buildTopicPredictedWebPrompt(
  topicName: string,
  locale: "en" | "vi",
): string {
  const langNote =
    locale === "vi"
      ? "Topic name may be Vietnamese — still write all prompts in English."
      : "";

  return `Search the web for the LATEST IELTS Academic Writing predicted questions and hot topics (2024–2026 exam seasons).
Prioritize recent prediction lists (IDP, British Council, major prep sites, recent exam recall threads) related to "${topicName}" and closely matching themes.

${langNote}

Use those predicted / recalled question styles as the primary source. Adapt them into original practice prompts (do not copy copyrighted text verbatim).

Then respond with JSON ONLY (no markdown):
{
  "prompts": [
    { "task": 1, "promptText": "...", "chartType": "map", "chartSpec": { "type": "map", ... } },
    { "task": 2, "promptText": "..." }
  ]
}

Counts (strict):
- Task 1: 4 prompts — mix line, bar, pie, table, map, process (cover at least 4 different chartType values).
  Each Task 1 item MUST include chartType and chartSpec with realistic IELTS data.
- Task 2: 4 essay prompts from predicted/discussion themes — varied question types.

Rules:
- Tie every prompt to "${topicName}" or a top predicted sub-theme from your web search.
- Prefer the most recent predicted wording patterns and subject matter you find online.
- Task 2: one clear question, 1–3 sentences max.
- task must be 1 or 2 (number).`;
}

export function extractJsonObject(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) return trimmed;
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) return fence[1].trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1);
  return null;
}

export function parseGeneratedPrompts(raw: string): GeneratedWritingPrompt[] | null {
  try {
    const jsonText = extractJsonObject(raw) ?? raw;
    const parsed = z
      .object({
        prompts: z.array(generatedPromptSchema).min(1).max(12),
      })
      .parse(JSON.parse(jsonText));
    return parsed.prompts.map((p) => {
      const task = p.task === 2 ? 2 : 1;
      let imageUrl: string | null = null;
      if (task === 1 && p.chartSpec) {
        const spec = parseTask1ChartSpec(p.chartSpec);
        if (spec) imageUrl = encodeChartSpecUrl(spec);
      }
      return {
        task,
        promptText: p.promptText.trim(),
        chartType: p.chartType,
        imageUrl,
      };
    });
  } catch {
    return null;
  }
}

export function maxTokensForWritingTopicGenerate(): number {
  return 5200;
}
