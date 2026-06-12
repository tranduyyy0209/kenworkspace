import type { ParsedExplanation } from "./types";

type SectionKey =
  | "passageExplanation"
  | "answerExplanation"
  | "reasonForCorrectness"
  | "whyOthersWrong";

const SECTION_HEADERS: Array<{
  key: SectionKey;
  pattern: RegExp;
}> = [
  {
    key: "passageExplanation",
    pattern:
      /^(?:excerpt\s*\/\s*)?(?:passage|transcript)\s+explanation|excerpt(?:\s*\/\s*transcript)?\s+explanation/i,
  },
  {
    key: "answerExplanation",
    pattern: /^answer\s+explanation/i,
  },
  {
    key: "reasonForCorrectness",
    pattern: /^reason\s+for\s+correctness|^why\s+this\s+is\s+correct/i,
  },
  {
    key: "whyOthersWrong",
    pattern: /^why\s+other\s+(?:choices|options)\s+are\s+wrong/i,
  },
];

const ANSWER_TOKEN =
  /\b(?:the\s+)?(?:correct\s+)?answer\s+is\s+(TRUE|FALSE|NOT\s+GIVEN|YES|NO|[A-H])\b/i;

function normalizeHeaderLine(line: string): string {
  return line.trim().replace(/\s+/g, " ");
}

function stripHeaderPrefix(line: string, pattern: RegExp): string | null {
  const normalized = normalizeHeaderLine(line);
  if (!pattern.test(normalized)) return null;
  const inlineBody = normalized.replace(pattern, "").replace(/^[\s:]+/, "");
  return inlineBody || null;
}

function detectSectionKey(line: string): SectionKey | null {
  const normalized = normalizeHeaderLine(line);
  for (const header of SECTION_HEADERS) {
    if (header.pattern.test(normalized)) return header.key;
  }
  return null;
}

function pushSection(
  sections: Partial<Record<SectionKey, string>>,
  key: SectionKey,
  chunk: string,
) {
  const text = chunk.trim();
  if (!text) return;
  sections[key] = sections[key] ? `${sections[key]}\n${text}` : text;
}

/** Pull quoted evidence phrases from explanation text (single or double quotes). */
export function extractEvidenceQuotes(text: string | undefined): string[] {
  if (!text?.trim()) return [];

  const quotes: string[] = [];
  const doublePattern = /"([^"\\]|\\.)*"/g;
  const singlePattern = /(?:^|[\s(,])'([^'\n]{8,})'/g;

  let match: RegExpExecArray | null;
  while ((match = doublePattern.exec(text)) !== null) {
    const inner = match[0].slice(1, -1).trim();
    if (inner.length >= 8) quotes.push(inner);
  }
  while ((match = singlePattern.exec(text)) !== null) {
    const inner = match[1].trim();
    if (inner.length >= 8) quotes.push(inner);
  }

  return [...new Set(quotes)];
}

function extractAnswer(...parts: Array<string | undefined>): string | undefined {
  for (const part of parts) {
    if (!part) continue;
    const match = part.match(ANSWER_TOKEN);
    if (match?.[1]) {
      return match[1].replace(/\s+/g, " ").toUpperCase();
    }
  }
  return undefined;
}

function trimSectionText(text: string | undefined): string | undefined {
  const trimmed = text?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Convert engnovate raw explanation string into structured sections.
 * Tolerates missing sections and minor header variations.
 */
export function parseExplanation(
  raw: string,
  questionNumber?: number,
): ParsedExplanation {
  const normalizedRaw = raw.replace(/\r\n/g, "\n").trim();
  if (!normalizedRaw) {
    return { questionNumber, raw: "" };
  }

  const sections: Partial<Record<SectionKey, string>> = {};
  const lines = normalizedRaw.split("\n");
  let currentKey: SectionKey | null = null;
  let buffer: string[] = [];

  const flush = () => {
    if (!currentKey) return;
    pushSection(sections, currentKey, buffer.join("\n"));
    buffer = [];
  };

  for (const line of lines) {
    const key = detectSectionKey(line);
    if (key) {
      flush();
      currentKey = key;
      const header = SECTION_HEADERS.find((h) => h.key === key);
      if (header) {
        const inlineBody = stripHeaderPrefix(line, header.pattern);
        if (inlineBody) buffer.push(inlineBody);
      }
      continue;
    }

    if (currentKey) {
      buffer.push(line);
    } else {
      buffer.push(line);
    }
  }
  flush();

  if (Object.keys(sections).length === 0) {
    return {
      questionNumber,
      raw: normalizedRaw,
      passageExplanation: normalizedRaw,
      evidenceQuotes: extractEvidenceQuotes(normalizedRaw),
    };
  }

  const passageExplanation = trimSectionText(sections.passageExplanation);
  const answerExplanation = trimSectionText(sections.answerExplanation);
  const reasonForCorrectness = trimSectionText(sections.reasonForCorrectness);
  const whyOthersWrong = trimSectionText(sections.whyOthersWrong);

  const evidenceQuotes = extractEvidenceQuotes(
    [passageExplanation, answerExplanation, reasonForCorrectness, whyOthersWrong]
      .filter(Boolean)
      .join("\n"),
  );

  return {
    questionNumber,
    answer: extractAnswer(answerExplanation, reasonForCorrectness, normalizedRaw),
    passageExplanation,
    answerExplanation,
    reasonForCorrectness,
    whyOthersWrong,
    evidenceQuotes,
    raw: normalizedRaw,
  };
}

export function explanationToPlainText(data: ParsedExplanation): string {
  const chunks: string[] = [];
  if (data.answer) chunks.push(`Answer: ${data.answer}`);
  if (data.passageExplanation) {
    chunks.push(`Passage Evidence:\n${data.passageExplanation}`);
  }
  if (data.answerExplanation) {
    chunks.push(`Correct Answer:\n${data.answerExplanation}`);
  }
  if (data.reasonForCorrectness) {
    chunks.push(`Why this is correct:\n${data.reasonForCorrectness}`);
  }
  if (data.whyOthersWrong) {
    chunks.push(`Why other choices are wrong:\n${data.whyOthersWrong}`);
  }
  return chunks.join("\n\n") || data.raw || "";
}

export function explanationCacheKey(params: {
  testId: string;
  sectionId: string;
  partNumber: number;
  questionNumberInSection: number;
}): string {
  return [
    params.testId,
    params.sectionId,
    String(params.partNumber),
    String(params.questionNumberInSection),
  ].join(":");
}
