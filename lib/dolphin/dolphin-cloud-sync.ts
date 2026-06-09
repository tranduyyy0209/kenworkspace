import {
  DOLPHIN_API_BASE,
  DOLPHIN_API_TOKEN_ENV,
} from "@/lib/dolphin/constants";
import { stopDolphinBrowserProfileLoose } from "@/lib/dolphin/local-api-start-profile";

export type DolphinCloudSyncStatus = {
  /** When true, profile data stays local — cross-device session will not restore. */
  cloudSyncDisabled: boolean | null;
  cloudSyncDisabledOnMachineId: string | null;
};

function extractCloudSyncFromProfilePayload(
  data: unknown,
): DolphinCloudSyncStatus {
  if (!data || typeof data !== "object") {
    return { cloudSyncDisabled: null, cloudSyncDisabledOnMachineId: null };
  }
  const root = data as Record<string, unknown>;
  const row =
    root.data && typeof root.data === "object"
      ? (root.data as Record<string, unknown>)
      : root;
  const disabled = row.cloudSyncDisabled;
  const machineId = row.cloudSyncDisabledOnMachineId;
  return {
    cloudSyncDisabled: typeof disabled === "boolean" ? disabled : null,
    cloudSyncDisabledOnMachineId:
      typeof machineId === "string" && machineId.trim().length > 0
        ? machineId.trim()
        : null,
  };
}

/** Read cloud-sync flags from Dolphin Cloud API (read-only — cannot toggle sync here). */
export async function readDolphinProfileCloudSyncStatus(
  profileId: string,
): Promise<DolphinCloudSyncStatus> {
  const token = process.env[DOLPHIN_API_TOKEN_ENV]?.trim();
  if (!token) {
    return { cloudSyncDisabled: null, cloudSyncDisabledOnMachineId: null };
  }
  const id = encodeURIComponent(profileId.trim());
  const res = await fetch(`${DOLPHIN_API_BASE}/browser_profiles/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  if (!res?.ok) {
    return { cloudSyncDisabled: null, cloudSyncDisabledOnMachineId: null };
  }
  const data: unknown = await res.json().catch(() => null);
  return extractCloudSyncFromProfilePayload(data);
}

/**
 * Upload local profile datadir to Dolphin cloud via Local API stop.
 * Requires Cloud Sync **enabled in Anty UI** for this profile; no public API to turn it on.
 * "Transfer to Dolphin{cloud}" in the desktop app is a separate manual step.
 */
export async function pushDolphinProfileDatadirToCloud(
  profileId: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    await stopDolphinBrowserProfileLoose(profileId.trim());
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "stop failed",
    };
  }
}

export function dolphinPushProfileToCloudAfterLoginEnabled(): boolean {
  return process.env.DOLPHIN_PUSH_PROFILE_TO_CLOUD?.trim() === "true";
}

export const DOLPHIN_CLOUD_SYNC_MANUAL_STEPS = [
  "Dolphin → Settings → Sync: turn OFF “Create profiles locally”.",
  "Per profile (⋯ menu): Cloud synchronization ON — cookies/localStorage upload with datadir.",
  "First full upload on machine A: stop profile → Transfer to Dolphin{cloud} (desktop only; no API).",
  "Machine B: same Dolphin account → open profile (downloads cloud datadir).",
  "Optional automation: set DOLPHIN_PUSH_PROFILE_TO_CLOUD=true to stop profile after bulk login (uploads when sync is on).",
] as const;
