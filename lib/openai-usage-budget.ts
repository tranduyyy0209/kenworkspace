import "server-only";

import { getSupabaseServiceClient } from "@/lib/supabase-server";
import { NextResponse } from "next/server";
import type { AuthUser } from "@/lib/get-auth-user";
import { requireOpenAiUser } from "@/lib/require-openai-user";

/** OpenAI list prices (USD) — approximate, for personal daily cap only. */
const TTS_1_PER_CHAR = 15 / 1_000_000;
const TTS_HD_PER_CHAR = 30 / 1_000_000;
const WHISPER_PER_MINUTE = 0.006;

/**
 * Daily cap (USD). Since 2026-12-22 every OpenAI call is counted (see
 * lib/openai-client.ts), not only voice and translation, so the default went
 * from $1 to $3. Set OPENAI_DAILY_BUDGET_USD to change it.
 */
export const OPENAI_DAILY_BUDGET_USD = parseFloat(
  process.env.OPENAI_DAILY_BUDGET_USD?.trim() || "3",
);

export const OPENAI_DAILY_BUDGET_ENABLED =
  process.env.OPENAI_DAILY_BUDGET_ENABLED !== "0" &&
  Number.isFinite(OPENAI_DAILY_BUDGET_USD) &&
  OPENAI_DAILY_BUDGET_USD > 0;

/** Max audio length sent to Whisper (seconds). */
export const OPENAI_WHISPER_MAX_DURATION_SEC = Math.min(
  180,
  Math.max(15, parseInt(process.env.OPENAI_WHISPER_MAX_DURATION_SEC ?? "90", 10) || 90),
);

import type { OpenAiBudgetStatus } from "@/lib/openai-budget-types";

export type { OpenAiBudgetStatus } from "@/lib/openai-budget-types";

export class OpenAiAccessDeniedError extends Error {
  readonly code = "openai_access_denied" as const;

  constructor() {
    super("OpenAI features are limited to authorized accounts.");
    this.name = "OpenAiAccessDeniedError";
  }
}

export class OpenAiBudgetExceededError extends Error {
  readonly code = "daily_budget_exceeded" as const;
  readonly spentUsd: number;
  readonly budgetUsd: number;

  constructor(spentUsd: number, budgetUsd: number) {
    super(
      `OpenAI daily budget reached ($${spentUsd.toFixed(2)} / $${budgetUsd.toFixed(2)}). Try again tomorrow or use browser voice.`,
    );
    this.name = "OpenAiBudgetExceededError";
    this.spentUsd = spentUsd;
    this.budgetUsd = budgetUsd;
  }
}

type DailyUsage = {
  date: string;
  spentUsd: number;
};

/**
 * Spend is kept in Supabase (table openai_usage_daily, scripts/sql/
 * openai_usage_daily.sql): Netlify cannot write files, so the old
 * .data/openai-usage.json never saved there and the cap did nothing. The last
 * value is kept in memory for a few seconds so a burst of calls does not read
 * the table each time.
 */
let memoryUsage: (DailyUsage & { readAt: number }) | null = null;
const MEMORY_MS = 15_000;

/** The budget day follows Vietnam time (resets at midnight there). */
function todayUtc(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
}

async function readUsage(): Promise<DailyUsage> {
  const today = todayUtc();
  if (memoryUsage?.date === today && Date.now() - memoryUsage.readAt < MEMORY_MS) return memoryUsage;
  let spentUsd = memoryUsage?.date === today ? memoryUsage.spentUsd : 0;
  const db = getSupabaseServiceClient();
  if (db) {
    const { data, error } = await db
      .from("openai_usage_daily")
      .select("spent_usd")
      .eq("day", today)
      .maybeSingle();
    if (!error) spentUsd = Number(data?.spent_usd ?? 0);
    else console.warn("openai-usage-budget: read", error.message);
  }
  memoryUsage = { date: today, spentUsd, readAt: Date.now() };
  return memoryUsage;
}

