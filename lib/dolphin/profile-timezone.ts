/** IANA timezone for new Dolphin browser profiles (bulk create). */
export const DOLPHIN_PROFILE_TIMEZONE_ENV = "NEXT_PUBLIC_DOLPHIN_PROFILE_TIMEZONE";

/** Default: US Eastern — matches typical US residential/datacenter proxies. */
export const DEFAULT_DOLPHIN_PROFILE_TIMEZONE = "America/New_York";

/** Other common US values: America/Los_Angeles, America/Chicago, America/Denver */
export function dolphinProfileTimezone(): string {
  const fromEnv =
    typeof process !== "undefined"
      ? process.env[DOLPHIN_PROFILE_TIMEZONE_ENV]?.trim()
      : "";
  return fromEnv || DEFAULT_DOLPHIN_PROFILE_TIMEZONE;
}
