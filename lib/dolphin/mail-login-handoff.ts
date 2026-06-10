import type { GmailVerificationMode } from "@/lib/dolphin/parse-profile-login-creds";
import type { NotesMailProvider } from "@/lib/dolphin/types";

export const MAIL_LOGIN_HANDOFF_STORAGE_KEY = "kfc-dolphin-mail-login-handoff-v1";

/** Latest successful Mail login — consumed by Get ref / signup flow. */
export type MailLoginHandoff = {
  profileId: string;
  profileName: string;
  mailProvider: NotesMailProvider;
  gmailVerificationMode: GmailVerificationMode;
  notesLine: string;
  mailReaderLine: string;
  email: string;
  password: string;
  totpSecret: string;
  recoveryEmail: string;
  completedAt: string;
};

export function saveMailLoginHandoff(handoff: MailLoginHandoff): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(MAIL_LOGIN_HANDOFF_STORAGE_KEY, JSON.stringify(handoff));
  } catch {
    /* quota */
  }
}

export function loadMailLoginHandoff(): MailLoginHandoff | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(MAIL_LOGIN_HANDOFF_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const rec = parsed as Record<string, unknown>;
    if (typeof rec.profileId !== "string" || !rec.profileId.trim()) return null;
    if (typeof rec.email !== "string" || !rec.email.trim()) return null;
    if (typeof rec.password !== "string" || !rec.password) return null;
    return {
      profileId: rec.profileId.trim(),
      profileName:
        typeof rec.profileName === "string" ? rec.profileName.trim() : "",
      mailProvider: rec.mailProvider === "hotmail" ? "hotmail" : "gmail",
      gmailVerificationMode:
        rec.gmailVerificationMode === "totp" ? "totp" : "recovery_email",
      notesLine: typeof rec.notesLine === "string" ? rec.notesLine : "",
      mailReaderLine:
        typeof rec.mailReaderLine === "string" ? rec.mailReaderLine : "",
      email: rec.email.trim(),
      password: rec.password,
      totpSecret: typeof rec.totpSecret === "string" ? rec.totpSecret : "",
      recoveryEmail:
        typeof rec.recoveryEmail === "string" ? rec.recoveryEmail : "",
      completedAt:
        typeof rec.completedAt === "string" ? rec.completedAt : "",
    };
  } catch {
    return null;
  }
}
