import { buildReadingAnswerLocators } from "@/lib/reading-content";
import type { ReadingContentMap } from "@/lib/reading-content";
import { getListeningTranscriptHtml } from "@/lib/listening-transcripts";
import type { PartContentMap, Part1CellPart } from "@/lib/listening-part-content";
import type { IeltsQuestionTutorContextPayload } from "@/lib/ielts-question-tutor-types";

const MAX_PASSAGE_CHARS = 10_000;

export function stripHtmlToPlain(html: string, maxChars = MAX_PASSAGE_CHARS): string {
  const plain = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > maxChars ? `${plain.slice(0, maxChars)}…` : plain;
}

export function listeningPartForQuestion(qNum: number): 1 | 2 | 3 | 4 {
  const part = Math.floor((qNum - 1) / 10) + 1;
  return Math.min(4, Math.max(1, part)) as 1 | 2 | 3 | 4;
}

export function readingPartForQuestion(qNum: number): 1 | 2 | 3 {
  if (qNum <= 13) return 1;
  if (qNum <= 26) return 2;
  return 3;
}

function contextAroundBlank(parts: Array<{ text?: string; blank?: number }>, qNum: number): string {
  let before = "";
  for (const part of parts) {
    if ("text" in part && part.text) {
      before += part.text;
      continue;
    }
    if ("blank" in part && part.blank === qNum) {
      return before.replace(/\s+/g, " ").trim().slice(-220);
    }
    if ("blank" in part) {
      before = "";
    }
  }
  return "";
}

