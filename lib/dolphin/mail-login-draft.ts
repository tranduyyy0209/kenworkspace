import type { GmailVerificationMode } from "@/lib/dolphin/parse-profile-login-creds";
import type { NotesMailProvider } from "@/lib/dolphin/types";

export const MAIL_LOGIN_DRAFT_STORAGE_KEY = "kfc-dolphin-mail-login-draft-v1";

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

export function loadMailLoginDraft(): MailLoginDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(MAIL_LOGIN_DRAFT_STORAGE_KEY);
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

export function saveMailLoginDraft(draft: MailLoginDraft): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(MAIL_LOGIN_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    /* quota / private mode */
  }
}
