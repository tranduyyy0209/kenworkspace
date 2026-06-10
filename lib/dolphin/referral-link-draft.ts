const STORAGE_KEY = "kfc-dolphin-referral-link-draft-v1";

export type ReferralLinkDraft = {
  selectedFarmProfileId: string;
  linksByFarmName: Record<string, string>;
  buffProfileId: string;
  /** Editable account pipe line (email|pass|…). */
  notesLine: string;
};

export const DEFAULT_REFERRAL_LINK_DRAFT: ReferralLinkDraft = {
  selectedFarmProfileId: "",
  linksByFarmName: {},
  buffProfileId: "",
  notesLine: "",
};

function legacyDraftNotesLine(rec: Record<string, unknown>): string {
  if (typeof rec.notesLine === "string") return rec.notesLine;
  const key = rec.accountOptionKey;
  if (typeof key === "string" && key.includes("::")) {
    return key.slice(key.indexOf("::") + 2);
  }
  return "";
}

export function loadReferralLinkDraft(): ReferralLinkDraft {
  if (typeof window === "undefined") return { ...DEFAULT_REFERRAL_LINK_DRAFT };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_REFERRAL_LINK_DRAFT };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return { ...DEFAULT_REFERRAL_LINK_DRAFT };
    }
    const rec = parsed as Record<string, unknown>;
    const linksRaw = rec.linksByFarmName;
    const linksByFarmName: Record<string, string> = {};
    if (linksRaw && typeof linksRaw === "object" && !Array.isArray(linksRaw)) {
      for (const [key, value] of Object.entries(linksRaw)) {
        if (typeof value === "string" && value.trim()) {
          linksByFarmName[key] = value.trim();
        }
      }
    }
    return {
      selectedFarmProfileId:
        typeof rec.selectedFarmProfileId === "string"
          ? rec.selectedFarmProfileId
          : "",
      linksByFarmName,
      buffProfileId:
        typeof rec.buffProfileId === "string" ? rec.buffProfileId : "",
      notesLine: legacyDraftNotesLine(rec),
    };
  } catch {
    return { ...DEFAULT_REFERRAL_LINK_DRAFT };
  }
}

export function saveReferralLinkDraft(draft: ReferralLinkDraft): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  } catch {
    /* quota / private mode */
  }
}
