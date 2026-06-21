import { BROWSER_VERSIONS, PLATFORMS } from "@/lib/dolphin/constants";
import { randInt, randomChance } from "@/lib/dolphin/human-random";
import {
  type DolphinProfileGeoChoice,
  type DolphinProfileGeoRegion,
  resolveDolphinProfileGeoRegion,
} from "@/lib/dolphin/profile-timezone";
import { randomUsProfileGeo } from "@/lib/dolphin/profile-us-geo";
import { randomVnProfileGeo } from "@/lib/dolphin/profile-vn-geo";
import type {
  DolphinAutoField,
  DolphinBrowserVersion,
  DolphinCanvas,
  DolphinGeolocation,
  DolphinManualField,
  DolphinPlatform,
  DolphinWebgl,
  DolphinWebrtc,
} from "@/lib/dolphin/types";

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

/** CPU counts Dolphin commonly accepts in bulk payloads. */
const CPU_OPTIONS = [4, 6, 8, 12, 16] as const;

/** RAM (GB) — keep pairings vaguely laptop-like when CPU is small. */
const MEMORY_OPTIONS = [4, 8, 16] as const;

const ENGLISH_LOCALES = ["en", "en-US", "en-GB"] as const;
const VIETNAM_LOCALES = ["vi-VN", "vi", "en-US", "en"] as const;

export function randomDolphinBrowserVersion(): DolphinBrowserVersion {
  return pick(BROWSER_VERSIONS);
}

export function randomDolphinPlatform(): DolphinPlatform {
  return pick(PLATFORMS);
}

export type DolphinRandomProfileShape = {
  platform: DolphinPlatform;
  browserVersion: DolphinBrowserVersion;
  cpu: number;
  memory: number;
  canvas: DolphinCanvas;
  webgl: DolphinWebgl;
  webrtc: DolphinWebrtc;
  doNotTrack: boolean;
  osVersion?: string;
};

/** Random fingerprint fields for every profile (no Facebook / Linux lock). */
export function randomDolphinProfileShape(
  _profileName?: string,
): DolphinRandomProfileShape {
  void _profileName;
  const platform = randomDolphinPlatform();
  const browserVersion = randomDolphinBrowserVersion();
  const { cpu, memory } = randomCpuMemoryPair();
  const { canvas, webgl } = randomDolphinCanvasWebgl();
  const webrtc = randomDolphinWebrtc();
  const doNotTrack = randomDoNotTrack();
  const osVersion =
    platform === "windows" ? randomWindowsOsVersion() : undefined;
  return {
    platform,
    browserVersion,
    cpu,
    memory,
    canvas,
    webgl,
    webrtc,
    doNotTrack,
    ...(osVersion ? { osVersion } : {}),
  };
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

function randomNoisePair(): [number, number] {
  return [randInt(1, 8), randInt(1, 8)];
}

export function randomDolphinCanvas(): DolphinCanvas {
  if (randomChance(0.55, 0.75)) {
    return { mode: "noise", noise: randomNoisePair() };
  }
  return { mode: "real" };
}

export function randomDolphinWebgl(): DolphinWebgl {
  if (randomChance(0.55, 0.75)) {
    return { mode: "noise", noise: randomNoisePair() };
  }
  return { mode: "real" };
}

export function randomDolphinCanvasWebgl(): {
  canvas: DolphinCanvas;
  webgl: DolphinWebgl;
} {
  return {
    canvas: randomDolphinCanvas(),
    webgl: randomDolphinWebgl(),
  };
}

/** @deprecated Use randomDolphinCanvasWebgl */
export function diversifiedCanvasWebgl(): {
  canvas: DolphinCanvas;
  webgl: DolphinWebgl;
} {
  return randomDolphinCanvasWebgl();
}

export function randomDolphinWebrtc(): DolphinWebrtc {
  const roll = Math.random();
  if (roll < 0.55) return { mode: "altered", ipAddress: null };
  if (roll < 0.72) return { mode: "real" };
  if (roll < 0.84) return { mode: "udpDisabled" };
  if (roll < 0.94) return { mode: "off" };
  return { mode: "manual" };
}

export function randomDoNotTrack(): boolean {
  return randomChance(0.25, 0.45);
}

export function randomProfileTimezoneGeolocation(opts?: {
  geo?: DolphinProfileGeoChoice;
}): {
  timezone: DolphinManualField<string>;
  geolocation: DolphinGeolocation;
  region: DolphinProfileGeoRegion;
} {
  const region = resolveDolphinProfileGeoRegion(opts?.geo);
  const bundle =
    region === "vn" ? randomVnProfileGeo() : randomUsProfileGeo();
  return { ...bundle, region };
}

/** Random locale variant (manual) or auto — biased by profile geo region. */
export function randomProfileLocale(
  preferred?: string,
  geoRegion?: DolphinProfileGeoRegion,
): DolphinAutoField<string> | DolphinManualField<string> {
  if (randomChance(0.18, 0.35)) {
    return { mode: "auto", value: null };
  }
  if (geoRegion === "vn") {
    return { mode: "manual", value: pick(VIETNAM_LOCALES) };
  }
  const base = (preferred ?? "en").trim().toLowerCase();
  if (base.startsWith("en")) {
    return { mode: "manual", value: pick(ENGLISH_LOCALES) };
  }
  return { mode: "manual", value: preferred?.trim() || "en" };
}
