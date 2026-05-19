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

/** Tutor pre-trial: avoid "Section: list" colon framing (reads like a template). */
export function sanitizePretrialTeacherDmCopy(text: string): string {
  let s = sanitizePretrialDmCopy(text);
  s = s.replace(
    /\b(First lesson|Expect|practical|relaxed|pressure low|good match|understanding you)\s*:\s*/gi,
    (label) => `${label.trim()} — `,
  );
  return s.replace(/\s{2,}/g, " ").trim();
}

/**
 * Student pre-trial: keep casual tone but fix missing subject "I" and common typos
 * (im → I'm, Hope thats → I hope that's).
 */
export function sanitizePretrialStudentDmCopy(text: string): string {
  let s = sanitizePretrialDmCopy(text);
  s = s.replace(/\bHope thats\b/gi, "I hope that's");
  s = s.replace(/\bHope its\b/gi, "I hope it's");
  s = s.replace(/\bim\b/gi, "I'm");
  s = s.replace(/\bthats\b/gi, "that's");
  s = s.replace(/\bdont\b/gi, "don't");
  s = s.replace(/\bcant\b/gi, "can't");
  s = s.replace(/\bits (ok|less|more|not|just|been)\b/gi, "it's $1");
  s = s.replace(/\bwhat i\b/gi, "what I");
  s = s.replace(/\bif i\b/gi, "if I");
  s = s.replace(/\band i\b/gi, "and I");
  s = s.replace(/\bwhich i\b/gi, "which I");
  s = s.replace(/\bso i\b/gi, "so I");
  s = s.replace(/,\s+i\s+(need|hope|wanted|worried|am|was|have|run)\b/gi, ", I $1");
  s = s.replace(/\s+i\s+(need|hope|wanted|worried|am|was|have|run)\b/gi, " I $1");
  s = s.replace(/^i\s+(need|hope|wanted|worried|am|was|have|run)\b/gi, "I $1");
  return s.replace(/\s{2,}/g, " ").trim();
}

/** Catalog cold DM (student → unknown tutor): same light sanitization as student pretrial. */
export function sanitizeCatalogOutreachCopy(text: string): string {
  return sanitizePretrialStudentDmCopy(text);
}
