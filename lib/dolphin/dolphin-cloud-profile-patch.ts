import {
  DOLPHIN_API_BASE,
  DOLPHIN_API_TOKEN_ENV,
} from "@/lib/dolphin/constants";
/** Alternate Cloudflare front — Anty desktop often uses this host. */
const DOLPHIN_API_CF_BASE = "https://api.dolphin-anty-api-cf.com";

const DOLPHIN_CLOUD_API_BASES = [DOLPHIN_API_BASE, DOLPHIN_API_CF_BASE] as const;

function getDolphinApiToken(): string {
  const token = process.env[DOLPHIN_API_TOKEN_ENV]?.trim();
  if (!token) {
    throw new Error(
      `${DOLPHIN_API_TOKEN_ENV} is not set — cannot access Dolphin profiles.`,
    );
  }
  return token;
}

async function patchDolphinBrowserProfileOnCloud(
  profileId: string,
  payload: Record<string, unknown>,
): Promise<{ ok: true } | { ok: false; status: number; body: string }> {
  const token = getDolphinApiToken();
  const id = encodeURIComponent(profileId.trim());
  const path = `/browser_profiles/${id}`;
  let lastStatus = 0;
  let lastBody = "";

  for (const base of DOLPHIN_CLOUD_API_BASES) {
    const res = await fetch(`${base}${path}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    }).catch(() => null);

    if (!res) continue;
    if (res.ok) return { ok: true };
    lastStatus = res.status;
    lastBody = await res.text().catch(() => "");
    if (res.status < 500) {
      return { ok: false, status: res.status, body: lastBody };
    }
  }

  return { ok: false, status: lastStatus || 502, body: lastBody };
}

export type PatchDolphinBrowserProfileOptions = {
  /** @deprecated Local API does not support PATCH — ignored; Cloud API only. */
  preferLocal?: boolean;
};

/** PATCH profile fields on Dolphin Cloud API (with CF fallback). */
export async function patchDolphinBrowserProfileFields(
  profileId: string,
  payload: Record<string, unknown>,
  _opts?: PatchDolphinBrowserProfileOptions,
): Promise<void> {
  const cloud = await patchDolphinBrowserProfileOnCloud(profileId, payload);
  if (cloud.ok) return;

  throw new Error(
    `Dolphin PATCH profile failed (HTTP ${cloud.status}).${cloud.body ? ` ${cloud.body.slice(0, 400)}` : ""}`,
  );
}
