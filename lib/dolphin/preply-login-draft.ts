import type { MailLoginSlot } from "@/lib/dolphin/mail-login-draft";

export const PREPLY_LOGIN_DRAFT_STORAGE_KEY =
  "kfc-dolphin-preply-login-draft-v1";

export type PreplyLoginDraft = {
  profileId: string;
};

export const DEFAULT_PREPLY_LOGIN_DRAFT: PreplyLoginDraft = {
  profileId: "",
};

function draftStorageKey(slot: MailLoginSlot): string {
  return slot === "A"
    ? PREPLY_LOGIN_DRAFT_STORAGE_KEY
    : `${PREPLY_LOGIN_DRAFT_STORAGE_KEY}-${slot}`;
}

export function loadPreplyLoginDraft(
  slot: MailLoginSlot = "A",
): PreplyLoginDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(draftStorageKey(slot));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const rec = parsed as Record<string, unknown>;
    return {
      profileId:
        typeof rec.profileId === "string"
          ? rec.profileId
          : DEFAULT_PREPLY_LOGIN_DRAFT.profileId,
    };
  } catch {
    return null;
  }
}

export function savePreplyLoginDraft(
  draft: PreplyLoginDraft,
  slot: MailLoginSlot = "A",
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(draftStorageKey(slot), JSON.stringify(draft));
  } catch {
    /* quota / private mode */
  }
}

const PREPLY_LOGIN_VISIBLE_SLOTS_KEY =
  "kfc-dolphin-preply-login-visible-slots";

export function loadPreplyLoginVisibleSlotCount(): number {
  if (typeof window === "undefined") return 1;
  try {
    const raw = window.localStorage.getItem(PREPLY_LOGIN_VISIBLE_SLOTS_KEY);
    const n = raw ? Number.parseInt(raw, 10) : 1;
    if (n >= 1 && n <= 3) return n;
  } catch {
    /* ignore */
  }
  return 1;
}

export function savePreplyLoginVisibleSlotCount(count: number): void {
  if (typeof window === "undefined") return;
  try {
    const n = Math.min(3, Math.max(1, count));
    window.localStorage.setItem(PREPLY_LOGIN_VISIBLE_SLOTS_KEY, String(n));
  } catch {
    /* ignore */
  }
}
