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

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function resolveTask1ImageForFeedback(
  imageUrl: string | null,
): Promise<string | null> {
  if (!imageUrl) return null;
  if (imageUrl.startsWith(CHART_SPEC_PREFIX)) {
    const spec = parseChartSpecUrl(imageUrl);
    if (!spec) return null;
    return svgToDataUrl(renderTask1ChartSvg(spec));
  }
  // The AI feedback API needs a URL it can fetch, or a data: URL. A root-relative
  // path (an image served from /public) is only reachable on this origin — OpenAI's
  // servers can't fetch it (and never can in local dev), so inline it as a data URL.
  if (imageUrl.startsWith("/") && typeof window !== "undefined") {
    try {
      const res = await fetch(imageUrl);
      return await blobToDataUrl(await res.blob());
    } catch {
      return `${window.location.origin}${imageUrl}`;
    }
  }
  return imageUrl;
}
