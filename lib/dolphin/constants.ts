export const DOLPHIN_API_TOKEN_ENV = "DOLPHIN_API_TOKEN";

export const DOLPHIN_API_BASE = "https://dolphin-anty-api.com";

export const DOLPHIN_API_PATH = {
  webgl: "fingerprints/webgl",
  useragent: "fingerprints/useragent",
  browserProfiles: "browser_profiles",
} as const;

export const PLATFORMS = ["windows", "macos", "linux"] as const;
export const BROWSER_VERSIONS = ["140", "139", "138"] as const;
export const PROXY_TYPES = ["http"] as const;

export const DEFAULT_NAME_PREFIX = "acc_";
export const DEFAULT_START_INDEX = 1;
export const DEFAULT_PLATFORM = "macos";
export const DEFAULT_BROWSER_VERSION = "140";

export const BULK_CREATE_CONCURRENCY = 5;
export const BULK_CREATE_STAGGER_MIN_MS = 200;
export const BULK_CREATE_STAGGER_MAX_MS = 500;

export const RETRY_MAX_ATTEMPTS = 3;
export const RETRY_BACKOFF_MS = [1_000, 2_000, 4_000] as const;
export const RATE_LIMIT_PAUSE_MS = 30_000;

export const PROXY_REGEX =
  /^(?:https?:\/\/)?([0-9.]+):(\d+):([^:]+):([^:]+)$/;

export const NAME_PREFIX_REGEX = /^[A-Za-z0-9_-]+$/;
export const NAME_PREFIX_MAX_LEN = 32;

export const TAG_MAX_LEN = 64;

/** Optional post-login URLs opened in new tabs (bulk Dolphin flow). */
export const DOLPHIN_EXTRA_TAB_URLS_MAX = 2;

/**
 * Random tutor profile URLs that get appended to the post-login extra tabs.
 * For each profile run we pick `PREPLY_RANDOM_TUTOR_TABS_PER_PROFILE` distinct
 * links from this pool and open them after Preply signup so each session
 * looks organic.
 */
export const PREPLY_TUTOR_PROFILE_POOL = [
  "https://preply.com/en/tutor/7579255",
  "https://preply.com/en/tutor/7828966",
  "https://preply.com/en/tutor/7787020",
  "https://preply.com/en/tutor/7580555",
  "https://preply.com/en/tutor/7419271",
  "https://preply.com/en/tutor/7316864",
  "https://preply.com/en/tutor/7793282",
  "https://preply.com/en/tutor/7583515",
  "https://preply.com/en/tutor/7793402",
  "https://preply.com/en/tutor/7341344",
  "https://preply.com/en/tutor/7804994",
  "https://preply.com/en/tutor/7577026",
] as const;

export const PREPLY_RANDOM_TUTOR_TABS_PER_PROFILE = 1;

/** Hard cap on the number of URLs the login API will accept for `afterPreplyUrls`. */
export const DOLPHIN_LOGIN_AFTER_PREPLY_URLS_MAX =
  DOLPHIN_EXTRA_TAB_URLS_MAX + PREPLY_RANDOM_TUTOR_TABS_PER_PROFILE;
