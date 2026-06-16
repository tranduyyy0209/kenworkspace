import { z } from "zod";
import type { Task1RenderableChartType } from "@/lib/writing-task1-chart/types";
import {
  parseTask1ChartSpec,
  task1ChartSpecSchema,
} from "@/lib/writing-task1-chart/types";

export const task1VisualRequestSchema = z.object({
  promptText: z.string().min(10).max(4000),
  chartType: z.enum(["line", "bar", "pie", "table", "map", "process"]),
  locale: z.enum(["en", "vi"]).optional(),
});

function chartTypeGuidance(type: Task1RenderableChartType): string {
  switch (type) {
    case "line":
      return `LINE GRAPH spec:
{ "type": "line", "title": "...", "xLabel": "Year", "yLabel": "Consumption", "unit": "grams", "categories": ["2000","2005","2010"], "series": [{ "name": "Fish and chips", "values": [100,120,90] }] }
- 4–8 categories on x-axis, 1–3 series, realistic IELTS numbers.`;
    case "bar":
      return `BAR CHART spec:
{ "type": "bar", "title": "...", "xLabel": "Country", "yLabel": "Percentage", "categories": ["A","B","C"], "series": [{ "name": "2010", "values": [30,45,25] }] }`;
    case "pie":
      return `PIE CHART spec:
{ "type": "pie", "title": "...", "segments": [{ "label": "Housing", "value": 35 }, { "label": "Food", "value": 25 }] }
- 3–6 segments, values sum to ~100.`;
    case "table":
      return `TABLE spec:
{ "type": "table", "title": "...", "headers": ["Country","2000","2010"], "rows": [["UK","45","52"],["USA","38","41"]] }
- 3–5 columns, 4–8 rows, realistic data matching the prompt.`;
    case "map":
      return `MAP (before/after) spec:
{ "type": "map", "title": "...", "yearBefore": "1990", "yearAfter": "2010", "legend": [{ "label": "Housing", "color": "#f97316" }, { "label": "Park", "color": "#22c55e" }], "areas": [{ "name": "North district", "before": "farmland", "after": "housing estate" }] }
- 3–6 areas, 2–4 legend items with hex colors.`;
    case "process":
      return `PROCESS DIAGRAM spec:
{ "type": "process", "title": "...", "steps": [{ "label": "Collection", "detail": "waste gathered" }, { "label": "Sorting" }] }
- 4–7 steps in order, short labels.`;
  }
}

export function buildTask1VisualSystemPrompt(): string {
  return `You create structured chart/diagram data for IELTS Academic Writing Task 1 visuals.
Respond in JSON only: { "chartSpec": { ... } }
The chartSpec must match the requested type exactly and align with the writing prompt text.
Use realistic exam-style data — not placeholder labels like "Category A".`;
}

export function buildTask1VisualUserPrompt(
  promptText: string,
  chartType: Task1RenderableChartType,
  locale: "en" | "vi",
): string {
  const langNote =
    locale === "vi"
      ? "Prompt may reference a Vietnamese topic — data labels still in English."
      : "";

  return `Writing prompt:
${promptText}

Chart type to render: ${chartType}
${langNote}

${chartTypeGuidance(chartType)}

Return JSON:
{
  "chartSpec": { ... }
}

Rules:
- chartSpec.type must be "${chartType}".
- Data must match what the prompt describes.
- Numbers must be internally consistent (bar/line series lengths = categories length).`;
}

export function parseTask1VisualResponse(raw: string) {
  try {
    const parsed = z.object({ chartSpec: task1ChartSpecSchema }).parse(JSON.parse(raw));
    return parseTask1ChartSpec(parsed.chartSpec);
  } catch {
    return null;
  }
}

export function maxTokensForTask1Visual(): number {
  return 1800;
}
