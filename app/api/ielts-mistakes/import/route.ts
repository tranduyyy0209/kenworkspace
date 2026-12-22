import { NextResponse } from "next/server";
import { forgetSpellingSeed } from "@/lib/ielts-mistakes/spelling.server";
import * as XLSX from "xlsx";
import { db, dbErrorResponse, requireUser, apiError } from "@/lib/ielts-mistakes/db.server";
import { canRedoQuestions } from "@/lib/ielts-mistakes/answer-key.server";
import { parseMistakeSheet, type ParsedSheetMistake, type SheetRow } from "@/lib/ielts-mistakes/import-sheet";
import { CARD_DAILY_LIMIT, REDO_DAILY_LIMIT } from "@/lib/ielts-mistakes/schedule";
import { formatMistakeWhere } from "@/lib/ielts-mistakes/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BYTES = 5 * 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The sheet with the most rows that has a "Kỹ năng"/"Skill" column. */
function pickMistakeSheet(wb: XLSX.WorkBook): SheetRow[] {
  let best: SheetRow[] = [];
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<SheetRow>(wb.Sheets[name], { defval: null });
    const header = Object.keys(rows[0] ?? {}).map((k) => k.toLowerCase());
    const looksRight = header.some((k) => k.includes("kỹ năng") || k.includes("ky nang") || k === "skill");
    if (looksRight && rows.length > best.length) best = rows;
  }
  return best;
}

/** Redo order: rule mistakes first (most to learn from), paraphrase / vocab last;
 *  Reading and Listening interleaved so no day is all one skill. */
function redoOrder(list: ParsedSheetMistake[]): ParsedSheetMistake[] {
  const rank = (m: ParsedSheetMistake) =>
    m.category === "paraphrase" || m.category === "vocab" ? 1 : 0;
  const bySkill = (skill: string, r: number) => list.filter((m) => m.skill === skill && rank(m) === r);
  const out: ParsedSheetMistake[] = [];
  for (const r of [0, 1]) {
    const a = bySkill("reading", r);
    const b = bySkill("listening", r);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i]) out.push(a[i]);
      if (b[i]) out.push(b[i]);
    }
  }
  return out;
}

/**
 * POST multipart/form-data { file } — import the old "Bảng lỗi IELTS" sheet.
 * Idempotent: rows already imported (same import key) are skipped.
 * Redo questions and new cards are spread over the coming days so the first
 * day is not a wall of 100 questions.
 */
export async function POST(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  forgetSpellingSeed(user.id);

  let rows: SheetRow[];
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof Blob) || file.size === 0) {
      return apiError("file_required", 400);
    }
    if (file.size > MAX_BYTES) {
      return apiError("file_too_large", 400);
    }
    const wb = XLSX.read(Buffer.from(await file.arrayBuffer()), { type: "buffer" });
    rows = pickMistakeSheet(wb);
  } catch (e) {
    console.warn("[ielts-mistakes] import read failed", e);
    return apiError("file_unreadable", 400);
  }

  const parsed = parseMistakeSheet(rows);
  if (parsed.mistakes.length === 0) {
    return apiError("no_rows", 400);
  }

  try {
    // Skip rows that were imported before, so re-importing never duplicates or reschedules.
    const keys = parsed.mistakes.map((m) => m.importKey);
    const { data: existing, error: existErr } = await db()
      .from("ielts_mistakes")
      .select("id,import_key")
      .eq("user_id", user.id)
      .in("import_key", keys);
    if (existErr) throw existErr;
    const existingKeys = new Set((existing ?? []).map((r) => r.import_key as string));
    const fresh = parsed.mistakes.filter((m) => !existingKeys.has(m.importKey));

    const now = Date.now();
    const redoable = new Set(
      fresh.filter((m) => canRedoQuestions(m.skill, m.setId, m.testId, m.questionNumbers)),
    );
    const dueByKey = new Map<string, string>();
    redoOrder([...redoable]).forEach((m, i) => {
      dueByKey.set(m.importKey, new Date(now + Math.floor(i / REDO_DAILY_LIMIT) * DAY_MS).toISOString());
    });

    const insertRows = fresh.map((m) => ({
      user_id: user.id,
      skill: m.skill,
      set_id: m.setId,
      test_id: m.testId,
      part: m.part,
      question_numbers: m.questionNumbers,
      category: m.category,
      note: m.note,
      fix: m.fix,
      target_word: m.targetWord,
      redo_stage: 0,
      redo_due_at: dueByKey.get(m.importKey) ?? null,
      source: "import",
      import_key: m.importKey,
    }));

    const idByKey = new Map<string, string>();
    for (let i = 0; i < insertRows.length; i += 200) {
      const { data, error } = await db()
        .from("ielts_mistakes")
        .upsert(insertRows.slice(i, i + 200), {
          onConflict: "user_id,import_key",
          ignoreDuplicates: true,
        })
        .select("id,import_key");
      if (error) throw error;
      for (const r of data ?? []) idByKey.set(r.import_key as string, r.id as string);
    }

    // Cards from fresh rows only, also spread out: CARD_DAILY_LIMIT new cards a day.
    const cardRows: Record<string, unknown>[] = [];
    for (const m of fresh) {
      m.cards.forEach((c, j) => {
        cardRows.push({
          user_id: user.id,
          mistake_id: idByKey.get(m.importKey) ?? null,
          front: c.front,
          back: c.back,
          context: formatMistakeWhere(m).slice(0, 300),
          import_key: `${m.importKey}:${j}`,
        });
      });
    }
    cardRows.forEach((row, i) => {
      row.due_at = new Date(now + Math.floor(i / CARD_DAILY_LIMIT) * DAY_MS).toISOString();
    });
    let cardsInserted = 0;
    for (let i = 0; i < cardRows.length; i += 200) {
      const { data, error } = await db()
        .from("ielts_paraphrase_cards")
        .upsert(cardRows.slice(i, i + 200), {
          onConflict: "user_id,import_key",
          ignoreDuplicates: true,
        })
        .select("id");
      if (error) throw error;
      cardsInserted += data?.length ?? 0;
    }

    return NextResponse.json({
      total: parsed.mistakes.length,
      inserted: idByKey.size,
      alreadyImported: existingKeys.size,
      redoable: [...redoable].filter((m) => idByKey.has(m.importKey)).length,
      cardsInserted,
      skippedRows: parsed.skippedRows,
    });
  } catch (e) {
    return dbErrorResponse("import", e);
  }
}
