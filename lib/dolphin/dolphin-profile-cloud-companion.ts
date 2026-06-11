import {
  DOLPHIN_API_BASE,
  DOLPHIN_API_TOKEN_ENV,
} from "@/lib/dolphin/constants";
import { patchDolphinBrowserProfileFields } from "@/lib/dolphin/dolphin-cloud-profile-patch";
import { dolphinProfileCloudRepairFields } from "@/lib/dolphin/dolphin-profile-cloud-companion-fields";

export {
  dolphinProfileCloudCompanionFields,
  dolphinProfileCloudRepairFields,
  randomDolphinProfileCloudCompanionFields,
  randomDolphinProfileNotesColor,
} from "@/lib/dolphin/dolphin-profile-cloud-companion-fields";

/** Profiles known good on Cloud GET — skip repeat checks on every open-tab. */
const cloudEditableOk = new Set<string>();

function extractProfileIdFromCreateResponse(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const root = data as Record<string, unknown>;
  const row =
    root.data && typeof root.data === "object"
      ? (root.data as Record<string, unknown>)
      : root;
  const id = row.id ?? row.browserProfileId ?? root.id ?? root.browserProfileId;
  if (typeof id === "string" || typeof id === "number") return String(id);
  return null;
}

async function dolphinProfileCloudGetStatus(profileId: string): Promise<number> {
  const token = process.env[DOLPHIN_API_TOKEN_ENV]?.trim();
  if (!token) return 0;
  const id = encodeURIComponent(profileId.trim());
  const res = await fetch(`${DOLPHIN_API_BASE}/browser_profiles/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  return res?.status ?? 0;
}

/**
 * PATCH missing companion fields so Dolphin Cloud GET + Anty Edit work again.
 * No-op when GET already succeeds.
 */
export async function ensureDolphinProfileCloudEditable(
  profileId: string,
): Promise<{ repaired: boolean; skipped: boolean }> {
  const id = profileId.trim();
  if (!id) return { repaired: false, skipped: true };
  if (cloudEditableOk.has(id)) return { repaired: false, skipped: true };

  const status = await dolphinProfileCloudGetStatus(id);
  if (status === 200) {
    cloudEditableOk.add(id);
    return { repaired: false, skipped: true };
  }
  if (status !== 500 && status !== 0) {
    return { repaired: false, skipped: true };
  }

  await patchDolphinBrowserProfileFields(id, dolphinProfileCloudRepairFields());
  const after = await dolphinProfileCloudGetStatus(id);
  if (after === 200) cloudEditableOk.add(id);
  return { repaired: after === 200, skipped: false };
}

/** After POST /browser_profiles — repair cloud record before Anty syncs a broken shape. */
export async function repairDolphinProfileAfterCreateResponse(
  responseBody: unknown,
): Promise<void> {
  const profileId = extractProfileIdFromCreateResponse(responseBody);
  if (!profileId) return;
  try {
    await ensureDolphinProfileCloudEditable(profileId);
  } catch (err) {
    console.warn(
      `[dolphin] post-create cloud repair failed for ${profileId}:`,
      err instanceof Error ? err.message : err,
    );
  }
}
