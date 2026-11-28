import { buildReadingAnswerLocators } from "@/lib/reading-answer-locators";
import type { ReadingContentMap } from "@/lib/reading-content";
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

/** Walk test content and return the instruction of the innermost block that
 *  contains question `qNum` (word limits like "ONE WORD ONLY" live here). */
export function findInstructionForQuestion(root: unknown, qNum: number): string | undefined {
  const ref = new RegExp(`"(?:qNum|blank|questionNumber)":${qNum}(?!\\d)|"qNums":\\[[^\\]]*\\b${qNum}\\b`);
  let found: string | undefined;
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const child of node) walk(child);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (typeof obj.instruction === "string" && obj.instruction.trim()) {
      if (!ref.test(JSON.stringify(obj))) return;
      const sub = typeof obj.instructionSub === "string" ? obj.instructionSub.trim() : "";
      found = [obj.instruction.trim(), sub].filter(Boolean).join(" ");
    }
    for (const value of Object.values(obj)) walk(value);
  };
  walk(root);
  return found?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1000);
}

type LetterOption = { letter: string; text: string };

function isLetterOptionList(v: unknown): v is LetterOption[] {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.every(
      (o) =>
        o &&
        typeof o === "object" &&
        typeof (o as LetterOption).letter === "string" &&
        typeof (o as LetterOption).text === "string",
    )
  );
}

function questionTextOf(obj: Record<string, unknown>): string | undefined {
  if (typeof obj.text === "string" && obj.text.trim()) return obj.text.trim();
  if (typeof obj.textBefore === "string") {
    const after = typeof obj.textAfter === "string" ? obj.textAfter : "";
    return `${obj.textBefore} ____ ${after}`.replace(/\s+/g, " ").trim();
  }
  if (typeof obj.question === "string" && obj.question.trim()) return obj.question.trim();
  return undefined;
}

/** Generic fallback for question types without a dedicated hint (TFNG, MCQ,
 *  matching, sentence endings…): the question/statement text plus any A/B/C
 *  option list from the question or its enclosing block. */
export function findQuestionTextForQuestion(
  root: unknown,
  qNum: number,
): { hint?: string; options?: string } {
  let hint: string | undefined;
  let options: string | undefined;
  const fmt = (list: LetterOption[]) =>
    list.map((o) => `${o.letter}. ${o.text}`).join("\n");

  const walk = (node: unknown, blockOptions: string | undefined): boolean => {
    if (!node || typeof node !== "object") return false;
    if (Array.isArray(node)) {
      return node.some((child) => walk(child, blockOptions));
    }
    const obj = node as Record<string, unknown>;
    // Option lists declared on this object apply to everything beneath it.
    let scoped = blockOptions;
    for (const [key, value] of Object.entries(obj)) {
      if (key !== "questions" && isLetterOptionList(value)) {
        scoped = fmt(value);
        break;
      }
    }
    const matches =
      obj.qNum === qNum ||
      (Array.isArray(obj.qNums) && (obj.qNums as unknown[]).includes(qNum));
    if (matches) {
      const text = questionTextOf(obj);
      if (text) {
        hint = text;
        options = scoped;
        return true;
      }
    }
    return Object.values(obj).some((value) => walk(value, scoped));
  };
  walk(root, undefined);
  return {
    hint: hint?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1500),
    options: options?.slice(0, 3000),
  };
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
  /** Transcript HTML for the question's part (the page loads it per part). */
  transcriptHtml?: string | null;
}): IeltsQuestionTutorContextPayload {
  const part = listeningPartForQuestion(input.questionNumber);
  const transcriptHtml = input.transcriptHtml;
  const partNode = input.partContent?.[`part${part}` as keyof PartContentMap];
  const generic = findQuestionTextForQuestion(partNode, input.questionNumber);
  const questionHint =
    hintFromPartContent(input.partContent ?? null, input.questionNumber) ?? generic.hint;

  return {
    skill: "listening",
    setId: input.setId,
    testId: input.testId,
    questionNumber: input.questionNumber,
    part,
    testLabel: input.testLabel,
    questionHint,
    instruction: findInstructionForQuestion(partNode, input.questionNumber),
    options: generic.options,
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
  const blocks = input.content?.parts?.[part]?.blocks;
  const generic = findQuestionTextForQuestion(blocks, input.questionNumber);

  return {
    skill: "reading",
    setId: input.setId,
    testId: input.testId,
    questionNumber: input.questionNumber,
    part,
    testLabel: input.testLabel,
    questionHint: locators[input.questionNumber] ?? generic.hint,
    instruction: findInstructionForQuestion(blocks, input.questionNumber),
    options: generic.options,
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
    ctx.instruction ? `Instructions: ${ctx.instruction}` : null,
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
