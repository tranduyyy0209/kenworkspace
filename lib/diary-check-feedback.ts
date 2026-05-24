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

export function normalizeDiaryCheckFeedback(
  raw: {
    status?: string;
    headline?: string;
    spelling?: string;
    grammar?: string;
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
    spelling: (raw.spelling ?? "").trim(),
    grammar: (raw.grammar ?? "").trim(),
    highlights,
  };
}
