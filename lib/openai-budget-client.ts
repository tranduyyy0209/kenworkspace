import type { OpenAiBudgetStatus } from "@/lib/openai-budget-types";

let cached: OpenAiBudgetStatus | null = null;
let cachedAt = 0;

const CACHE_MS = 30_000;

export async function fetchOpenAiBudgetStatus(
  force = false,
): Promise<OpenAiBudgetStatus | null> {
  const now = Date.now();
  if (!force && cached && now - cachedAt < CACHE_MS) {
    return cached;
  }
  try {
    const res = await fetch("/api/openai-usage-budget", { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as OpenAiBudgetStatus;
    cached = data;
    cachedAt = now;
    return data;
  } catch {
    return null;
  }
}

export async function openAiCloudAllowed(): Promise<boolean> {
  const status = await fetchOpenAiBudgetStatus();
  if (!status?.enabled) return true;
  return !status.exceeded;
}
