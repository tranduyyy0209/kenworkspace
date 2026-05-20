import type { AiPassageClozeQuestion } from "@/lib/flashcard-quiz-ai";
import { examplePlainText } from "@/lib/flashcard-quiz";
import type { Flashcard } from "@/lib/flashcard-storage";
import { passageBlankIds } from "@/lib/flashcard-passage-render";
import { passageUsesLegacyBoilerplate } from "@/lib/flashcard-quiz-passage";

function normalizeCompareText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** True when the passage reuses the learner's saved example (not a new AI paragraph). */
export function passageCopiesLearnerExample(
  passage: string,
  example: string,
): boolean {
  const ex = normalizeCompareText(example);
  if (ex.length < 12) return false;
  const p = normalizeCompareText(passage.replace(/\{\{\d+\}\}/g, " "));
  if (p.includes(ex)) return true;
  const chunks = ex
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);
  return chunks.some((chunk) => p.includes(chunk));
}

export function isValidAiPassageBlock(
  block: AiPassageClozeQuestion | null | undefined,
  card: Pick<Flashcard, "example">,
): block is AiPassageClozeQuestion {
  if (!block?.passage?.trim()) return false;
  if (passageUsesLegacyBoilerplate(block)) return false;
  const ids = passageBlankIds(block.passage);
  if (ids.length < 1 || ids.length > 4) return false;
  if (block.blanks.length !== ids.length) return false;
  const ex = examplePlainText(card.example);
  if (ex && passageCopiesLearnerExample(block.passage, ex)) return false;
  return true;
}
