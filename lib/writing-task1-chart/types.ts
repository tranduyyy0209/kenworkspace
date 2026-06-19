import { z } from "zod";

export const TASK1_CHART_TYPES = [
  "line",
  "bar",
  "pie",
  "table",
  "map",
  "process",
] as const;

export type Task1RenderableChartType = (typeof TASK1_CHART_TYPES)[number];

export const TASK1_RENDERABLE_CHART_LABELS: Record<
  Task1RenderableChartType,
  string
> = {
  line: "Line Chart",
  bar: "Bar Chart",
  pie: "Pie Chart",
  table: "Table",
  map: "Map",
  process: "Process",
};

const lineBarSeriesSchema = z.object({
  name: z.string().min(1).max(60),
  values: z.array(z.number()),
});

export const lineChartSpecSchema = z.object({
  type: z.literal("line"),
  title: z.string().max(120).optional(),
  xLabel: z.string().min(1).max(80),
  yLabel: z.string().min(1).max(80),
  unit: z.string().max(30).optional(),
  categories: z.array(z.string().min(1).max(40)).min(2).max(12),
  series: z.array(lineBarSeriesSchema).min(1).max(4),
});

export const barChartSpecSchema = z.object({
  type: z.literal("bar"),
  title: z.string().max(120).optional(),
  xLabel: z.string().min(1).max(80),
  yLabel: z.string().min(1).max(80),
  unit: z.string().max(30).optional(),
  categories: z.array(z.string().min(1).max(40)).min(2).max(10),
  series: z.array(lineBarSeriesSchema).min(1).max(4),
});

export const pieChartSpecSchema = z.object({
  type: z.literal("pie"),
  title: z.string().max(120).optional(),
  segments: z
    .array(
      z.object({
        label: z.string().min(1).max(50),
        value: z.number().positive(),
      }),
    )
    .min(2)
    .max(8),
});

export const tableChartSpecSchema = z.object({
  type: z.literal("table"),
  title: z.string().max(120).optional(),
  headers: z.array(z.string().min(1).max(50)).min(2).max(6),
  rows: z.array(z.array(z.string().max(60))).min(2).max(10),
});

export const mapChartSpecSchema = z.object({
  type: z.literal("map"),
  title: z.string().max(120).optional(),
  yearBefore: z.string().min(4).max(20),
  yearAfter: z.string().min(4).max(20),
  legend: z
    .array(
      z.object({
        label: z.string().min(1).max(40),
        color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
      }),
    )
    .min(2)
    .max(6),
  areas: z
    .array(
      z.object({
        name: z.string().min(1).max(50),
        before: z.string().min(1).max(80),
        after: z.string().min(1).max(80),
      }),
    )
    .min(2)
    .max(8),
});

export const processChartSpecSchema = z.object({
  type: z.literal("process"),
  title: z.string().max(120).optional(),
  steps: z
    .array(
      z.object({
        label: z.string().min(1).max(60),
        detail: z.string().max(120).optional(),
      }),
    )
    .min(3)
    .max(8),
});

export const task1ChartSpecSchema = z.discriminatedUnion("type", [
  lineChartSpecSchema,
  barChartSpecSchema,
  pieChartSpecSchema,
  tableChartSpecSchema,
  mapChartSpecSchema,
  processChartSpecSchema,
]);

export type LineChartSpec = z.infer<typeof lineChartSpecSchema>;
export type BarChartSpec = z.infer<typeof barChartSpecSchema>;
export type PieChartSpec = z.infer<typeof pieChartSpecSchema>;
export type TableChartSpec = z.infer<typeof tableChartSpecSchema>;
export type MapChartSpec = z.infer<typeof mapChartSpecSchema>;
export type ProcessChartSpec = z.infer<typeof processChartSpecSchema>;
export type Task1ChartSpec = z.infer<typeof task1ChartSpecSchema>;

export function parseTask1ChartSpec(raw: unknown): Task1ChartSpec | null {
  const parsed = task1ChartSpecSchema.safeParse(raw);
  if (!parsed.success) return null;
  const spec = parsed.data;
  if (spec.type === "line" || spec.type === "bar") {
    const n = spec.categories.length;
    if (!spec.series.every((s) => s.values.length === n)) return null;
  }
  if (spec.type === "table") {
    const cols = spec.headers.length;
    if (!spec.rows.every((r) => r.length === cols)) return null;
  }
  return spec;
}
