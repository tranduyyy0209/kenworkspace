/**
 * Browser-safe helpers shared by the Open profile UI and Node-only Playwright
 * automation (`preply-recent-hello-automation.ts`). Do not import Playwright here.
 */

/** Block absurdly long DMs at automation layer (API allows longer). */
export const PREPLY_HELLO_AUTOMATION_MAX_CHARS = 4_500;

/** Preply composer treats `\n` like Enter—splits into multiple bubbles / corrupts the tail. */
export function normalizeMessageForPreplyComposer(message: string): string {
  return message
    .replace(/\r\n/g, "\n")
    .replace(/\n+/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/**
 * Light touch on pool copy: drop em/en dashes and spaced hyphen-as-dash, strip
 * trailing period (reads less “template” in a single DM bubble).
 */
export function sanitizePretrialDmCopy(text: string): string {
  let s = text
    .replace(/\u2014/g, ", ")
    .replace(/\u2013/g, ", ")
    .replace(/(?<=\s)-(?=\s)/g, ", ")
    .replace(/,{2,}/g, ",")
    .replace(/,\s+/g, ", ")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (s.endsWith(".")) {
    s = s.slice(0, -1).trim();
  }
  return s;
}
