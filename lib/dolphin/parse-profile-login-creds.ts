/**
 * Parse Notes creds.
 *
 * Supported formats:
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

  const pipeParts = raw.split("|").map((s) => s.trim()).filter(Boolean);
  const lineParts = raw
    .split(/\r?\n/g)
    .map((s) => s.trim())
    .filter(Boolean);

  const parts = pipeParts.length >= 2 ? pipeParts : lineParts;
  if (parts.length < 2) return null;

  const email = parts[0] ?? "";
  const password = parts[1] ?? "";
  if (!email || !password) return null;
  const totp = pipeParts.length >= 4 ? pipeParts[3] ?? "" : "";
  const displayName =
    pipeParts.length >= 5 && pipeParts[4] && pipeParts[4].length > 0
      ? pipeParts[4]
      : undefined;
  return {
    email,
    password,
    totp,
    ...(displayName ? { preplyDisplayName: displayName } : {}),
  };
}
