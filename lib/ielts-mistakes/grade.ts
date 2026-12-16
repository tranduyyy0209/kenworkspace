import { normalizeListeningAnswer } from "@/lib/listening-utils";

export type RedoAnswerKind = "tfng" | "yng" | "letters" | "text";

export const TFNG = ["TRUE", "FALSE", "NOT GIVEN"] as const;
export const YNNG = ["YES", "NO", "NOT GIVEN"] as const;

function norm(s: string): string {
  return normalizeListeningAnswer(
    s
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/[.。]+$/g, ""),
  );
}

/** "(the) museum" → ["the museum", "museum"]; "colour/color" → both. */
function expandVariants(raw: string): string[] {
  const out = new Set<string>();
  const parts = raw.split(/\s+\/\s+|\s*\bOR\b\s*/).map((p) => p.trim()).filter(Boolean);
  for (const part of parts.length ? parts : [raw]) {
    const withParens = part.replace(/[()]/g, "");
    const withoutParens = part.replace(/\([^)]*\)/g, " ");
    for (const v of [withParens, withoutParens]) {
      const n = norm(v);
      if (n) out.add(n);
    }
    // "colour/color" without spaces: accept either spelling.
    if (/^[A-Za-z-]+\/[A-Za-z-]+$/.test(part)) {
      for (const v of part.split("/")) out.add(norm(v));
    }
  }
  return [...out];
}

function expectedList(expected: string | string[]): string[] {
  return (Array.isArray(expected) ? expected : [expected])
    .map((e) => String(e).trim())
    .filter(Boolean);
}

/** TFNG buttons, YES/NO/NG buttons, letter buttons, or free typing. */
export function redoAnswerKind(
  expected: string | string[],
  options: string | undefined,
  instruction?: string,
): RedoAnswerKind {
  const list = expectedList(expected).map((e) => e.toUpperCase());
  if (list.length && list.every((e) => (YNNG as readonly string[]).includes(e))) {
    // A lone NOT GIVEN fits both sets: the instructions say which one.
    if (list.some((e) => e === "YES" || e === "NO")) return "yng";
    if (/\bYES\b/.test(instruction ?? "")) return "yng";
  }
  if (list.length && list.every((e) => (TFNG as readonly string[]).includes(e))) return "tfng";
  if (list.length && list.every((e) => /^[A-Z]$|^[ivx]+$/i.test(e)) && options?.trim()) {
    return "letters";
  }
  return "text";
}

/** Letters offered by an options block ("A. …\nB. …" or roman numerals). */
export function optionLetters(options: string | undefined): string[] {
  if (!options) return [];
  const out: string[] = [];
  for (const line of options.split("\n")) {
    const m = line.trim().match(/^([A-Z]|[ivx]+)[.)]\s/i);
    if (m && !out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

/**
 * True when `answer` is right. Expected arrays are accepted variants, except a
 * list of single letters for a choose-TWO pair: then the user may type either
 * letter (one question of the pair) or both letters in any order.
 */
export function gradeRedoAnswer(answer: string, expected: string | string[]): boolean {
  const user = answer.trim();
  if (!user) return false;
  const list = expectedList(expected);
  if (list.length === 0) return false;

  const allLetters = list.length > 1 && list.every((e) => /^[A-Z]$/i.test(e));
  if (allLetters) {
    const picked = user
      .toUpperCase()
      .split(/[^A-Z]+/)
      .filter(Boolean);
    const want = new Set(list.map((e) => e.toUpperCase()));
    if (picked.length === 1) return want.has(picked[0]);
    return picked.length === want.size && picked.every((p) => want.has(p));
  }

  const u = norm(user);
  const uNoArticle = u.replace(/^(a|an|the)\s+/, "");
  for (const e of list) {
    for (const v of expandVariants(e)) {
      if (v === u) return true;
      // Articles are not counted in IELTS keys, but only when the key has none.
      if (v === uNoArticle && !/^(a|an|the)\s/.test(v)) return true;
    }
  }
  return false;
}

export function formatExpected(expected: string | string[]): string {
  return expectedList(expected).join(" / ");
}
