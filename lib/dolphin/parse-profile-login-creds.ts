/**
 * Parse Notes creds (MAIL pool / bulk create).
 *
 * Pipe format uses **only the first 3 fields** — extra columns (country, year, …) are ignored:
 * `email|password|recovery_or_totp`
 *
 * Multi-line: first line = email, second = password (rest ignored).
 * Preply display name is never taken from notes; login picks a random first name.
 */
export function parseProfileLoginCreds(notes: string | undefined): {
  email: string;
  password: string;
  totp: string;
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
  if (pipeParts.length >= 3) {
    const third = pipeParts[2] ?? "";
    if (third) {
      totp = looksLikeTotpSecret(third)
        ? normalizeTotpSecret(third)
        : third.trim();
    }
  }

  return {
    email,
    password,
    totp,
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
  const third = pipeParts[2] ?? "";
  const oauthLike =
    third.length > 12 && !/^\d{6}$/.test(third) && looksLikeTotpSecret(third);
  if (
    oauthLike ||
    /@(outlook|hotmail|live)\./i.test(email)
  ) {
    return { mailProvider: "hotmail", mailReaderLine: raw };
  }
  return { mailProvider: "gmail" };
}
