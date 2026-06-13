import { extractKeywordsAndTraps } from "./parse-slate-explanation";
import { dolTestIdToKenKey } from "./test-key";
import type {
  DolExplanation,
  DolListeningReviewMeta,
  DolListeningReviewRow,
  DolQuestion,
  DolUserTestPayload,
} from "./types";

function hasTestSections(obj: unknown): obj is DolUserTestPayload {
  return (
    !!obj &&
    typeof obj === "object" &&
    Array.isArray((obj as DolUserTestPayload).testSections) &&
    (obj as DolUserTestPayload).testSections!.length > 0
  );
}

/** Unwrap DevTools response, API envelopes, or Next.js `data.data` nesting. */
export function normalizeDolUserTestRaw(raw: unknown): DolUserTestPayload {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid Dol JSON: expected an object.");
  }

  let cur: unknown = raw;
  for (let depth = 0; depth < 5; depth += 1) {
    if (hasTestSections(cur)) return cur;
    if (cur && typeof cur === "object" && "data" in cur) {
      cur = (cur as { data: unknown }).data;
      continue;
    }
    break;
  }

  if (hasTestSections(cur)) return cur;

  throw new Error(
    "Invalid Dol JSON: missing testSections[]. Copy DevTools → Network → user-test → Response (full JSON root).",
  );
}

export function parseDolUserTestJsonText(
  text: string,
  kenKeyOverride?: string,
): { kenKey: string; rows: Record<number, DolListeningReviewRow> } {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error("Empty JSON input.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    const hint =
      trimmed.startsWith("mkdir") || trimmed.startsWith("npm run")
        ? " File looks like shell commands — paste DevTools Response JSON instead."
        : "";
    throw new Error(
      `Invalid JSON: ${err instanceof Error ? err.message : err}.${hint}`,
    );
  }
  return parseDolUserTestJson(parsed, kenKeyOverride);
}

function normalizeAnswer(value: unknown, optionKey?: number): string[] {
  if (typeof value === "string" && value.trim()) return [value.trim()];
  if (typeof optionKey === "number") {
    return [String.fromCharCode(65 + optionKey)];
  }
  return [];
}

function mapTranscripts(exp?: DolExplanation): DolListeningReviewRow["transcripts"] {
  if (!exp?.transcripts?.length) return [];
  return exp.transcripts
    .filter((t) => typeof t.text === "string")
    .map((t) => ({
      startSec: t.startTimeInSeconds ?? 0,
      endSec: t.endTimeInSeconds ?? t.startTimeInSeconds ?? 0,
      text: t.text!.trim(),
      speaker: t.character?.name,
    }));
}

function evidenceFromExplanation(exp?: DolExplanation): string {
  const fromTranscripts = mapTranscripts(exp)
    .map((t) => t.text)
    .join(" ")
    .trim();
  if (fromTranscripts) return fromTranscripts;
  return "";
}

function rowFromExplanation(
  exp: DolExplanation | undefined,
  answer: string[],
  part: 1 | 2 | 3 | 4,
  questionType: string,
  dolSectionId?: string,
  dolTestId?: string,
): DolListeningReviewRow {
  const { keyword, trap } = extractKeywordsAndTraps(exp?.detailExplanation);
  const start = exp?.startTimeInSeconds;
  const end = exp?.endTimeInSeconds;
  return {
    answer,
    evidence: evidenceFromExplanation(exp),
    audioClip:
      start != null && end != null ? [start, end] : undefined,
    transcripts: mapTranscripts(exp),
    keyword,
    trap,
    part,
    questionType,
    dolSectionId,
    dolTestId,
  };
}

function ingestQuestion(
  q: DolQuestion,
  part: 1 | 2 | 3 | 4,
  out: Record<number, DolListeningReviewRow>,
  state: { qNum: number },
  dolSectionId?: string,
  dolTestId?: string,
): void {
  const questionType = q.type ?? "UNKNOWN";

  if (
    questionType === "TABLE_COMPLETION" ||
    questionType === "NOTE_FORM_COMPLETION_V2" ||
    questionType === "NOTE_FORM_COMPLETION"
  ) {
    for (const ca of q.correctAnswers ?? []) {
      state.qNum += 1;
      out[state.qNum] = rowFromExplanation(
        ca.explanation,
        normalizeAnswer(ca.value),
        part,
        questionType,
        dolSectionId,
        dolTestId,
      );
    }
    return;
  }

  if (questionType === "SINGLE_ANSWER" || questionType === "MULTIPLE_ANSWER") {
    state.qNum += 1;
    const options = q.correctOptions ?? [];
    const keys = options.map((o) => o.key).filter((k) => typeof k === "number") as number[];
    const answer =
      questionType === "MULTIPLE_ANSWER"
        ? keys.map((k) => String.fromCharCode(65 + k))
        : keys.length
          ? [String.fromCharCode(65 + keys[0]!)]
          : [];
    const exp = options[0]?.explanation ?? options.find((o) => o.explanation)?.explanation;
    out[state.qNum] = rowFromExplanation(
      exp,
      answer,
      part,
      questionType,
      dolSectionId,
      dolTestId,
    );
  }
}

export function parseDolUserTestPayload(
  payload: DolUserTestPayload,
  kenKeyOverride?: string,
): { kenKey: string; rows: Record<number, DolListeningReviewRow> } {
  const dolTestId = payload.test?.testID ?? "";
  const kenKey =
    kenKeyOverride ?? (dolTestId ? dolTestIdToKenKey(dolTestId) : null);

  if (!kenKey) {
    throw new Error(
      `Cannot map Dol test to Ken key (testID=${dolTestId || "missing"}). Pass setId/testId args.`,
    );
  }

  const rows: Record<number, DolListeningReviewRow> = {};
  const state = { qNum: 0 };

  for (let si = 0; si < (payload.testSections?.length ?? 0); si += 1) {
    const sec = payload.testSections![si]!;
    const part = Math.min(4, Math.max(1, si + 1)) as 1 | 2 | 3 | 4;
    for (const qg of sec.questionGroups ?? []) {
      for (const q of qg.questions ?? []) {
        ingestQuestion(q, part, rows, state, sec.testSectionId, dolTestId);
      }
    }
  }

  return { kenKey, rows };
}

export function mergeDolReviewMeta(
  existing: DolListeningReviewMeta,
  kenKey: string,
  rows: Record<number, DolListeningReviewRow>,
): DolListeningReviewMeta {
  return {
    ...existing,
    [kenKey]: {
      ...(existing[kenKey] ?? {}),
      ...rows,
    },
  };
}

export function parseDolUserTestJson(
  raw: unknown,
  kenKeyOverride?: string,
): { kenKey: string; rows: Record<number, DolListeningReviewRow> } {
  return parseDolUserTestPayload(normalizeDolUserTestRaw(raw), kenKeyOverride);
}
