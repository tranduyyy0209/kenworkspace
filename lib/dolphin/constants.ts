export const DOLPHIN_API_TOKEN_ENV = "DOLPHIN_API_TOKEN";

export const DOLPHIN_API_BASE = "https://dolphin-anty-api.com";

export const DOLPHIN_API_PATH = {
  webgl: "fingerprints/webgl",
  useragent: "fingerprints/useragent",
  browserProfiles: "browser_profiles",
} as const;

export const PLATFORMS = ["windows", "macos", "linux"] as const;

/** @deprecated No longer applied — profiles use random OS without Facebook preset. */
export const DOLPHIN_MAIN_WEBSITE_FACEBOOK = "facebook" as const;
export const BROWSER_VERSIONS = ["140", "139", "138"] as const;
export const PROXY_TYPES = ["http"] as const;

export const DEFAULT_NAME_PREFIX = "acc_";
export const DEFAULT_START_INDEX = 1;
export const DEFAULT_PLATFORM = "macos";
export const DEFAULT_BROWSER_VERSION = "140";

/** One profile at a time — avoids parallel creates sharing the same tutor campaign. */
export const BULK_CREATE_CONCURRENCY = 1;
export const BULK_CREATE_STAGGER_MIN_MS = 450;
export const BULK_CREATE_STAGGER_MAX_MS = 1_100;

export const RETRY_MAX_ATTEMPTS = 3;
export const RETRY_BACKOFF_MS = [1_000, 2_000, 4_000] as const;
export const RATE_LIMIT_PAUSE_MS = 30_000;

export const PROXY_REGEX = /^(?:https?:\/\/)?([0-9.]+):(\d+):([^:]+):([^:]+)$/;

export const NAME_PREFIX_REGEX = /^[A-Za-z0-9_-]+$/;
export const NAME_PREFIX_MAX_LEN = 32;

export const TAG_MAX_LEN = 64;

/** Optional post-login URLs opened in the same Preply tab (bulk Dolphin flow). */
export const DOLPHIN_EXTRA_TAB_URLS_MAX = 1;

/** Warm-profile opens a single homepage tab (scroll only, no multi-tab list). */
export const DOLPHIN_WARM_PROFILE_URLS_MAX = 1;

/** Bulk login: proxy settle + homepage warm before ref — see `preply-trust-pacing.ts`. */
export {
  PROXY_SETTLE_MS_MIN,
  PROXY_SETTLE_MS_MAX,
  PRE_SIGNUP_WARM_IDLE_MS_MIN,
  PRE_SIGNUP_WARM_IDLE_MS_MAX,
} from "@/lib/dolphin/preply-trust-pacing";

export {
  PREPLY_TUTOR_PROFILE_POOL,
  pickRandomCoherentTutorProfileUrls,
} from "./preply-tutor-urls";

/**
 * Random tutor profile tabs after login: URLs are chosen from **one** catalog
 * track at a time (`PREPLY_TUTOR_TRACKS` in `preply-tutor-urls.ts`) so search
 * slugs and tutor IDs stay coherent.
 */
export const PREPLY_RANDOM_TUTOR_TABS_PER_PROFILE = 1;

/** Hard cap on the number of URLs the login API will accept for `afterPreplyUrls`. */
export const DOLPHIN_LOGIN_AFTER_PREPLY_URLS_MAX =
  DOLPHIN_EXTRA_TAB_URLS_MAX + PREPLY_RANDOM_TUTOR_TABS_PER_PROFILE;

/**
 * Hotmail/Outlook inbox reader (external). Opened only in a dedicated Dolphin tab
 * via Phase 2 — never mixed into Preply post-signup navigation.
 */
export const DOLPHIN_HOTMAIL_READER_URL = "https://smail1s.com/";
