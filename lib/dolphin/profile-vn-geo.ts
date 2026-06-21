import { randInt } from "@/lib/dolphin/human-random";
import {
  forcedDolphinProfileTimezone,
} from "@/lib/dolphin/profile-timezone";
import type { DolphinGeolocation, DolphinManualField } from "@/lib/dolphin/types";

/** Vietnam uses one civil timezone; vary city coordinates per profile. */
const VN_REGIONS: {
  timezone: string;
  latMin: number;
  latMax: number;
  lngMin: number;
  lngMax: number;
}[] = [
  {
    timezone: "Asia/Ho_Chi_Minh",
    latMin: 20.95,
    latMax: 21.12,
    lngMin: 105.72,
    lngMax: 105.92,
  },
  {
    timezone: "Asia/Ho_Chi_Minh",
    latMin: 10.65,
    latMax: 10.92,
    lngMin: 106.55,
    lngMax: 106.82,
  },
  {
    timezone: "Asia/Ho_Chi_Minh",
    latMin: 15.95,
    latMax: 16.12,
    lngMin: 108.12,
    lngMax: 108.28,
  },
  {
    timezone: "Asia/Ho_Chi_Minh",
    latMin: 12.15,
    latMax: 12.32,
    lngMin: 109.08,
    lngMax: 109.24,
  },
  {
    timezone: "Asia/Ho_Chi_Minh",
    latMin: 16.0,
    latMax: 16.18,
    lngMin: 107.95,
    lngMax: 108.12,
  },
];

const REGION_BY_TZ = new Map(
  VN_REGIONS.map((r) => [r.timezone, r] as const),
);

function randomCoord(min: number, max: number): number {
  return Math.round((min + Math.random() * (max - min)) * 10_000) / 10_000;
}

function pickRegion() {
  const forcedTz = forcedDolphinProfileTimezone();
  if (forcedTz) {
    const match = REGION_BY_TZ.get(forcedTz);
    if (match) return match;
    if (/asia\/ho_chi_minh|asia\/saigon|asia\/bangkok/i.test(forcedTz)) {
      return { ...VN_REGIONS[0]!, timezone: forcedTz };
    }
  }
  return VN_REGIONS[randInt(0, VN_REGIONS.length - 1)]!;
}

/** Random Vietnam timezone + matching lat/lng for new Dolphin profiles. */
export function randomVnProfileGeo(): {
  timezone: DolphinManualField<string>;
  geolocation: DolphinGeolocation;
} {
  const region = pickRegion();
  return {
    timezone: { mode: "manual", value: region.timezone },
    geolocation: {
      mode: "manual",
      latitude: randomCoord(region.latMin, region.latMax),
      longitude: randomCoord(region.lngMin, region.lngMax),
      accuracy: randInt(12, 220),
    },
  };
}
