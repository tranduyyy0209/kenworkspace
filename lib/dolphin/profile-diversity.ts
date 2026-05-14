import { BROWSER_VERSIONS, PLATFORMS } from "@/lib/dolphin/constants";
import type {
  DolphinBrowserVersion,
  DolphinCanvas,
  DolphinPlatform,
  DolphinWebgl,
} from "@/lib/dolphin/types";

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

/** CPU counts Dolphin commonly accepts in bulk payloads. */
const CPU_OPTIONS = [4, 6, 8, 12, 16] as const;

/** RAM (GB) — keep pairings vaguely laptop-like when CPU is small. */
const MEMORY_OPTIONS = [4, 8, 16] as const;

export function randomDolphinBrowserVersion(): DolphinBrowserVersion {
  return pick(BROWSER_VERSIONS);
}

export function randomDolphinPlatform(): DolphinPlatform {
  return pick(PLATFORMS);
}

export function randomCpuMemoryPair(): { cpu: number; memory: number } {
  const cpu = pick(CPU_OPTIONS);
  const memCandidates =
    cpu <= 6
      ? MEMORY_OPTIONS.filter((m) => m <= 8)
      : [...MEMORY_OPTIONS];
  const memory = pick(memCandidates.length > 0 ? memCandidates : MEMORY_OPTIONS);
  return { cpu, memory };
}

/** Windows build label for API; omit for macOS / Linux. */
export function randomWindowsOsVersion(): "10" | "11" {
  return Math.random() < 0.5 ? "10" : "11";
}

export function diversifiedCanvasWebgl(): {
  canvas: DolphinCanvas;
  webgl: DolphinWebgl;
} {
  return {
    canvas: { mode: "noise" },
    webgl: { mode: "noise" },
  };
}

export function randomDoNotTrack(): boolean {
  return Math.random() < 0.35;
}
