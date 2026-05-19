/**
 * Stable fingerprint for a pre-trial pair (after final copy is chosen).
 * Used for local dedupe across sessions (client excludes recent hashes).
 */
export function pretrialPairContentHash(teacher: string, student: string): string {
  const norm = (s: string) =>
    s.replace(/\r\n/g, "\n").replace(/\s+/g, " ").trim();
  const payload = `${norm(teacher)}\n${norm(student)}`;
  let h = 2_166_136_261;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16_777_619);
  }
  return (h >>> 0).toString(36);
}

/** Fingerprint for catalog cold-outreach copy (one message per account run). */
export function catalogOutreachContentHash(catalog: string): string {
  const norm = (s: string) =>
    s.replace(/\r\n/g, "\n").replace(/\s+/g, " ").trim();
  const payload = norm(catalog);
  let h = 2_166_136_261 ^ 0x9e3779b9;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16_777_619);
  }
  return (h >>> 0).toString(36);
}
