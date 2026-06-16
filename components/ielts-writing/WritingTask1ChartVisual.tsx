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

export function WritingTask1ChartVisual({
  imageUrl,
  alt = "",
  className = "relative aspect-video max-h-80 w-full overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-700",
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
