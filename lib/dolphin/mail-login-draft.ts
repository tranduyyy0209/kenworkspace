import type { GmailVerificationMode } from "@/lib/dolphin/parse-profile-login-creds";
import type { NotesMailProvider } from "@/lib/dolphin/types";

export const MAIL_LOGIN_DRAFT_STORAGE_KEY = "kfc-dolphin-mail-login-draft-v1";

export type MailLoginSlot = "A" | "B" | "C";

export const MAIL_LOGIN_SLOTS: MailLoginSlot[] = ["A", "B", "C"];

export function mailLoginSlotNumber(slot: MailLoginSlot): number {
  const idx = MAIL_LOGIN_SLOTS.indexOf(slot);
  return idx >= 0 ? idx + 1 : 1;
}

const MAIL_LOGIN_VISIBLE_SLOTS_KEY = "kfc-dolphin-mail-login-visible-slots";

export function loadMailLoginVisibleSlotCount(): number {
  if (typeof window === "undefined") return 1;
  try {
    const raw = window.localStorage.getItem(MAIL_LOGIN_VISIBLE_SLOTS_KEY);
    const n = raw ? Number.parseInt(raw, 10) : 1;
    if (n >= 1 && n <= MAIL_LOGIN_SLOTS.length) return n;
  } catch {
    /* ignore */
  }
  return 1;
}

export function saveMailLoginVisibleSlotCount(count: number): void {
  if (typeof window === "undefined") return;
  try {
    const n = Math.min(MAIL_LOGIN_SLOTS.length, Math.max(1, count));
    window.localStorage.setItem(MAIL_LOGIN_VISIBLE_SLOTS_KEY, String(n));
  } catch {
    /* ignore */
  }
}

function draftStorageKey(slot: MailLoginSlot): string {
  return slot === "A"
    ? MAIL_LOGIN_DRAFT_STORAGE_KEY
    : `${MAIL_LOGIN_DRAFT_STORAGE_KEY}-${slot}`;
}

export type MailLoginDraft = {
  profileName: string;
  proxyLine: string;
  mailProvider: NotesMailProvider;
  gmailVerificationMode: GmailVerificationMode;
  notesLine: string;
};

export const DEFAULT_MAIL_LOGIN_DRAFT: MailLoginDraft = {
  profileName: "",
  proxyLine: "",
  mailProvider: "gmail",
  gmailVerificationMode: "recovery_email",
  notesLine: "",
};

function isMailProvider(v: unknown): v is NotesMailProvider {
  return v === "gmail" || v === "hotmail";
}

function isGmailVerificationMode(v: unknown): v is GmailVerificationMode {
  return v === "totp" || v === "recovery_email";
}

export function loadMailLoginDraft(
  slot: MailLoginSlot = "A",
): MailLoginDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(draftStorageKey(slot));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const rec = parsed as Record<string, unknown>;
    return {
      profileName:
        typeof rec.profileName === "string"
          ? rec.profileName
          : DEFAULT_MAIL_LOGIN_DRAFT.profileName,
      proxyLine:
        typeof rec.proxyLine === "string" ? rec.proxyLine : DEFAULT_MAIL_LOGIN_DRAFT.proxyLine,
      mailProvider: isMailProvider(rec.mailProvider)
        ? rec.mailProvider
        : DEFAULT_MAIL_LOGIN_DRAFT.mailProvider,
      gmailVerificationMode: isGmailVerificationMode(rec.gmailVerificationMode)
        ? rec.gmailVerificationMode
        : DEFAULT_MAIL_LOGIN_DRAFT.gmailVerificationMode,
      notesLine:
        typeof rec.notesLine === "string" ? rec.notesLine : DEFAULT_MAIL_LOGIN_DRAFT.notesLine,
    };
  } catch {
    return null;
  }
}

export function saveMailLoginDraft(
  draft: MailLoginDraft,
  slot: MailLoginSlot = "A",
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(draftStorageKey(slot), JSON.stringify(draft));
  } catch {
    /* quota / private mode */
  }
}
