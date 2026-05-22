import type { AiOrderQuestion, AiSentencePickQuestion } from "@/lib/flashcard-quiz-ai";
import { normalizeOrderPhrase } from "@/lib/flashcard-quiz-order";

function tokenMultiset(tokens: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of tokens) {
    const k = t.toLowerCase();
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

export function isValidOrderQuestion(
  block: AiOrderQuestion | null | undefined,
  opts?: { rejectPhrase?: string | null },
): block is AiOrderQuestion {
  if (!block) return false;
  if (block.correctTokens.length < 4) return false;
  const bankM = tokenMultiset(block.bank);
  const needM = tokenMultiset(block.correctTokens);
  if (bankM.size !== needM.size) return false;
  for (const [k, n] of needM) {
    if (bankM.get(k) !== n) return false;
  }
  const reject = opts?.rejectPhrase?.trim();
  if (reject) {
    const phrase = normalizeOrderPhrase(block.phrase);
    const ref = normalizeOrderPhrase(reject);
    if (phrase && ref && phrase === ref) return false;
  }
  return true;
}

export function isValidSentencePickQuestion(
  block: AiSentencePickQuestion | null | undefined,
): block is AiSentencePickQuestion {
  if (!block) return false;
  if (block.options.length < 3) return false;
  if (!block.correctId) return false;
  return block.options.some((o) => o.id === block.correctId);
}
