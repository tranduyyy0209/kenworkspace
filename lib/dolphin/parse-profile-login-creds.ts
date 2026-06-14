/**
 * Parse Notes creds (MAIL pool / bulk create / Dolphin profile Notes).
 *
 * Minimum: **email + password** — separated by `|` on one line or on two lines.
 * Optional 3rd field (recovery email / TOTP).
 * Hotmail/Outlook OAuth for smail1s: `email|pass|refresh_token|client_id` (4 fields kept intact).
 *
 * Also accepts Dolphin HTML notes (`<p>`, `<br>`).
 * Preply display name is never taken from notes; login picks a random first name.
 */

export type ProfileLoginCreds = {
  email: string;
  password: string;
  /** Third Notes field — TOTP secret or recovery email depending on format. */
  totp: string;
};

export type GmailVerificationMode = "totp" | "recovery_email";

/** Dolphin may return notes as HTML (`<br>`, `<p>`) — decode before parsing. */
export function decodeDolphinNotesRaw(notes: string): string {
  const withBreaks = notes
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>\s*<p[^>]*>/gi, "\n")
    .replace(/<\/div>\s*<div[^>]*>/gi, "\n")
    .replace(/<\/?p[^>]*>/gi, "\n")
    .replace(/<\/?div[^>]*>/gi, "\n")
    .replace(/<\/?[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/\u00a0/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

  return withBreaks
    .split(/\r?\n/g)
    .map((s) => s.trim())
    .filter(Boolean)
    .join("\n");
}

export function formatProfileLoginNotesPipe(creds: ProfileLoginCreds): string {
  const parts = [creds.email, creds.password];
  if (creds.totp) parts.push(creds.totp);
  return parts.join("|");
}

function splitPipeFields(raw: string): string[] {
  return raw
    .split("|")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** smail1s OAuth: email|password|refresh_token|client_id */
export function isHotmailOAuthPipeLine(raw: string | undefined): boolean {
  const parts = splitPipeFields((raw ?? "").trim());
  if (parts.length < 4) return false;
  return /@(outlook|hotmail|live)\./i.test(parts[0] ?? "");
}

/** Preserve full 4-part OAuth line for smail1s (do not drop client_id). */
export function formatHotmailOAuthReaderPipe(raw: string): string | null {
  const parts = splitPipeFields(raw.trim());
  if (parts.length < 4) return null;
  if (!/@(outlook|hotmail|live)\./i.test(parts[0] ?? "")) return null;
  return parts.join("|");
}

/** Canonical pipe line, or null when notes cannot be parsed. */
export function normalizeProfileNotesContent(rawNotes: string | undefined): {
  pipeLine: string;
  creds: ProfileLoginCreds;
} | null {
  const decoded = decodeDolphinNotesRaw((rawNotes ?? "").trim());
  const oauthPipe = formatHotmailOAuthReaderPipe(decoded);
  const creds = parseProfileLoginCreds(rawNotes);
  if (!creds) return null;
  return {
    pipeLine: oauthPipe ?? formatProfileLoginNotesPipe(creds),
    creds,
  };
}

export function parseProfileLoginCreds(notes: string | undefined): ProfileLoginCreds | null {
  if (!notes) return null;
  const raw = decodeDolphinNotesRaw(notes.trim());
  if (!raw) return null;

  const pipeParts = raw.split("|").map((s) => s.trim());
  const lineParts = raw
    .split(/\r?\n/g)
    .map((s) => s.trim())
    .filter(Boolean);

  const parts = pipeParts.length >= 2 ? pipeParts : lineParts;
  if (parts.length < 2) return null;

  const email = parts[0] ?? "";
  const password = parts[1] ?? "";
  if (!email || !password) return null;

  let totp = "";
  const third = pickThirdCredentialField(pipeParts, lineParts);
  if (third) {
    totp = looksLikeTotpSecret(third)
      ? normalizeTotpSecret(third)
      : third.trim();
  }

  return {
    email,
    password,
    totp,
  };
}

function pickThirdCredentialField(
  pipeParts: string[],
  lineParts: string[],
): string {
  if (pipeParts.length >= 3) {
    const third = (pipeParts[2] ?? "").trim();
    if (third && !isNotesLabelLine(third)) return third;
  }
  if (lineParts.length >= 3) {
    for (let i = 2; i < lineParts.length; i++) {
      const line = (lineParts[i] ?? "").trim();
      if (!line || isNotesLabelLine(line)) continue;
      return line;
    }
  }
  return "";
}

function isNotesLabelLine(line: string): boolean {
  return /^backup code:?\s*$/i.test(line.trim());
}

function normalizeTotpSecret(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

/** Base32 Google Authenticator secrets are usually 16+ chars (spaces allowed). */
export function looksLikeTotpSecret(raw: string): boolean {
  const clean = raw.replace(/\s+/g, "");
  if (clean.length < 16) return false;
  return /^[A-Z2-7]+$/i.test(clean);
}

export function looksLikeRecoveryEmail(raw: string): boolean {
  const t = raw.trim();
  if (!t || !/@/.test(t)) return false;
  if (looksLikeTotpSecret(t)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t);
}

/** Classify Notes field 3 for Gmail login (2FA secret vs recovery email). */
export function inferGmailVerification(thirdField: string): {
  mode: GmailVerificationMode | null;
  totpSecret: string;
  recoveryEmail: string;
} {
  const third = thirdField.trim();
  if (!third) {
    return { mode: null, totpSecret: "", recoveryEmail: "" };
  }
  if (looksLikeRecoveryEmail(third)) {
    return { mode: "recovery_email", totpSecret: "", recoveryEmail: third };
  }
  if (looksLikeTotpSecret(third)) {
    return {
      mode: "totp",
      totpSecret: normalizeTotpSecret(third),
      recoveryEmail: "",
    };
  }
  if (/@/.test(third)) {
    return { mode: "recovery_email", totpSecret: "", recoveryEmail: third };
  }
  return { mode: "totp", totpSecret: third, recoveryEmail: "" };
}

/** Infer Gmail vs Hotmail OAuth notes for `/api/dolphin/login`. */
export function inferNotesMailProvider(notes: string | undefined): {
  mailProvider: "gmail" | "hotmail";
  mailReaderLine?: string;
} {
  const raw = (notes ?? "").trim();
  if (!raw) return { mailProvider: "gmail" };
  const creds = parseProfileLoginCreds(raw);
  if (!creds) return { mailProvider: "gmail" };
  const pipeLine = formatProfileLoginNotesPipe(creds);
  const third = creds.totp;
  const gmailVerify = inferGmailVerification(third);
  const oauthLike =
    gmailVerify.mode === "totp" &&
    third.length > 12 &&
    !/^\d{6}$/.test(third) &&
    looksLikeTotpSecret(third);
  if (oauthLike || /@(outlook|hotmail|live)\./i.test(creds.email)) {
    const oauthPipe = formatHotmailOAuthReaderPipe(raw);
    return {
      mailProvider: "hotmail",
      mailReaderLine: oauthPipe ?? pipeLine,
    };
  }
  return { mailProvider: "gmail" };
}
