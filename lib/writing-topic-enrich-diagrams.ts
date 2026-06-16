import OpenAI from "openai";
import { classifyWritingTask1Type } from "@/lib/writing-hub-metadata";
import { generateTask1ChartImageUrl } from "@/lib/writing-task1-chart/generate-visual";
import type { Task1RenderableChartType } from "@/lib/writing-task1-chart/types";
import type { GeneratedWritingPrompt } from "@/lib/writing-topic-generate-api";

const RENDERABLE: Task1RenderableChartType[] = [
  "line",
  "bar",
  "pie",
  "table",
  "map",
  "process",
];

function resolveChartType(
  prompt: GeneratedWritingPrompt,
): Task1RenderableChartType {
  const hinted = prompt.chartType;
  if (hinted && RENDERABLE.includes(hinted as Task1RenderableChartType)) {
    return hinted as Task1RenderableChartType;
  }
  const detected = classifyWritingTask1Type(prompt.promptText);
  if (detected !== "mixed" && RENDERABLE.includes(detected as Task1RenderableChartType)) {
    return detected as Task1RenderableChartType;
  }
  return "line";
}

export async function enrichWritingPromptsWithDiagrams(
  openai: OpenAI,
  prompts: GeneratedWritingPrompt[],
  locale: "en" | "vi",
): Promise<GeneratedWritingPrompt[]> {
  const out: GeneratedWritingPrompt[] = [];

  for (const prompt of prompts) {
    if (prompt.task !== 1 || prompt.imageUrl) {
      out.push(prompt);
      continue;
    }

    try {
      const chartType = resolveChartType(prompt);
      const imageUrl = await generateTask1ChartImageUrl(
        openai,
        prompt.promptText,
        chartType,
        locale,
      );
      out.push({ ...prompt, imageUrl: imageUrl ?? null });
    } catch (e) {
      console.warn("enrichWritingPromptsWithDiagrams", e);
      out.push(prompt);
    }
  }

  return out;
}
