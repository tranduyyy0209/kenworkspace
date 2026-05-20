import type { Flashcard } from "@/lib/flashcard-storage";
import type {
  AiPassageClozeQuestion,
  PassageClozeBlank,
} from "@/lib/flashcard-quiz-ai";
import {
  buildGapQuestion,
  cardLemma,
  examplePlainText,
  splitExampleSentences,
} from "@/lib/flashcard-quiz";
import { sanitizeMcOptionLabel } from "@/lib/flashcard-display";
import { pickPassageCategoryDistractors } from "@/lib/flashcard-passage-distractors";
import { passageBlankIds } from "@/lib/flashcard-passage-render";

const MC_IDS = ["a", "b", "c", "d"] as const;

/** Legacy rule-based template — invalidate cached quizzes that still contain it. */
const LEGACY_PASSAGE_BOILERPLATE =
  /Researchers studying academic vocabulary|In a follow-up task, students had to show they knew how to use/i;

export function passageUsesLegacyBoilerplate(
  block: AiPassageClozeQuestion | null | undefined,
): boolean {
  if (!block?.passage) return false;
  return LEGACY_PASSAGE_BOILERPLATE.test(block.passage);
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function shortLemma(card: Flashcard): string {
  return cardLemma(card).replace(/\s*\([^)]*\)\s*/g, " ").trim();
}

function endSentence(s: string): string {
  const t = s.trim();
  if (!t) return t;
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

function findLemmaInSentence(
  sentence: string,
  cards: Flashcard[],
): { lemma: string; index: number; length: number } | null {
  for (const c of cards) {
    const lemma = shortLemma(c);
    if (!lemma || lemma.length < 3) continue;
    const re = new RegExp(`\\b(${escapeRegex(lemma)})\\b`, "i");
    const m = re.exec(sentence);
    if (m && m.index !== undefined) {
      return { lemma: m[1]!, index: m.index, length: m[1]!.length };
    }
  }
  return null;
}

function sentenceWithGap(
  sentence: string,
  index: number,
  length: number,
  blankToken: string,
): string {
  const before = sentence.slice(0, index).trimEnd();
  const after = sentence.slice(index + length).trimStart();
  const mid = ` ${blankToken} `;
  if (before && after) return `${before}${mid}${after}`.replace(/\s{2,}/g, " ");
  if (before) return `${before}${mid}`.trim();
  return `${mid}${after}`.trim();
}

function buildBlankMc(
  correct: string,
  distractorLabels: string[],
): PassageClozeBlank {
  const unique = [
    correct,
    ...distractorLabels.filter(
      (d) => d.toLowerCase() !== correct.toLowerCase(),
    ),
  ].filter(
    (v, i, arr) =>
      arr.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === i,
  );

  const picks = shuffle(unique).slice(0, 4);
  while (picks.length < 4 && distractorLabels.length > 0) {
    const extra = distractorLabels.find(
      (d) => !picks.some((p) => p.toLowerCase() === d.toLowerCase()),
    );
    if (!extra) break;
    picks.push(extra);
  }

  const options = picks.slice(0, 4).map((label, i) => ({
    id: MC_IDS[i] ?? `o${i}`,
    label,
  }));
  const correctId =
    options.find((o) => o.label.toLowerCase() === correct.toLowerCase())?.id ??
    options[0]!.id;

  return { id: "1", options, correctId };
}

/**
 * Mini passage from the learner's example only (no shared IELTS boilerplate).
 * Blank 1 = target word; blank 2 only if another pool word appears in a later example sentence.
 */
export function buildPassageCloze(
  card: Flashcard,
  pool: Flashcard[],
): AiPassageClozeQuestion | null {
  const gap = buildGapQuestion(card);
  if (!gap) return null;

  const target = sanitizeMcOptionLabel(gap.answer.trim());
  const others = shuffle(pool.filter((c) => c.id !== card.id));
  const blank1Surround = {
    before: gap.before.trim(),
    after: gap.after.trim(),
  };
  const blank1Distractors = pickPassageCategoryDistractors(
    target,
    blank1Surround,
  );
  if (blank1Distractors.length < 2) return null;

  const ex = examplePlainText(card.example);
  const sentences = splitExampleSentences(ex);
  const passageParts: string[] = [];
  const blanks: PassageClozeBlank[] = [];

  const primary = `${gap.before.trim()} {{1}} ${gap.after.trim()}`.replace(
    /\s{2,}/g,
    " ",
  );
  passageParts.push(endSentence(primary));

  const blank1 = buildBlankMc(target, blank1Distractors);
  blank1.id = "1";
  blanks.push(blank1);

  for (let i = 1; i < sentences.length && blanks.length < 2; i += 1) {
    const sent = sentences[i]!;
    const hit = findLemmaInSentence(sent, others);
    if (hit) {
      const id = String(blanks.length + 1);
      passageParts.push(
        endSentence(
          sentenceWithGap(sent, hit.index, hit.length, `{{${id}}}`),
        ),
      );
      const blank2Surround = {
        before: sent.slice(0, hit.index).replace(/\s+/g, " ").trim(),
        after: sent.slice(hit.index + hit.length).replace(/\s+/g, " ").trim(),
      };
      const blank2Distractors = pickPassageCategoryDistractors(
        sanitizeMcOptionLabel(hit.lemma),
        blank2Surround,
      );
      const b = buildBlankMc(
        hit.lemma,
        blank2Distractors.length >= 2 ? blank2Distractors : blank1Distractors,
      );
      b.id = id;
      blanks.push(b);
    } else {
      passageParts.push(endSentence(sent));
    }
  }

  const passage = passageParts.join(" ");
  const ids = passageBlankIds(passage);
  if (ids.length === 0 || ids.length !== blanks.length) return null;

  const instruction =
    blanks.length > 1
      ? "Choose the best word or phrase for each gap (A–D)."
      : "Choose the best word or phrase for the gap (A–D).";

  return {
    type: "passage",
    instruction,
    title: undefined,
    passage,
    blanks,
  };
}

export function shufflePassageBlanks(
  block: AiPassageClozeQuestion,
): AiPassageClozeQuestion {
  const blanks = block.blanks.map((b) => {
    const correctLabel =
      b.options.find((o) => o.id === b.correctId)?.label.trim() ?? "";
    const shuffled = shuffle(b.options);
    const options = shuffled.map((o, i) => ({
      ...o,
      id: MC_IDS[i] ?? o.id,
    }));
    const correctId =
      options.find((o) => o.label.trim() === correctLabel)?.id ??
      options[0]!.id;
    return { ...b, options, correctId };
  });
  return { ...block, blanks };
}
