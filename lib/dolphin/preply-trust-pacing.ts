import { randInt, randomPauseMs } from "@/lib/dolphin/human-random";
import { dolphinProfileTimezone } from "@/lib/dolphin/profile-timezone";

/** US proxy profiles — align Dolphin fingerprint timezone with proxy region. */
export const PREPLY_BULK_PROFILE_TIMEZONE = dolphinProfileTimezone();

/** Pause after proxy is assigned (profile created) before first Preply navigation. */
export const PROXY_SETTLE_MS_MIN = 2 * 60_000;
export const PROXY_SETTLE_MS_MAX = 4 * 60_000;

/** Homepage warm before opening referral deep link. */
export const PRE_SIGNUP_WARM_IDLE_MS_MIN = 30_000;
export const PRE_SIGNUP_WARM_IDLE_MS_MAX = 90_000;

/** Homepage warm before email login (returning user — shorter than signup warm). */
export const PRE_LOGIN_WARM_IDLE_MS_MIN = 15_000;
export const PRE_LOGIN_WARM_IDLE_MS_MAX = 45_000;

/** Jitter between major automation phases (signup funnel, post-signup tabs). */
export const TRUST_PHASE_PAUSE_MS_MIN = 20_000;
export const TRUST_PHASE_PAUSE_MS_MAX = 60_000;

export function proxySettlePauseMs(): number {
  return randomPauseMs(PROXY_SETTLE_MS_MIN, PROXY_SETTLE_MS_MAX);
}

export function preSignupWarmTargetMs(): number {
  return randInt(PRE_SIGNUP_WARM_IDLE_MS_MIN, PRE_SIGNUP_WARM_IDLE_MS_MAX);
}

export function preLoginWarmTargetMs(): number {
  return randInt(PRE_LOGIN_WARM_IDLE_MS_MIN, PRE_LOGIN_WARM_IDLE_MS_MAX);
}

export function trustPhasePauseMs(): number {
  return randomPauseMs(TRUST_PHASE_PAUSE_MS_MIN, TRUST_PHASE_PAUSE_MS_MAX);
}

export async function sleepTrustMs(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}
