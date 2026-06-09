import { randInt } from "@/lib/dolphin/human-random";
import {
  DEFAULT_DOLPHIN_PROFILE_TIMEZONE,
  DOLPHIN_PROFILE_TIMEZONE_ENV,
} from "@/lib/dolphin/profile-timezone";
import type { DolphinGeolocation, DolphinManualField } from "@/lib/dolphin/types";

/** Continental US IANA zones — timezone and geolocation stay consistent per profile. */
const US_MAINLAND_REGIONS: {
  timezone: string;
  latMin: number;
  latMax: number;
  lngMin: number;
  lngMax: number;
}[] = [
  {
    timezone: "America/New_York",
    latMin: 25.5,
    latMax: 45.0,
    lngMin: -80.0,
    lngMax: -70.0,
  },
  {
    timezone: "America/Chicago",
    latMin: 29.0,
    latMax: 47.0,
    lngMin: -104.0,
    lngMax: -82.0,
  },
  {
    timezone: "America/Denver",
    latMin: 31.0,
    latMax: 49.0,
    lngMin: -114.0,
    lngMax: -102.0,
  },
  {
    timezone: "America/Los_Angeles",
    latMin: 32.5,
    latMax: 49.0,
    lngMin: -125.0,
    lngMax: -114.0,
  },
  {
    timezone: "America/Phoenix",
    latMin: 31.3,
    latMax: 37.0,
    lngMin: -114.8,
    lngMax: -109.0,
  },
];

const REGION_BY_TZ = new Map(
  US_MAINLAND_REGIONS.map((r) => [r.timezone, r] as const),
);

function randomCoord(min: number, max: number): number {
  return Math.round((min + Math.random() * (max - min)) * 10_000) / 10_000;
}

function pickRegion() {
  const forcedTz =
    typeof process !== "undefined"
      ? process.env[DOLPHIN_PROFILE_TIMEZONE_ENV]?.trim()
      : "";
  if (forcedTz) {
    const match = REGION_BY_TZ.get(forcedTz);
    if (match) return match;
    const fallback =
      REGION_BY_TZ.get(DEFAULT_DOLPHIN_PROFILE_TIMEZONE) ??
      US_MAINLAND_REGIONS[0]!;
    return { ...fallback, timezone: forcedTz };
  }
  return US_MAINLAND_REGIONS[
    randInt(0, US_MAINLAND_REGIONS.length - 1)
  ]!;
}

/** Random US mainland timezone + matching lat/lng for new Dolphin profiles. */
export function randomUsProfileGeo(): {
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
      accuracy: randInt(10, 200),
    },
  };
}