async function addUsage(usd: number, model: string): Promise<void> {
  const today = todayUtc();
  const db = getSupabaseServiceClient();
  if (db) {
    const { data, error } = await db.rpc("openai_usage_add", { p_day: today, p_usd: usd, p_model: model });
    if (!error && typeof data === "number") {
      memoryUsage = { date: today, spentUsd: data, readAt: Date.now() };
      return;
    }
    console.warn("openai-usage-budget: record", error?.message);
  }
  const base = memoryUsage?.date === today ? memoryUsage.spentUsd : 0;
  memoryUsage = { date: today, spentUsd: base + usd, readAt: memoryUsage?.readAt ?? 0 };
}

/** Throws when today's spend has reached the cap (any user, any route). */
export async function assertWithinDailyBudget(estimatedUsd = 0): Promise<void> {
  if (!OPENAI_DAILY_BUDGET_ENABLED) return;
  const usage = await readUsage();
  if (usage.spentUsd + Math.max(0, estimatedUsd) > OPENAI_DAILY_BUDGET_USD + 1e-9) {
    throw new OpenAiBudgetExceededError(usage.spentUsd, OPENAI_DAILY_BUDGET_USD);
  }
}

export function estimateTtsCostUsd(chars: number, model?: string): number {
  const rate = model === "tts-1-hd" ? TTS_HD_PER_CHAR : TTS_1_PER_CHAR;
  return Math.max(0, chars) * rate;
}

export function estimateWhisperCostUsd(durationSec: number): number {
  const minutes = Math.max(0, durationSec) / 60;
  return minutes * WHISPER_PER_MINUTE;
}

export async function getOpenAiBudgetStatus(): Promise<OpenAiBudgetStatus> {
  const usage = await readUsage();
  const budgetUsd = OPENAI_DAILY_BUDGET_USD;
  const enabled = OPENAI_DAILY_BUDGET_ENABLED;
  const remainingUsd = Math.max(0, budgetUsd - usage.spentUsd);
  return {
    enabled,
    date: usage.date,
    spentUsd: usage.spentUsd,
    budgetUsd,
    remainingUsd,
    exceeded: enabled && usage.spentUsd >= budgetUsd,
    hasAccess: false,
  };
}

export async function assertOpenAiBudget(
  req: Request,
  estimatedUsd: number,
): Promise<AuthUser> {
  const userOrRes = await requireOpenAiUser(req);
  if (userOrRes instanceof NextResponse) {
    throw new OpenAiAccessDeniedError();
  }
  await assertWithinDailyBudget(estimatedUsd);
  return userOrRes;
}

export async function recordOpenAiSpend(usd: number, model = "other"): Promise<OpenAiBudgetStatus> {
  if (!Number.isFinite(usd) || usd <= 0) {
    return getOpenAiBudgetStatus();
  }
  await addUsage(usd, model);
  return getOpenAiBudgetStatus();
}

export async function recordTtsUsage(
  chars: number,
  model?: string,
): Promise<OpenAiBudgetStatus> {
  return recordOpenAiSpend(estimateTtsCostUsd(chars, model), model ?? "tts-1");
}

export async function recordWhisperUsage(
  durationSec: number,
): Promise<OpenAiBudgetStatus> {
  return recordOpenAiSpend(estimateWhisperCostUsd(durationSec), "whisper-1");
}

export function isOpenAiAccessDeniedError(err: unknown): err is OpenAiAccessDeniedError {
  return err instanceof OpenAiAccessDeniedError;
}

export function openAiAccessDeniedErrorResponse() {
  return {
    error: "OpenAI features are limited to authorized accounts.",
    code: "openai_access_denied" as const,
  };
}

export function isOpenAiBudgetExceededError(
  err: unknown,
): err is OpenAiBudgetExceededError {
  return err instanceof OpenAiBudgetExceededError;
}

export function openAiBudgetErrorResponse(err: OpenAiBudgetExceededError) {
  return {
    error: err.message,
    code: err.code,
    spentUsd: err.spentUsd,
    budgetUsd: err.budgetUsd,
  };
}
