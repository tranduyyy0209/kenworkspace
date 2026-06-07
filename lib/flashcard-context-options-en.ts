import type { AiContextQuestion, AiQuizOption } from "@/lib/flashcard-quiz-ai";
import { flashcardEnglishMeaningOnly } from "@/lib/flashcard-bilingual-meaning";
import {
  formatContextQuizOptionLabel,
  isValidContextOptionLabel,
} from "@/lib/flashcard-context-gloss";
import { sanitizeMcOptionLabel } from "@/lib/flashcard-display";

const MC_IDS = ["a", "b", "c", "d"] as const;

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

const ENGLISH_FALLBACK_GLOSSES = [
  "a statement that seems to contradict itself but may be true",
  "people or countries that stay out of a conflict",
  "animals that hunt and eat other animals",
  "the fact of being in a place or near someone",
  "a type or category of art, music, film, or literature",
  "to completely remove or get rid of something",
  "preserved and kept safe from harm or loss",
  "a formal family gathering or celebration",
  "possible and practical to do in real life",
] as const;

/** One option label safe for context MC — English alphabet only. */
export function englishContextOptionLabel(raw: string): string {
  return formatContextQuizOptionLabel(flashcardEnglishMeaningOnly(raw));
}

export function isSafeEnglishContextOptionLabel(label: string): boolean {
  const s = label.trim();
  return s.length >= 6 && isValidContextOptionLabel(s);
}

function rebuildFourMcOptions(
  correctLabel: string,
  correctId: string,
  distractors: string[],
): { options: AiQuizOption[]; correctId: string } {
  const correct = sanitizeMcOptionLabel(correctLabel);
  const options = shuffle([
    { id: correctId, label: correct },
    ...distractors.slice(0, 3).map((label, i) => ({
      id: `ctx-d${i}`,
      label: sanitizeMcOptionLabel(label),
    })),
  ]).map((o, i) => ({ ...o, id: MC_IDS[i] ?? o.id }));
  const correctIdOut =
    options.find(
      (o) => o.label.trim().toLowerCase() === correct.trim().toLowerCase(),
    )?.id ?? options[0]!.id;
  return { options, correctId: correctIdOut };
}

function pickEnglishFallbackDistractors(
  correctLabel: string,
  count: number,
): string[] {
  const banned = new Set<string>([correctLabel.trim().toLowerCase()]);
  const out: string[] = [];
  for (const gloss of shuffle([...ENGLISH_FALLBACK_GLOSSES])) {
    if (out.length >= count) break;
    const label = englishContextOptionLabel(gloss);
    const key = label.trim().toLowerCase();
    if (!label || banned.has(key)) continue;
    banned.add(key);
    out.push(label);
  }
  return out;
}

function fillDistractors(correctLabel: string, existing: string[]): string[] {
  const distractors = [...existing];
  const seen = new Set(distractors.map((d) => d.toLowerCase()));
  seen.add(correctLabel.trim().toLowerCase());

  for (let pass = 0; pass < 4 && distractors.length < 3; pass += 1) {
    const batch = pickEnglishFallbackDistractors(
      correctLabel,
      3 - distractors.length,
    );
    if (batch.length === 0) break;
    for (const label of batch) {
      const key = label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      distractors.push(label);
      if (distractors.length >= 3) break;
    }
  }
  return distractors;
}

function buildSafeContextBlock(
  block: AiContextQuestion,
  correctLabel: string,
  distractors: string[],
): AiContextQuestion {
  const filled = fillDistractors(correctLabel, distractors);
  const { options, correctId } = rebuildFourMcOptions(
    correctLabel,
    block.correctId,
    filled,
  );
  return { ...block, options, correctId };
}

/** Strip Vietnamese / bilingual junk; backfill with English-only glosses if needed. */
export function ensureEnglishContextOptions(
  block: AiContextQuestion,
): AiContextQuestion {
  const correctRaw =
    block.options.find((o) => o.id === block.correctId)?.label ?? "";
  const correctLabel =
    englishContextOptionLabel(correctRaw) ||
    englishContextOptionLabel(block.options[0]?.label ?? "");

  const seen = new Set<string>();
  const sanitized: AiQuizOption[] = [];
  for (const opt of block.options) {
    const label = englishContextOptionLabel(opt.label);
    if (!isSafeEnglishContextOptionLabel(label)) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    sanitized.push({ ...opt, label });
  }

  if (
    correctLabel &&
    isSafeEnglishContextOptionLabel(correctLabel) &&
    !seen.has(correctLabel.toLowerCase())
  ) {
    sanitized.unshift({ id: block.correctId, label: correctLabel });
    seen.add(correctLabel.toLowerCase());
  }

  const distractors = sanitized
    .filter((o) => o.label.trim().toLowerCase() !== correctLabel.toLowerCase())
    .map((o) => o.label);

  if (correctLabel && isSafeEnglishContextOptionLabel(correctLabel)) {
    const filled = fillDistractors(correctLabel, distractors);
    if (filled.length >= 2) {
      return buildSafeContextBlock(block, correctLabel, filled);
    }
  }

  for (const gloss of ENGLISH_FALLBACK_GLOSSES) {
    const fallbackCorrect = englishContextOptionLabel(gloss);
    if (!isSafeEnglishContextOptionLabel(fallbackCorrect)) continue;
    const filled = fillDistractors(fallbackCorrect, []);
    if (filled.length >= 2) {
      return buildSafeContextBlock(block, fallbackCorrect, filled);
    }
  }

  return {
    ...block,
    options: [],
    correctId: block.correctId,
  };
}
