"use client";

import { memo } from "react";

type Props = {
  /** 0–1 */
  level: number;
  className?: string;
  barClassName?: string;
  /** Wide meter for the mic check screen. */
  large?: boolean;
};

/** Small bars showing the voice level. */
export const MicLevelBars = memo(function MicLevelBars({
  level,
  className = "",
  barClassName = "bg-current",
  large = false,
}: Props) {
  if (large) {
    // Centre bars react most, edges least: reads like a voice wave.
    const count = 15;
    const mid = (count - 1) / 2;
    return (
      <div
        className={`flex h-10 flex-1 items-center justify-center gap-1 ${className}`}
        aria-hidden
      >
        {Array.from({ length: count }, (_, i) => {
          const weight = 1 - (Math.abs(i - mid) / mid) * 0.6;
          const h = Math.min(100, 10 + level * 90 * weight);
          return (
            <div
              key={i}
              className={`w-1.5 rounded-full ${barClassName} transition-[height,opacity] duration-75`}
              style={{ height: `${h}%`, opacity: 0.3 + level * 0.7 }}
            />
          );
        })}
      </div>
    );
  }

  const indices = [0, 1, 2, 3, 4] as const;
  return (
    <div
      className={`flex h-7 w-[22px] shrink-0 items-end justify-center gap-0.5 ${className}`}
      aria-hidden
    >
      {indices.map((i) => {
        const bias = 0.35 + (i / indices.length) * 0.65;
        const h = Math.min(100, 12 + level * 88 * bias);
        return (
          <div
            key={i}
            className={`w-0.5 min-h-[3px] rounded-full ${barClassName} transition-[height,opacity] duration-75`}
            style={{
              height: `${h}%`,
              opacity: 0.35 + level * 0.65,
            }}
          />
        );
      })}
    </div>
  );
});
