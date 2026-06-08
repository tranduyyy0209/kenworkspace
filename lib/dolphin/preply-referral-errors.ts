/** Server-side Preply referral automation errors (English). */
export const PREPLY_REFERRAL_NOT_LOGGED_IN =
  "Farm profile is not logged into Preply. Open the profile in Dolphin Anty, sign in to Preply once, then click Get link again.";

export const PREPLY_REFERRAL_NO_PREF_ON_PAGE =
  "Reached the Preply referral page but could not find a link with pref=. The invite popup may not have opened — copy your referral URL from the Farm profile (Invite friends → Copy link) and paste it into the Preply ref link field below, then run Create.";

export function preplyReferralExtractFailed(lastUrl: string, fallbackUrl: string): string {
  const url = lastUrl || fallbackUrl;
  return `Could not extract a referral link from the page. Current URL: ${url}. Paste your ref link manually into the Preply ref link field below.`;
}
