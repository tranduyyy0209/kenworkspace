import { createHash } from "node:crypto";

/** Sync game id for server-only callers (extract API, puzzle ids). */
export function gameIdFromPgnSync(pgn: string): string {
  return createHash("sha256").update(pgn).digest("hex").slice(0, 12);
}
