export type DiaryCheckStatus = "good" | "minor";

export type DiaryCheckHighlight = {
  snippet: string;
  fix: string;
};

export type DiaryCheckResult = {
  status: DiaryCheckStatus;
  headline: string;
  spelling: string;
  grammar: string;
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

export function normalizeDiaryCheckFeedback(
  raw: {
    status?: string;
    headline?: string;
    spelling?: unknown;
    grammar?: unknown;
    highlights?: Array<{ snippet?: string; fix?: string }>;
  } | null,
): DiaryCheckResult | null {
  if (!raw) return null;
  const status: DiaryCheckStatus =
    raw.status === "good" ? "good" : "minor";
  const highlights: DiaryCheckHighlight[] = [];
  if (Array.isArray(raw.highlights)) {
    for (const h of raw.highlights.slice(0, 8)) {
      const snippet = (h.snippet ?? "").trim();
      const fix = (h.fix ?? "").trim();
      if (snippet && fix && snippet !== fix) {
        highlights.push({ snippet, fix });
      }
    }
  }
  return {
    status,
    headline: (raw.headline ?? "").trim() || (status === "good" ? "Looks good." : "A few fixes to note."),
    spelling: coerceNoteField(raw.spelling),
    grammar: coerceNoteField(raw.grammar),
    highlights,
  };
}
