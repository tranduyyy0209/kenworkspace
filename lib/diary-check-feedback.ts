export type DiaryCheckStatus = "clean" | "minor" | "major";

export type DiaryCheckHighlight = { snippet: string; fix: string };

export type DiaryErrorType =
  | "spelling"
  | "grammar"
  | "punctuation"
  | "word_choice"
  | "sentence_structure";

export type DiaryCorrection = {
  original: string;
  corrected: string;
  type: DiaryErrorType;
  explanation: string;
};

export type DiaryCheckResult = {
  status: DiaryCheckStatus;
  headline: string;
  overall: string;
  corrections: DiaryCorrection[];
  /** Summary strings per category — empty when no issues. */
  spelling: string;
  grammar: string;
  punctuation: string;
  word_choice: string;
  /** Legacy: kept for apply-highlights feature (derived from corrections). */
  highlights: DiaryCheckHighlight[];
};

function coerceNoteField(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    return value
      .filter((x): x is string => typeof x === "string")
      .map((s) => s.trim())
      .filter(Boolean)
      .join(" · ");
  }
  return "";
}

const VALID_TYPES: DiaryErrorType[] = [
  "spelling",
  "grammar",
  "punctuation",
  "word_choice",
  "sentence_structure",
];

function coerceErrorType(v: unknown): DiaryErrorType {
  if (typeof v === "string" && (VALID_TYPES as string[]).includes(v))
    return v as DiaryErrorType;
  return "grammar";
}

export function normalizeDiaryCheckFeedback(
  raw: Record<string, unknown> | null,
): DiaryCheckResult | null {
  if (!raw) return null;

  const status: DiaryCheckStatus =
    raw.status === "clean"
      ? "clean"
      : raw.status === "major"
        ? "major"
        : "minor";

  const corrections: DiaryCorrection[] = [];
  if (Array.isArray(raw.corrections)) {
    for (const c of raw.corrections.slice(0, 20)) {
      if (!c || typeof c !== "object") continue;
      const original = ((c as Record<string, unknown>).original as string ?? "").trim();
      const corrected = ((c as Record<string, unknown>).corrected as string ?? "").trim();
      const explanation = ((c as Record<string, unknown>).explanation as string ?? "").trim();
      if (original && corrected && original !== corrected) {
        corrections.push({
          original,
          corrected,
          type: coerceErrorType((c as Record<string, unknown>).type),
          explanation,
        });
      }
    }
  }

  // Derive legacy highlights from corrections
  const highlights = corrections.map((c) => ({
    snippet: c.original,
    fix: c.corrected,
  }));

  return {
    status,
    headline: (raw.headline as string ?? "").trim() || (status === "clean" ? "Looks clean." : "Errors found."),
    overall: (raw.overall as string ?? "").trim(),
    corrections,
    highlights,
    spelling: coerceNoteField(raw.spelling),
    grammar: coerceNoteField(raw.grammar),
    punctuation: coerceNoteField(raw.punctuation),
    word_choice: coerceNoteField(raw.word_choice),
  };
}
