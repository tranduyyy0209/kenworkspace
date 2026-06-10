import {
  DOLPHIN_API_BASE,
  DOLPHIN_API_TOKEN_ENV,
} from "@/lib/dolphin/constants";
import {
  authenticateDolphinLocalApi,
  fetchDolphinLocalApiWithSession,
} from "@/lib/dolphin/local-api-start-profile";
import { dolphinLocalApiV1Base } from "@/lib/dolphin/local-api-origin";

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

async function patchDolphinBrowserProfileOnLocal(
  profileId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  await authenticateDolphinLocalApi();
  const id = encodeURIComponent(profileId.trim());
  const url = `${dolphinLocalApiV1Base()}/browser_profiles/${id}`;
  const res = await fetchDolphinLocalApiWithSession(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Dolphin Local API PATCH profile failed (HTTP ${res.status}).${body ? ` ${body.slice(0, 400)}` : ""}`,
    );
  }
}

export type PatchDolphinBrowserProfileOptions = {
  /** Try Local API before Cloud — avoids Cloud 500 on notes sync when Anty is open. */
  preferLocal?: boolean;
};

/**
 * PATCH profile fields on Cloud API (with CF fallback), then Local API if Cloud 5xx.
 * With `preferLocal`, tries Local API first (best for notes — Cloud often 500).
 */
export async function patchDolphinBrowserProfileFields(
  profileId: string,
  payload: Record<string, unknown>,
  opts?: PatchDolphinBrowserProfileOptions,
): Promise<void> {
  if (opts?.preferLocal) {
    try {
      await patchDolphinBrowserProfileOnLocal(profileId, payload);
      return;
    } catch {
      // Anty closed or Local API unavailable — fall through to Cloud.
    }
  }

  const cloud = await patchDolphinBrowserProfileOnCloud(profileId, payload);
  if (cloud.ok) return;

  if (cloud.status >= 500) {
    try {
      await patchDolphinBrowserProfileOnLocal(profileId, payload);
      return;
    } catch (localErr) {
      const localMsg =
        localErr instanceof Error ? localErr.message : String(localErr);
      throw new Error(
        `Dolphin Cloud PATCH failed (HTTP ${cloud.status}). Local API fallback also failed: ${localMsg}`,
      );
    }
  }

  throw new Error(
    `Dolphin PATCH profile failed (HTTP ${cloud.status}).${cloud.body ? ` ${cloud.body.slice(0, 400)}` : ""}`,
  );
}
