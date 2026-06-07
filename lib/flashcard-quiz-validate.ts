import type { AiOrderQuestion, AiSentencePickQuestion } from "@/lib/flashcard-quiz-ai";
import { normalizeOrderPhrase } from "@/lib/flashcard-quiz-order";
import {
  isPlausibleSentencePickOption,
  sentencePickPhrases,
} from "@/lib/flashcard-sentence-pick-quality";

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
  opts?: { targetWord?: string; partOfSpeech?: string },
): block is AiSentencePickQuestion {
  if (!block) return false;
  if (block.options.length < 4) return false;
  if (!block.correctId) return false;
  const correct = block.options.find((o) => o.id === block.correctId);
  if (!correct?.label.trim()) return false;

  const phrases =
    opts?.targetWord != null
      ? sentencePickPhrases(opts.targetWord, opts.partOfSpeech)
      : [];
  if (phrases.length === 0) return true;

  const labels = block.options.map((o) => o.label.trim().toLowerCase());
  if (new Set(labels).size !== labels.length) return false;

  return block.options.every((o) =>
    isPlausibleSentencePickOption(o.label, phrases, correct.label),
  );
}
