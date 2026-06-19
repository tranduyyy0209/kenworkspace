import "server-only";

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import type { AuthUser } from "@/lib/get-auth-user";
import { requireOpenAiUser } from "@/lib/require-openai-user";

/** OpenAI list prices (USD) — approximate, for personal daily cap only. */
const TTS_1_PER_CHAR = 15 / 1_000_000;
const TTS_HD_PER_CHAR = 30 / 1_000_000;
const WHISPER_PER_MINUTE = 0.006;

export const OPENAI_DAILY_BUDGET_USD = parseFloat(
  process.env.OPENAI_DAILY_BUDGET_USD?.trim() || "1",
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

let memoryUsage: DailyUsage | null = null;

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function usageFilePath(): string {
  const override = process.env.OPENAI_USAGE_FILE?.trim();
  if (override) return override;
  return path.join(process.cwd(), ".data", "openai-usage.json");
}

async function readUsageFile(): Promise<DailyUsage | null> {
  try {
    const raw = await readFile(usageFilePath(), "utf8");
    const parsed = JSON.parse(raw) as Partial<DailyUsage>;
    if (
      typeof parsed.date === "string" &&
      typeof parsed.spentUsd === "number" &&
      Number.isFinite(parsed.spentUsd)
    ) {
      return { date: parsed.date, spentUsd: Math.max(0, parsed.spentUsd) };
    }
  } catch {
    /* missing or corrupt */
  }
  return null;
}

async function writeUsageFile(usage: DailyUsage): Promise<void> {
  const file = usageFilePath();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(usage), "utf8");
}

async function readUsage(): Promise<DailyUsage> {
  const today = todayUtc();
  if (memoryUsage?.date === today) return memoryUsage;

  const fromFile = await readUsageFile();
  if (fromFile?.date === today) {
    memoryUsage = fromFile;
    return fromFile;
  }

  memoryUsage = { date: today, spentUsd: 0 };
  return memoryUsage;
}

async function persistUsage(usage: DailyUsage): Promise<void> {
  memoryUsage = usage;
  try {
    await writeUsageFile(usage);
  } catch (err) {
    console.warn("openai-usage-budget: could not persist", err);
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
  if (!OPENAI_DAILY_BUDGET_ENABLED || estimatedUsd <= 0) return userOrRes;
  const usage = await readUsage();
  if (usage.spentUsd + estimatedUsd > OPENAI_DAILY_BUDGET_USD + 1e-9) {
    throw new OpenAiBudgetExceededError(usage.spentUsd, OPENAI_DAILY_BUDGET_USD);
  }
  return userOrRes;
}

export async function recordOpenAiSpend(usd: number): Promise<OpenAiBudgetStatus> {
  if (!Number.isFinite(usd) || usd <= 0) {
    return getOpenAiBudgetStatus();
  }
  const usage = await readUsage();
  usage.spentUsd += usd;
  await persistUsage(usage);
  return getOpenAiBudgetStatus();
}

export async function recordTtsUsage(
  chars: number,
  model?: string,
): Promise<OpenAiBudgetStatus> {
  return recordOpenAiSpend(estimateTtsCostUsd(chars, model));
}

export async function recordWhisperUsage(
  durationSec: number,
): Promise<OpenAiBudgetStatus> {
  return recordOpenAiSpend(estimateWhisperCostUsd(durationSec));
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
