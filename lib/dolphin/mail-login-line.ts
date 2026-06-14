import {
  formatHotmailOAuthReaderPipe,
  inferGmailVerification,
  inferNotesMailProvider,
  parseProfileLoginCreds,
  type GmailVerificationMode,
} from "@/lib/dolphin/parse-profile-login-creds";
import type { NotesMailProvider } from "@/lib/dolphin/types";

export type ParsedMailLoginLine = {
  email: string;
  password: string;
  mailProvider: NotesMailProvider;
  gmailVerificationMode: GmailVerificationMode;
  totpSecret: string;
  recoveryEmail: string;
  mailReaderLine: string;
};

/** Parse the single pasted Notes line for mail login / save. */
export function parseMailLoginLine(
  raw: string,
  gmailModeOverride?: GmailVerificationMode,
): ParsedMailLoginLine | null {
  const line = raw.trim();
  if (!line) return null;
  const creds = parseProfileLoginCreds(line);
  if (!creds) return null;

  const mail = inferNotesMailProvider(line);
  const gmailVerify = inferGmailVerification(creds.totp);
  const gmailVerificationMode =
    gmailModeOverride ??
    gmailVerify.mode ??
    (creds.totp.includes("@") ? "recovery_email" : "totp");

  const recoveryEmail =
    gmailVerificationMode === "recovery_email"
      ? gmailVerify.recoveryEmail || creds.totp.trim()
      : "";
  const totpSecret =
    gmailVerificationMode === "totp"
      ? gmailVerify.totpSecret || creds.totp.trim()
      : "";

  return {
    email: creds.email,
    password: creds.password,
    mailProvider: mail.mailProvider,
    gmailVerificationMode,
    totpSecret,
    recoveryEmail,
    mailReaderLine:
      formatHotmailOAuthReaderPipe(line) ?? mail.mailReaderLine ?? line,
  };
}
