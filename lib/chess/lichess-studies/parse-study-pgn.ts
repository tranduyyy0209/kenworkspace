import { Chess } from "chess.js";

import { STARTING_FEN } from "@/lib/chess/analysis/wintrchess/constants/pieces";
import { preprocessStudyPgn } from "@/lib/chess/lichess-studies/lichess-fetch";

import type { ParsedStudyChapter, StudyChapterSummary } from "./types";

const STUDY_ID_RE = /^[a-zA-Z0-9]{8}$/;
const CHAPTER_ID_RE = /^[a-zA-Z0-9]{8}$/;

export function isStudyId(value: string): boolean {
  return STUDY_ID_RE.test(value);
}

export function isChapterId(value: string): boolean {
  return CHAPTER_ID_RE.test(value);
}

/** Parse `lichess.org/study/ID` or `lichess.org/study/ID/chapterId` from user input. */
export function parseStudyInput(raw: string): { studyId: string; chapterId?: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(
    /(?:https?:\/\/)?(?:www\.)?lichess\.org\/study\/([a-zA-Z0-9]{8})(?:\/([a-zA-Z0-9]{8}))?/i,
  );
  if (urlMatch) {
    return { studyId: urlMatch[1], chapterId: urlMatch[2] };
  }

  const parts = trimmed.split(/[/?#\s]+/).filter(Boolean);
  if (parts.length === 1 && isStudyId(parts[0])) return { studyId: parts[0] };
  if (parts.length === 2 && isStudyId(parts[0]) && isChapterId(parts[1])) {
    return { studyId: parts[0], chapterId: parts[1] };
  }
  return null;
}

export function parsePgnHeaders(block: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const re = /^\[([A-Za-z0-9_]+)\s+"([^"]*)"\]/gm;
  let match: RegExpExecArray | null;
  while ((match = re.exec(block)) !== null) {
    headers[match[1]] = match[2];
  }
  return headers;
}

/** Split a multi-chapter Lichess study export into per-chapter PGN blocks. */
export function splitStudyPgn(pgn: string): string[] {
  const trimmed = pgn.trim();
  if (!trimmed) return [];
  return trimmed
    .split(/\n\n(?=\[Event )/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function chapterIdFromUrl(url: string | undefined, fallbackIndex: number): string {
  if (url) {
    const m = url.match(/\/study\/[a-zA-Z0-9]{8}\/([a-zA-Z0-9]{8})/i);
    if (m) return m[1];
  }
  return `chapter-${fallbackIndex}`;
}

function stripLichessGlyphs(comment: string): string {
  return comment
    .replace(/\{\s*\[%cal[^\}]*\]\s*\}/g, "")
    .replace(/\{\s*\[%csl[^\}]*\]\s*\}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Extract short variation snippets for optional side reading. */
function extractVariationSnippets(body: string): string[] {
  const snippets: string[] = [];
  let depth = 0;
  let start = -1;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "(") {
      if (depth === 0) start = i + 1;
      depth++;
    } else if (ch === ")") {
      depth = Math.max(0, depth - 1);
      if (depth === 0 && start >= 0) {
        const inner = body.slice(start, i).trim();
        if (inner.length > 4) snippets.push(inner);
        start = -1;
      }
    }
  }
  return snippets.slice(0, 12);
}

/** Lichess studies often use diagram FENs without one or both kings. */
export function needsSkipValidation(fen: string): boolean {
  try {
    new Chess(fen);
    return false;
  } catch {
    return true;
  }
}

export function createStudyBoard(fen: string): Chess {
  return new Chess(fen, { skipValidation: needsSkipValidation(fen) });
}

function stripPgnHeaderBlock(pgn: string): string {
  return pgn
    .replace(/^\[[^\]]*\]\s*/gm, "")
    .trim();
}

/** Remove parenthesized variations — keep mainline tokens only. */
function stripVariationsFromMovetext(movetext: string): string {
  let out = "";
  let depth = 0;
  for (const ch of movetext) {
    if (ch === "(") {
      depth++;
      continue;
    }
    if (ch === ")") {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth === 0) out += ch;
  }
  return out;
}

const STUDY_SAN_RE =
  /^(O-O(?:-O)?|[NBRQK]?[a-h]?[1-8]?x?[a-h][1-8](?:=[NBRQ])?[+#]?|\*)/;

function parseStudyMovetext(
  board: Chess,
  movetext: string,
): { mainlineSans: string[]; commentsByFen: Map<string, string> } {
  const mainlineSans: string[] = [];
  const commentsByFen = new Map<string, string>();

  const stripped = stripVariationsFromMovetext(movetext);
  let i = 0;

  const appendComment = (raw: string) => {
    const text = stripLichessGlyphs(raw);
    if (!text) return;
    const fen = board.fen();
    const prev = commentsByFen.get(fen);
    commentsByFen.set(fen, prev ? `${prev}\n\n${text}` : text);
  };

  while (i < stripped.length) {
    const rest = stripped.slice(i);

    if (/^\s/.test(rest)) {
      i += rest.match(/^\s+/)![0].length;
      continue;
    }

    if (rest[0] === "{") {
      const end = stripped.indexOf("}", i);
      if (end < 0) break;
      appendComment(stripped.slice(i + 1, end));
      i = end + 1;
      continue;
    }

    const num = rest.match(/^(\d+)\.+/);
    if (num) {
      i += num[0].length;
      continue;
    }

    if (rest.startsWith("$")) {
      const nag = rest.match(/^\$\d+/);
      if (nag) {
        i += nag[0].length;
        continue;
      }
    }

    const san = rest.match(STUDY_SAN_RE);
    if (san) {
      if (san[1] === "*") break;
      try {
        const move = board.move(san[1], { strict: false });
        if (move) mainlineSans.push(move.san);
      } catch {
        break;
      }
      i += san[1].length;
      continue;
    }

    i += 1;
  }

  return { mainlineSans, commentsByFen };
}

function buildMainlineFens(initialFen: string, sans: string[]): string[] {
  const board = createStudyBoard(initialFen);
  const fens = [board.fen()];
  for (const san of sans) {
    try {
      const applied = board.move(san, { strict: false });
      if (!applied) break;
      fens.push(board.fen());
    } catch {
      break;
    }
  }
  return fens;
}

/** Fast chapter list — headers only, no chess.js (for large studies). */
export function listChaptersFromStudyPgnFast(
  studyPgn: string,
  studyId?: string,
): StudyChapterSummary[] {
  return splitStudyPgn(studyPgn).map((block, i) => {
    const headers = parsePgnHeaders(block);
    const sid =
      headers.ChapterURL?.match(/\/study\/([a-zA-Z0-9]{8})/i)?.[1] ??
      studyId ??
      "unknown";
    return {
      id: chapterIdFromUrl(headers.ChapterURL, i),
      name: headers.ChapterName || headers.Event || `Chapter ${i + 1}`,
      studyName: headers.StudyName || headers.Event || "Study",
      studyId: sid,
      fen: headers.FEN || STARTING_FEN,
      chapterMode: headers.ChapterMode,
      chapterUrl: headers.ChapterURL || `https://lichess.org/study/${sid}`,
      moveCount: 0,
    };
  });
}

export function summarizeChapterFromPgn(
  chapterPgn: string,
  index: number,
  studyIdFallback?: string,
): StudyChapterSummary {
  const headers = parsePgnHeaders(chapterPgn);
  const initialFen = headers.FEN || STARTING_FEN;
  const studyId =
    headers.ChapterURL?.match(/\/study\/([a-zA-Z0-9]{8})/i)?.[1] ??
    studyIdFallback ??
    "unknown";

  let moveCount = 0;
  try {
    const movetext = stripPgnHeaderBlock(preprocessStudyPgn(chapterPgn));
    const board = createStudyBoard(initialFen);
    moveCount = parseStudyMovetext(board, movetext).mainlineSans.length;
  } catch {
    moveCount = 0;
  }

  return {
    id: chapterIdFromUrl(headers.ChapterURL, index),
    name: headers.ChapterName || headers.Event || `Chapter ${index + 1}`,
    studyName: headers.StudyName || headers.Event || "Study",
    studyId,
    fen: initialFen,
    chapterMode: headers.ChapterMode,
    chapterUrl: headers.ChapterURL || `https://lichess.org/study/${studyId}`,
    moveCount,
  };
}

export function listChaptersFromStudyPgn(
  studyPgn: string,
  studyId?: string,
): StudyChapterSummary[] {
  return splitStudyPgn(studyPgn).map((block, i) =>
    summarizeChapterFromPgn(block, i, studyId),
  );
}

export function parseChapterPgn(chapterPgn: string, index = 0): ParsedStudyChapter {
  const processed = preprocessStudyPgn(chapterPgn);
  const headers = parsePgnHeaders(processed);
  const initialFen = headers.FEN || STARTING_FEN;
  const studyId =
    headers.ChapterURL?.match(/\/study\/([a-zA-Z0-9]{8})/i)?.[1] ?? "unknown";

  const summary: StudyChapterSummary = {
    id: chapterIdFromUrl(headers.ChapterURL, index),
    name: headers.ChapterName || headers.Event || `Chapter ${index + 1}`,
    studyName: headers.StudyName || headers.Event || "Study",
    studyId,
    fen: initialFen,
    chapterMode: headers.ChapterMode,
    chapterUrl: headers.ChapterURL || `https://lichess.org/study/${studyId}`,
    moveCount: 0,
  };

  const movetext = stripPgnHeaderBlock(processed);
  const board = createStudyBoard(initialFen);
  const { mainlineSans, commentsByFen } = parseStudyMovetext(board, movetext);
  summary.moveCount = mainlineSans.length;

  const bodyStart = processed.indexOf("\n\n");
  const body = bodyStart >= 0 ? processed.slice(bodyStart) : processed;
  const variationSnippets = extractVariationSnippets(body).map(stripLichessGlyphs);

  return {
    summary,
    initialFen,
    mainlineSans,
    fens: buildMainlineFens(initialFen, mainlineSans),
    commentsByFen,
    variationSnippets,
  };
}

export function findChapterBlock(
  studyPgn: string,
  chapterId: string,
): { block: string; index: number } | null {
  const blocks = splitStudyPgn(studyPgn);
  for (let i = 0; i < blocks.length; i++) {
    const summary = summarizeChapterFromPgn(blocks[i], i);
    if (summary.id === chapterId) return { block: blocks[i], index: i };
  }
  return null;
}
