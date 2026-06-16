import type { Task1ChartSpec } from "@/lib/writing-task1-chart/types";
import { parseTask1ChartSpec } from "@/lib/writing-task1-chart/types";
import { renderTask1ChartSvg } from "@/lib/writing-task1-chart/render-svg";

export const CHART_SPEC_PREFIX = "chartjson:";

export function encodeChartSpecUrl(spec: Task1ChartSpec): string {
  return `${CHART_SPEC_PREFIX}${JSON.stringify(spec)}`;
}

export function isChartSpecUrl(url: string | null | undefined): url is string {
  return typeof url === "string" && url.startsWith(CHART_SPEC_PREFIX);
}

export function parseChartSpecUrl(url: string): Task1ChartSpec | null {
  if (!isChartSpecUrl(url)) return null;
  try {
    return parseTask1ChartSpec(JSON.parse(url.slice(CHART_SPEC_PREFIX.length)));
  } catch {
    return null;
  }
}

export function svgToDataUrl(svg: string): string {
  const encoded =
    typeof btoa !== "undefined"
      ? btoa(unescape(encodeURIComponent(svg)))
      : Buffer.from(svg, "utf-8").toString("base64");
  return `data:image/svg+xml;base64,${encoded}`;
}

export function resolveTask1ImageForFeedback(
  imageUrl: string | null,
): string | null {
  if (!imageUrl) return null;
  if (isChartSpecUrl(imageUrl)) {
    const spec = parseChartSpecUrl(imageUrl);
    if (!spec) return null;
    return svgToDataUrl(renderTask1ChartSvg(spec));
  }
  return imageUrl;
}
