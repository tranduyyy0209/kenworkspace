import type { MailLoginSlot } from "@/lib/dolphin/mail-login-draft";

export const PREPLY_SIGNUP_DRAFT_STORAGE_KEY =
  "kfc-dolphin-preply-signup-draft-v1";

export type PreplySignupDraft = {
  farmId: string;
  refId: string;
  mailProvider: "gmail" | "hotmail";
  notesLine: string;
};

export const DEFAULT_PREPLY_SIGNUP_DRAFT: PreplySignupDraft = {
  farmId: "",
  refId: "",
  mailProvider: "hotmail",
  notesLine: "",
};

function draftStorageKey(slot: MailLoginSlot): string {
  return slot === "A"
    ? PREPLY_SIGNUP_DRAFT_STORAGE_KEY
    : `${PREPLY_SIGNUP_DRAFT_STORAGE_KEY}-${slot}`;
}

export function loadPreplySignupDraft(
  slot: MailLoginSlot = "A",
): PreplySignupDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(draftStorageKey(slot));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const rec = parsed as Record<string, unknown>;
    return {
      farmId:
        typeof rec.farmId === "string"
          ? rec.farmId
          : DEFAULT_PREPLY_SIGNUP_DRAFT.farmId,
      refId:
        typeof rec.refId === "string"
          ? rec.refId
          : DEFAULT_PREPLY_SIGNUP_DRAFT.refId,
      mailProvider:
        rec.mailProvider === "gmail" ? "gmail" : "hotmail",
      notesLine:
        typeof rec.notesLine === "string"
          ? rec.notesLine
          : DEFAULT_PREPLY_SIGNUP_DRAFT.notesLine,
    };
  } catch {
    return null;
  }
}

export function savePreplySignupDraft(
  draft: PreplySignupDraft,
  slot: MailLoginSlot = "A",
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(draftStorageKey(slot), JSON.stringify(draft));
  } catch {
    /* quota / private mode */
  }
}

const PREPLY_SIGNUP_VISIBLE_SLOTS_KEY =
  "kfc-dolphin-preply-signup-visible-slots";

export function loadPreplySignupVisibleSlotCount(): number {
  if (typeof window === "undefined") return 1;
  try {
    const raw = window.localStorage.getItem(PREPLY_SIGNUP_VISIBLE_SLOTS_KEY);
    const n = raw ? Number.parseInt(raw, 10) : 1;
    if (n >= 1 && n <= 3) return n;
  } catch {
    /* ignore */
  }
  return 1;
}

export function savePreplySignupVisibleSlotCount(count: number): void {
  if (typeof window === "undefined") return;
  try {
    const n = Math.min(3, Math.max(1, count));
    window.localStorage.setItem(PREPLY_SIGNUP_VISIBLE_SLOTS_KEY, String(n));
  } catch {
    /* ignore */
  }
}
