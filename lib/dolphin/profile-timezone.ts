/** IANA timezone for new Dolphin browser profiles (bulk create). */
export const DOLPHIN_PROFILE_TIMEZONE_ENV = "NEXT_PUBLIC_DOLPHIN_PROFILE_TIMEZONE";

/** Default fallback when env forces an unknown zone. */
export const DEFAULT_DOLPHIN_PROFILE_TIMEZONE = "America/New_York";

/** @deprecated Bulk create uses `randomUsProfileGeo()` — per-profile random US zones. */
export function dolphinProfileTimezone(): string {
  const fromEnv =
    typeof process !== "undefined"
      ? process.env[DOLPHIN_PROFILE_TIMEZONE_ENV]?.trim()
      : "";
  return fromEnv || DEFAULT_DOLPHIN_PROFILE_TIMEZONE;
}
