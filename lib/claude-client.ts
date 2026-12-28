import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { assertWithinDailyBudget, recordOpenAiSpend } from "@/lib/openai-usage-budget";

/** USD per 1M tokens: [input, output]. */
const PRICES: [prefix: string, input: number, output: number][] = [
  ["claude-opus-5-6", 4, 20],
  ["claude-opus-5-5", 4, 20],
  ["claude-sonnet-5", 2, 10],
  ["claude-haiku-5-5", 0.1, 0.5],
];
/** Unknown model: the dearest Opus, so the cap errs on the safe side. */
const FALLBACK_PRICE = [5, 25] as const;

export const hasClaude = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim());

/**
 * One short text reply from Claude. It shares the app's daily AI budget with
 * OpenAI: checked before the call, and the tokens used are added after it.
 */
export async function claudeReply(opts: {
  model: string;
  system: string;
  messages: Anthropic.Beta.BetaMessageParam[];
}): Promise<string> {
  await assertWithinDailyBudget();
  const client = new Anthropic();
  const res = await client.beta.messages.create(
    {
      model: opts.model,
      // Room for its thinking too; the prompt keeps the reply itself short.
      max_tokens: 2000,
      output_config: { effort: "low" },
      system: opts.system,
      messages: opts.messages,
      // Declined by the safety check by mistake: another Claude answers in the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    },
    { timeout: 12_000, maxRetries: 1 },
  );
  const price = PRICES.find(([p]) => res.model.startsWith(p));
  const [inP, outP] = price ? [price[1], price[2]] : FALLBACK_PRICE;
  const u = res.usage;
  const input = u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
  await recordOpenAiSpend((input * inP + u.output_tokens * outP) / 1_000_000, res.model).catch(() => undefined);
  if (res.stop_reason === "refusal") throw new Error("Claude declined to answer");
  return res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
}