function plainTextFromCellParts(parts: Part1CellPart[]): string {
  return parts
    .map((part) => ("text" in part ? part.text : ""))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

const TABLE_CELL_KEYS = [
  "name",
  "location",
  "reason",
  "other",
  "costs",
  "notes",
] as const;

function columnLabelForCellKey(
  key: (typeof TABLE_CELL_KEYS)[number],
  columns: string[] | undefined,
): string {
  const idx = TABLE_CELL_KEYS.indexOf(key);
  if (columns && idx >= 0 && idx < columns.length) return columns[idx]!;
  return key;
}

function hintFromTableRows(
  rows: Array<Partial<Record<(typeof TABLE_CELL_KEYS)[number], Part1CellPart[]>>>,
  columns: string[] | undefined,
  title: string | undefined,
  qNum: number,
): string | undefined {
  for (const row of rows) {
    for (const key of TABLE_CELL_KEYS) {
      const parts = row[key];
      if (!parts?.length) continue;
      const before = contextAroundBlank(parts, qNum);
      if (before.length <= 8) continue;

      const lines = [
        title ? `Table: ${title}` : null,
        plainTextFromCellParts(row.name ?? [])
          ? `Row: ${plainTextFromCellParts(row.name ?? [])}`
          : null,
        `Column (${columnLabelForCellKey(key, columns)}): …${before} [${qNum}]`,
      ].filter(Boolean);
      return lines.join("\n");
    }
  }
  return undefined;
}

function hintFromPartContent(partContent: PartContentMap | null, qNum: number): string | undefined {
  if (!partContent) return undefined;

  for (const partNum of [1, 2, 3, 4] as const) {
    const part = partContent[`part${partNum}` as keyof PartContentMap];
    if (!part || typeof part !== "object") continue;

    const p = part as Record<string, unknown>;

    const singleChoice = p.singleChoice as
      | { questions?: Array<{ qNum: number; text: string; options?: Array<{ letter: string; text: string }> }> }
      | undefined;
    if (singleChoice?.questions) {
      const q = singleChoice.questions.find((row) => row.qNum === qNum);
      if (q) {
        const opts =
          q.options?.map((o) => `${o.letter}. ${o.text}`).join("\n") ?? "";
        return opts ? `${q.text}\n${opts}` : q.text;
      }
    }

    const chooseTwoBlocks = p.chooseTwoBlocks as
      | Array<{
          qNums: number[];
          instruction?: string;
          question: string;
          options?: Array<{ letter: string; text: string }>;
        }>
      | undefined;
    if (chooseTwoBlocks) {
      const block = chooseTwoBlocks.find((b) => b.qNums.includes(qNum));
      if (block) {
        const opts =
          block.options?.map((o) => `${o.letter}. ${o.text}`).join("\n") ?? "";
        const pairLabel =
          block.qNums.length >= 2
            ? `Choose TWO (questions ${block.qNums.join(" & ")})`
            : "Choose TWO";
        return opts
          ? `${pairLabel}\n${block.question}\n${opts}`
          : `${pairLabel}\n${block.question}`;
      }
    }

    const notes = p.notes as
      | { sections?: Array<{ content?: Array<{ text?: string; blank?: number }> }> }
      | undefined;
    if (notes?.sections) {
      for (const section of notes.sections) {
        const hint = contextAroundBlank(section.content ?? [], qNum);
        if (hint.length > 8) return hint;
      }
    }

    if (p.sections && Array.isArray(p.sections)) {
      for (const section of p.sections as Array<{ content?: Array<{ text?: string; blank?: number }> }>) {
        const hint = contextAroundBlank(section.content ?? [], qNum);
        if (hint.length > 8) return hint;
      }
    }

    if (p.rows && Array.isArray(p.rows)) {
      const hint = hintFromTableRows(
        p.rows as Array<Partial<Record<(typeof TABLE_CELL_KEYS)[number], Part1CellPart[]>>>,
        Array.isArray(p.columns) ? (p.columns as string[]) : undefined,
        typeof p.title === "string" ? p.title : undefined,
        qNum,
      );
      if (hint) return hint;
    }

    const nestedTable = p.table as
      | {
          title?: string;
          columns?: string[];
          rows?: Array<Partial<Record<(typeof TABLE_CELL_KEYS)[number], Part1CellPart[]>>>;
        }
      | undefined;
    if (nestedTable?.rows) {
      const hint = hintFromTableRows(
        nestedTable.rows,
        nestedTable.columns,
        nestedTable.title,
        qNum,
      );
      if (hint) return hint;
    }

    const tableCompletion = p.tableCompletion as
      | {
          title?: string;
          columns?: string[];
          rows?: Array<Partial<Record<(typeof TABLE_CELL_KEYS)[number], Part1CellPart[]>>>;
        }
      | undefined;
    if (tableCompletion?.rows) {
      const hint = hintFromTableRows(
        tableCompletion.rows,
        tableCompletion.columns,
        tableCompletion.title,
        qNum,
      );
      if (hint) return hint;
    }
  }

  return undefined;
}

export function buildListeningQuestionTutorContext(input: {
  setId: string;
  testId: string;
  questionNumber: number;
  userAnswer?: string;
  correctAnswer?: string;
  bundledEvidence?: string;
  partContent?: PartContentMap | null;
  testLabel?: string;
}): IeltsQuestionTutorContextPayload {
  const part = listeningPartForQuestion(input.questionNumber);
  const transcriptHtml = getListeningTranscriptHtml(input.setId, input.testId, part);
  const questionHint = hintFromPartContent(input.partContent ?? null, input.questionNumber);

  return {
    skill: "listening",
    setId: input.setId,
    testId: input.testId,
    questionNumber: input.questionNumber,
    part,
    testLabel: input.testLabel,
    questionHint,
    userAnswer:
      typeof input.userAnswer === "string"
        ? input.userAnswer.trim() || "(blank)"
        : input.userAnswer != null
          ? String(input.userAnswer).trim() || "(blank)"
          : "(blank)",
    correctAnswer: input.correctAnswer?.trim(),
    passageOrTranscript: transcriptHtml
      ? stripHtmlToPlain(transcriptHtml)
      : undefined,
    bundledEvidence: input.bundledEvidence?.trim() || undefined,
  };
}

export function buildReadingQuestionTutorContext(input: {
  setId: string;
  testId: string;
  questionNumber: number;
  userAnswer?: string;
  correctAnswer?: string;
  bundledEvidence?: string;
  content?: ReadingContentMap | null;
  testLabel?: string;
}): IeltsQuestionTutorContextPayload {
  const part = readingPartForQuestion(input.questionNumber);
  const passage = input.content?.passages?.find((p) => p.part === part);
  const locators = buildReadingAnswerLocators(input.content ?? null, part);

  return {
    skill: "reading",
    setId: input.setId,
    testId: input.testId,
    questionNumber: input.questionNumber,
    part,
    testLabel: input.testLabel,
    questionHint: locators[input.questionNumber],
    userAnswer:
      typeof input.userAnswer === "string"
        ? input.userAnswer.trim() || "(blank)"
        : input.userAnswer != null
          ? String(input.userAnswer).trim() || "(blank)"
          : "(blank)",
    correctAnswer: input.correctAnswer?.trim(),
    passageOrTranscript: passage?.content?.trim()
      ? passage.content.trim().slice(0, MAX_PASSAGE_CHARS)
      : undefined,
    bundledEvidence: input.bundledEvidence?.trim() || undefined,
  };
}

export function formatQuestionTutorContextBlock(
  ctx: IeltsQuestionTutorContextPayload,
): string {
  const lines = [
    `Skill: IELTS ${ctx.skill}`,
    ctx.testLabel ? `Test: ${ctx.testLabel}` : `Test: ${ctx.setId} ${ctx.testId}`,
    ctx.part != null ? `Part/section: ${ctx.part}` : null,
    `Question: ${ctx.questionNumber}`,
    ctx.questionHint ? `Question context: ${ctx.questionHint}` : null,
    ctx.options ? `Options:\n${ctx.options}` : null,
    ctx.userAnswer != null ? `Student answer: ${ctx.userAnswer}` : null,
    ctx.correctAnswer ? `Correct answer: ${ctx.correctAnswer}` : null,
    ctx.bundledEvidence ? `Reference explanation/evidence: ${ctx.bundledEvidence}` : null,
    ctx.passageOrTranscript
      ? ctx.skill === "listening"
        ? `Transcript (part ${ctx.part ?? "?"}):\n${ctx.passageOrTranscript}`
        : `Passage (part ${ctx.part ?? "?"}):\n${ctx.passageOrTranscript}`
      : null,
  ].filter(Boolean);
  return lines.join("\n\n");
}
