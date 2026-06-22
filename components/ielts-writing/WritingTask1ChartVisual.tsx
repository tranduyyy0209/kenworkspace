"use client";

import Image from "next/image";
import { useMemo } from "react";
import { isChartSpecUrl, parseChartSpecUrl } from "@/lib/writing-task1-chart/storage";
import { renderTask1ChartSvg } from "@/lib/writing-task1-chart/render-svg";

type Props = {
  imageUrl: string | null;
  alt?: string;
  className?: string;
};

/** Task 1 chart / map panel — shared by practice split layout and tutor share view. */
export const WRITING_TASK1_CHART_PANEL_CLASS =
  "writing-task1-chart-visual relative min-h-[320px] w-full overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-950 sm:min-h-[400px] md:min-h-[480px] lg:min-h-[min(70vh,720px)]";

export function WritingTask1ChartVisual({
  imageUrl,
  alt = "",
  className = WRITING_TASK1_CHART_PANEL_CLASS,
}: Props) {
  const chartSpec = useMemo(
    () => (imageUrl && isChartSpecUrl(imageUrl) ? parseChartSpecUrl(imageUrl) : null),
    [imageUrl],
  );

  if (!imageUrl) return null;

  if (chartSpec) {
    const svg = renderTask1ChartSvg(chartSpec);
    return (
      <div
        className={className}
        dangerouslySetInnerHTML={{ __html: svg }}
        role="img"
        aria-label={alt || chartSpec.title || "Task 1 chart"}
      />
    );
  }

  return (
    <div className={className}>
      <Image src={imageUrl} alt={alt} fill className="object-contain" unoptimized />
    </div>
  );
}
