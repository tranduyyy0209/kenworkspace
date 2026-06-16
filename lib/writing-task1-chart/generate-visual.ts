import OpenAI from "openai";
import { encodeChartSpecUrl } from "@/lib/writing-task1-chart/storage";
import type { Task1RenderableChartType } from "@/lib/writing-task1-chart/types";
import {
  buildTask1VisualSystemPrompt,
  buildTask1VisualUserPrompt,
  maxTokensForTask1Visual,
  parseTask1VisualResponse,
} from "@/lib/writing-task1-chart-api";

export function task1VisualModel(): string {
  return (
    process.env.OPENAI_WRITING_TASK1_VISUAL_MODEL ||
    process.env.OPENAI_MODEL ||
    "gpt-4o-mini"
  );
}

export async function generateTask1ChartImageUrl(
  openai: OpenAI,
  promptText: string,
  chartType: Task1RenderableChartType,
  locale: "en" | "vi" = "en",
): Promise<string | null> {
  const response = await openai.chat.completions.create({
    model: task1VisualModel(),
    temperature: 0.45,
    messages: [
      { role: "system", content: buildTask1VisualSystemPrompt() },
      {
        role: "user",
        content: buildTask1VisualUserPrompt(promptText, chartType, locale),
      },
    ],
    response_format: { type: "json_object" },
    max_tokens: maxTokensForTask1Visual(),
  });

  const raw = response.choices[0]?.message?.content?.trim();
  if (!raw) return null;

  const chartSpec = parseTask1VisualResponse(raw);
  if (!chartSpec) return null;

  return encodeChartSpecUrl(chartSpec);
}
