/**
 * Parse Notes creds.
 *
 * Supported formats:
 * - Single-line pipe: email|password|totp
 * - Single-line pipe: email|password|recovery|totp
 * - Single-line pipe: email|password|recovery|totp|displayName
 * - Multi-line: first non-empty line = email, second = password (rest ignored)
 */
export function parseProfileLoginCreds(notes: string | undefined): {
  email: string;
  password: string;
  totp: string;
  preplyDisplayName?: string;
} | null {
  if (!notes) return null;
  const raw = notes.trim();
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
  let displayName: string | undefined;

  if (pipeParts.length >= 2) {
    if (pipeParts.length >= 5 && pipeParts[4]?.trim()) {
      displayName = pipeParts[4].trim();
    }
    if (pipeParts.length >= 4) {
      totp = normalizeTotpSecret(pipeParts[3] ?? "");
    } else if (pipeParts.length === 3) {
      const third = pipeParts[2] ?? "";
      if (looksLikeTotpSecret(third)) {
        totp = normalizeTotpSecret(third);
      }
    }
  }

  return {
    email,
    password,
    totp,
    ...(displayName ? { preplyDisplayName: displayName } : {}),
  };
}

function normalizeTotpSecret(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

/** Base32 Google Authenticator secrets are usually 16+ chars (spaces allowed). */
function looksLikeTotpSecret(raw: string): boolean {
  const clean = raw.replace(/\s+/g, "");
  if (clean.length < 16) return false;
  return /^[A-Z2-7]+$/i.test(clean);
}

/** Infer Gmail vs Hotmail OAuth notes for `/api/dolphin/login`. */
export function inferNotesMailProvider(notes: string | undefined): {
  mailProvider: "gmail" | "hotmail";
  mailReaderLine?: string;
} {
  const raw = (notes ?? "").trim();
  if (!raw) return { mailProvider: "gmail" };
  const pipeParts = raw.split("|").map((s) => s.trim()).filter(Boolean);
  const email = pipeParts[0] ?? "";
  const oauthLike =
    pipeParts.length >= 4 &&
    pipeParts[2]!.length > 12 &&
    !/^\d{6}$/.test(pipeParts[2]!);
  if (
    oauthLike ||
    /@(outlook|hotmail|live)\./i.test(email)
  ) {
    return { mailProvider: "hotmail", mailReaderLine: raw };
  }
  return { mailProvider: "gmail" };
}
