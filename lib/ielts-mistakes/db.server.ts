import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthUser, type AuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";
import { IELTS_MISTAKE_CATEGORIES } from "@/lib/ielts-mistakes/rules";
import {
  IELTS_MISTAKE_SKILLS,
  IELTS_PARAPHRASE_CARD_SELECT,
  IELTS_PARAPHRASE_CARD_SELECT_BASE,
} from "@/lib/ielts-mistakes/types";

export const db = () => supabaseForUserData();

/**
 * Whether ielts_paraphrase_cards has the meaning / refined_at columns (added
 * 2026-12-16). Until the SQL is run, cards keep working without them.
 * A "yes" is cached for good; a "no" is re-checked after a minute.
 */
let cardColumnsCache: { ok: boolean; at: number } | null = null;

export async function cardsHaveRefineColumns(): Promise<boolean> {
  if (cardColumnsCache && (cardColumnsCache.ok || Date.now() - cardColumnsCache.at < 60_000)) {
    return cardColumnsCache.ok;
  }
  const { error } = await db().from("ielts_paraphrase_cards").select("meaning,refined_at").limit(1);
  const ok = !error;
  cardColumnsCache = { ok, at: Date.now() };
  return ok;
}

/** The card columns to select: with meaning / refined_at when they exist. */
export async function cardSelect(): Promise<string> {
  return (await cardsHaveRefineColumns()) ? IELTS_PARAPHRASE_CARD_SELECT : IELTS_PARAPHRASE_CARD_SELECT_BASE;
}

/**
 * Error codes the client translates (see mistakes-i18n `err_*`). The English
 * message is only a fallback for logs and unknown clients.
 */
const MISTAKE_API_ERRORS = {
  unauthorized: "Please log in.",
  missing_table:
    "The mistake log tables don't exist yet. Run scripts/sql/ielts_mistakes.sql in the Supabase SQL editor.",
  server_error: "Server error, please try again.",
  invalid: "Invalid data.",
  not_found: "Not found.",
  nothing_to_save: "Nothing to save.",
  card_front_required: "The card needs a front side.",
  question_missing_info: "Missing question details.",
  no_answer_key: "The app has no answer key for this question.",
  question_load_failed: "Couldn't load the question.",
  no_speech: "No clear speech in the recording.",
  file_required: "Choose an Excel file to import.",
  file_too_large: "File too large (max 5 MB).",
  file_unreadable: "Couldn't read the file. Choose an .xlsx file.",
  no_rows: "No mistake rows found in the file.",
  openai_not_configured: "OpenAI is not configured.",
  suggest_needs_context: "Pick the test and question, or write a short note, so the AI can help.",
  suggest_failed: "The AI couldn't make a suggestion. Try again.",
  needs_migration: "Run scripts/sql/ielts_mistakes.sql again in Supabase to add the new card columns.",
} as const;

type MistakeApiErrorCode = keyof typeof MISTAKE_API_ERRORS;

export function apiError(code: MistakeApiErrorCode, status: number): NextResponse {
  return NextResponse.json({ error: MISTAKE_API_ERRORS[code], code }, { status });
}

export async function requireUser(req: Request): Promise<AuthUser | NextResponse> {
  const user = await getAuthUser(req);
  if (!user) return apiError("unauthorized", 401);
  return user;
}

/** True when the error means the SQL migration has not been run yet. */
function isMissingTable(e: unknown): boolean {
  const err = e as { code?: string; message?: string } | null;
  const code = err?.code ?? "";
  const msg = err?.message ?? "";
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    /relation .* does not exist|could not find the table/i.test(msg)
  );
}

export function dbErrorResponse(scope: string, e: unknown): NextResponse {
  if (isMissingTable(e)) {
    return apiError("missing_table", 503);
  }
  console.error(`[ielts-mistakes] ${scope}`, e);
  return apiError("server_error", 500);
}

const setIdSchema = z
  .string()
  .regex(/^cambridge-\d{1,2}$/)
  .nullable()
  .optional();
const testIdSchema = z
  .string()
  .regex(/^test-\d$/)
  .nullable()
  .optional();

export const mistakeLocationSchema = z.object({
  skill: z.enum(IELTS_MISTAKE_SKILLS as unknown as [string, ...string[]]),
  setId: setIdSchema,
  testId: testIdSchema,
  part: z.number().int().min(1).max(4).nullable().optional(),
  questionNumbers: z.array(z.number().int().min(1).max(40)).max(10).optional(),
});

export const mistakeFieldsSchema = z.object({
  category: z.enum(IELTS_MISTAKE_CATEGORIES as unknown as [string, ...string[]]),
  note: z.string().max(2000).optional(),
  fix: z.string().max(1000).optional(),
  userAnswer: z.string().max(300).optional(),
  targetWord: z.string().max(60).optional(),
});

export const cardFieldsSchema = z.object({
  front: z.string().trim().min(1).max(300),
  back: z.string().trim().max(300).default(""),
  context: z.string().max(300).optional(),
});
