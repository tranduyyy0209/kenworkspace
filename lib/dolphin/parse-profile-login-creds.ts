/** Parse Notes line: email|password|recovery|totp|displayName */
export function parseProfileLoginCreds(notes: string | undefined): {
  email: string;
  password: string;
  totp: string;
  preplyDisplayName?: string;
} | null {
  if (!notes) return null;
  const parts = notes.split("|").map((s) => s.trim());
  if (parts.length < 2) return null;
  const email = parts[0];
  const password = parts[1];
  if (!email || !password) return null;
  const totp = parts[3] ?? "";
  const displayName =
    parts.length >= 5 && parts[4] && parts[4].length > 0 ? parts[4] : undefined;
  return {
    email,
    password,
    totp,
    ...(displayName ? { preplyDisplayName: displayName } : {}),
  };
}
