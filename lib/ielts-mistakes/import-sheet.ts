/**
 * Parse the user's old "Bảng lỗi IELTS" spreadsheet rows into mistakes and
 * paraphrase cards. Pure (no I/O) so it can be reasoned about and re-run.
 *
 * Columns: Kỹ năng | Đề | Part | Câu | Loại lỗi | Ghi chú | Vì sao mình sai | Đã ôn | Trick | Từ cần nhớ
 */
import { createHash } from "node:crypto";
import type { IeltsMistakeCategory } from "@/lib/ielts-mistakes/rules";
import { splitParaphraseNote, spellingWordFrom, type ParaphrasePair } from "@/lib/ielts-mistakes/paraphrase-split";
import { questionRangeForPart, type IeltsMistakeSkill } from "@/lib/ielts-mistakes/types";
import { parseQuestionNumbers, parseTestLabel } from "@/lib/ielts-mistakes/parse";

export type SheetRow = Record<string, unknown>;

export type ParsedSheetMistake = {
  importKey: string;
  skill: IeltsMistakeSkill;
  setId: string | null;
  testId: string | null;
  part: number | null;
  questionNumbers: number[];
  category: IeltsMistakeCategory;
  note: string;
  fix: string;
  targetWord: string;
  cards: ParaphrasePair[];
};

export type ParsedSheet = {
  mistakes: ParsedSheetMistake[];
  /** Rows that could not be read at all (missing skill / empty), 1-based sheet row numbers. */
  skippedRows: number[];
};

function str(v: unknown): string {
  if (v == null) return "";
  return String(v).replace(/\s+/g, " ").trim();
}

/** Case/diacritic-tolerant column lookup ("Kỹ năng", "ky nang", …). */
function col(row: SheetRow, ...names: string[]): string {
  const want = names.map(fold);
  for (const [k, v] of Object.entries(row)) {
    if (want.includes(fold(k))) return str(v);
  }
  return "";
}

function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function parseSkill(raw: string): IeltsMistakeSkill | null {
  const f = fold(raw);
  if (f.startsWith("read")) return "reading";
  if (f.startsWith("listen")) return "listening";
  if (f.startsWith("writ")) return "writing";
  if (f.startsWith("speak")) return "speaking";
  return null;
}

function parsePart(raw: string): number | null {
  const m = raw.match(/(\d)/);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 4 ? n : null;
}

/** Map the old "Loại lỗi" + "Trick" text onto one of the 8 rules (or a card category). */
export function categoryFromSheet(errorType: string, trick: string): IeltsMistakeCategory {
  const t = fold(errorType);
  const tr = trick.toUpperCase();
  if (t.includes("paraphrase")) return "paraphrase";
  if (t.includes("tuvungmoi") || t === "vocab") return "vocab";
  if (t.includes("thongtinthem") || t.includes("khongduynhat")) return "tfng-false";
  if (t.includes("falsevsnotgiven") || t.includes("tfng")) {
    if (/NOT GIVEN/.test(tr)) return "tfng-not-given";
    if (/\bTRUE\b/.test(tr)) return "tfng-same-words";
    return "tfng-false";
  }
  if (t.includes("baybut") || t.includes("actually")) return "but-actually";
  if (t.includes("kehoach")) return "plan-vs-done";
  if (t.includes("nhamdoituong") || t.includes("chitiet")) {
    return /SỐ DỄ NHẦM|SO DE NHAM|TEEN|-TY/.test(tr) ? "numbers" : "question-focus";
  }
  if (t.includes("soit") || t.includes("sonhieu") || t.includes("chinhta") || t.includes("tugannam")) {
    return "final-check";
  }
  if (t.includes("tuloai") || t.includes("maotu") || t.includes("scan")) return "question-focus";
  return "other";
}

function importKeyFor(parts: string[]): string {
  return createHash("sha1").update(parts.join("\u0001")).digest("hex").slice(0, 32);
}

export function parseMistakeSheet(rows: SheetRow[]): ParsedSheet {
  const mistakes: ParsedSheetMistake[] = [];
  const skippedRows: number[] = [];
  const seenKeys = new Set<string>();

  rows.forEach((row, i) => {
    const skillRaw = col(row, "Kỹ năng", "Skill");
    const skill = parseSkill(skillRaw);
    const testRaw = col(row, "Đề", "Test");
    const partRaw = col(row, "Part");
    const qRaw = col(row, "Câu", "Question", "Q");
    const errorType = col(row, "Loại lỗi", "Type");
    const note = col(row, "Ghi chú", "Note");
    const why = col(row, "Vì sao mình sai", "Why");
    const trick = col(row, "Trick", "Fix");
    const remember = col(row, "Từ cần nhớ", "Remember");

    if (!skill || (!note && !remember && !errorType)) {
      // Header-like or empty rows are silently ignored; real rows without a skill are reported.
      if (note || remember || errorType) skippedRows.push(i + 2);
      return;
    }

    const { setId, testId } = parseTestLabel(testRaw);
    let part = parsePart(partRaw);
    let questionNumbers = parseQuestionNumbers(qRaw);

    // Numbers outside the part's range are relative to the part ("P2, câu 3" = Q13 in Listening).
    if (part && questionNumbers.length) {
      const range = questionRangeForPart(skill, part);
      if (range && questionNumbers.every((q) => q < range[0] || q > range[1])) {
        const shifted = questionNumbers.map((q) => q + range[0] - 1);
        if (shifted.every((q) => q >= range[0] && q <= range[1])) questionNumbers = shifted;
      }
    }
    if (!part && questionNumbers.length && (skill === "reading" || skill === "listening")) {
      const q = questionNumbers[0];
      part = skill === "reading" ? (q <= 13 ? 1 : q <= 26 ? 2 : 3) : Math.ceil(q / 10);
    }

    const category = categoryFromSheet(errorType, trick);
    const cards =
      category === "paraphrase" || category === "vocab"
        ? splitParaphraseNote(remember || note)
        : [];
    const targetWord =
      category === "final-check" ? spellingWordFrom(remember) : "";

    const importKey = importKeyFor([skill, testRaw, partRaw, qRaw, errorType, note]);
    if (seenKeys.has(importKey)) return; // the same row twice in the sheet
    seenKeys.add(importKey);

    mistakes.push({
      importKey,
      skill,
      setId,
      testId,
      part,
      questionNumbers,
      category,
      note: [note, why].filter(Boolean).join(" — ").slice(0, 2000),
      fix: trick.slice(0, 1000),
      targetWord,
      cards,
    });
  });

  return { mistakes, skippedRows };
}
