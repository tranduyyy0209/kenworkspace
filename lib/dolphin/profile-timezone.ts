/** IANA timezone override for new Dolphin browser profiles (bulk create). */
export const DOLPHIN_PROFILE_TIMEZONE_ENV = "NEXT_PUBLIC_DOLPHIN_PROFILE_TIMEZONE";

/** Profile geo bundle: US mainland vs Vietnam (timezone + lat/lng). */
export const DOLPHIN_PROFILE_GEO_ENV = "NEXT_PUBLIC_DOLPHIN_PROFILE_GEO";

/** Default fallback when env forces an unknown US zone. */
export const DEFAULT_DOLPHIN_PROFILE_TIMEZONE = "America/New_York";

export const DEFAULT_DOLPHIN_PROFILE_VN_TIMEZONE = "Asia/Ho_Chi_Minh";

export type DolphinProfileGeoRegion = "us" | "vn";

/** UI / form value — `random` picks US or VN independently per profile. */
export type DolphinProfileGeoChoice = DolphinProfileGeoRegion | "random";

export function forcedDolphinProfileTimezone(): string | null {
  const fromEnv =
    typeof process !== "undefined"
      ? process.env[DOLPHIN_PROFILE_TIMEZONE_ENV]?.trim()
      : "";
  return fromEnv || null;
}

export function resolveDolphinProfileGeoRegion(
  override?: DolphinProfileGeoChoice,
): DolphinProfileGeoRegion {
  if (override === "random") {
    return Math.random() < 0.5 ? "us" : "vn";
  }
  if (override === "vn" || override === "us") return override;

  const fromEnv =
    typeof process !== "undefined"
      ? process.env[DOLPHIN_PROFILE_GEO_ENV]?.trim().toLowerCase()
      : "";
  if (fromEnv === "random") {
    return Math.random() < 0.5 ? "us" : "vn";
  }
  if (fromEnv === "vn" || fromEnv === "vietnam") return "vn";
  if (fromEnv === "us" || fromEnv === "usa") return "us";

  const forcedTz = forcedDolphinProfileTimezone();
  if (forcedTz) {
    if (/asia\/ho_chi_minh|asia\/saigon|asia\/bangkok/i.test(forcedTz)) {
      return "vn";
    }
    if (/^america\//i.test(forcedTz)) return "us";
  }

  return "vn";
}

/** @deprecated Bulk create uses per-profile geo — see `randomProfileTimezoneGeolocation()`. */
export function dolphinProfileTimezone(): string {
  return forcedDolphinProfileTimezone() || DEFAULT_DOLPHIN_PROFILE_TIMEZONE;
}
