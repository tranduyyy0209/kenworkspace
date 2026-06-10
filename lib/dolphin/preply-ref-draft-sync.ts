import { authFetch } from "@/lib/auth-context";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import type { BulkCreateFormValues } from "@/lib/dolphin/types";

function buffNameFromFarm(farmProfileName: string): string {
  return farmProfileName.replace(/^Farm/i, "Buff");
}

/** Push ref link into Dolphin bulk-create draft (shows in Preply ref link textarea). */
export async function pushRefToBulkCreateDraft(input: {
  link: string;
  farmProfileName: string;
  farmProfileId: string;
  dolphinProfiles?: DolphinProfileOption[] | null;
}): Promise<void> {
  const buffName = buffNameFromFarm(input.farmProfileName);
  const buffProfile = (input.dolphinProfiles ?? []).find(
    (p) => p.profileName.toLowerCase() === buffName.toLowerCase(),
  );
  const farmProfile = (input.dolphinProfiles ?? []).find(
    (p) => p.profileName.toLowerCase() === input.farmProfileName.toLowerCase(),
  );

  const getRes = await authFetch("/api/dolphin/bulk-create-draft");
  const getJson = (await getRes.json().catch(() => null)) as
    | { ok: true; draft: Partial<BulkCreateFormValues> | null }
    | { ok: false }
    | null;
  const existing = getJson?.ok ? (getJson.draft ?? {}) : {};

  await authFetch("/api/dolphin/bulk-create-draft", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...existing,
      preplyRefLinksText: input.link,
      profileNamesText: buffName,
      selectedFarmProfileId: farmProfile?.profileId ?? input.farmProfileId,
      studentProfileId: buffProfile?.profileId ?? "",
    }),
  }).catch(() => {});
}
