/**
 * Stable 12-hex game id from PGN (sha256 prefix). Browser + server safe.
 */

export async function gameIdFromPgn(pgn: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(pgn),
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 12);
}
