import type { QuizFeedbackReason } from "@/lib/flashcard-quiz-ai";
import type { Flashcard } from "@/lib/flashcard-storage";
import { cardLemma } from "@/lib/flashcard-quiz";
import { lookupExternalGlossForLemma } from "@/lib/flashcard-quiz-external-pool";

export type PassageOptionFeedback = {
  /** Tiny definition (wrong options). */
  miniGloss?: string;
  summary: string;
  detail?: string;
  reasonType?: QuizFeedbackReason;
};

const VERBOSE_CORRECT =
  /^with\s+[“"']?.+[”"']?\s+in the blank/i;
const VERBOSE_WRONG = /^[“"']?.+[”"']?\s+means:/i;

const STOP = new Set([
  "that",
  "this",
  "with",
  "from",
  "have",
  "been",
  "were",
  "they",
  "their",
  "your",
  "when",
  "which",
  "about",
  "into",
  "there",
  "would",
  "could",
  "should",
  "something",
  "someone",
]);

function plainDef(html: string, max = 100): string {
  const d = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (!d) return "";
  if (d.length <= max) return d;
  return `${d.slice(0, max - 1)}…`;
}

function normalizeLemmaKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function truncate(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

function tokenizeRich(s: string): Set<string> {
  const out = new Set<string>();
  for (const m of s.toLowerCase().match(/[a-z]{4,}/g) ?? []) {
    if (!STOP.has(m)) out.add(m);
  }
  return out;
}

function glossForLemma(label: string, pool: Flashcard[]): string | null {
  const key = normalizeLemmaKey(label);
  if (!key) return null;
  for (const c of pool) {
    const lemma = normalizeLemmaKey(cardLemma(c));
    if (lemma === key || key === normalizeLemmaKey(c.word)) {
      const g = plainDef(c.definition ?? "", 90);
      if (g) return g;
    }
  }
  return lookupExternalGlossForLemma(label);
}

export function isVerbosePassageExplanation(text: string): boolean {
  const t = text.trim();
  if (t.length > 130) return true;
  return VERBOSE_CORRECT.test(t) || VERBOSE_WRONG.test(t);
}

export function aiExplanationToFeedback(
  explanation: string,
  explanationDetail?: string,
  reasonType?: QuizFeedbackReason,
): PassageOptionFeedback | null {
  const summary = explanation.trim();
  if (!summary || isVerbosePassageExplanation(summary)) return null;
  return {
    summary: truncate(summary, 110),
    detail: explanationDetail?.trim()
      ? truncate(explanationDetail.trim(), 200)
      : undefined,
    reasonType,
  };
}

function contextTail(after: string, maxWords = 5): string {
  const chunk = after.trim().replace(/^[^a-z0-9]+/i, "");
  const words = chunk.split(/\s+/).filter(Boolean).slice(0, maxWords);
  return words.join(" ");
}

export function buildPassageCorrectFeedback(
  lemma: string,
  before: string,
  after: string,
  card: Flashcard,
): PassageOptionFeedback {
  const ctx = `${before} ${after}`.toLowerCase();
  const def = plainDef(card.definition ?? "", 88);
  const miniGloss = def ? truncate(def.split(/[.;]/)[0] ?? def, 72) : undefined;

  let summary: string;
  if (/fill up|refuel|fuel|petrol|gas\b/.test(ctx) && /car|vehicle|tank/.test(ctx)) {
    summary =
      "✅ “Fill up my car” points to a place that sells fuel.";
  } else if (/stopped at the|went to the|arrived at/.test(ctx)) {
    summary = `✅ Fits the idea of “${contextTail(after) || "this blank"}”.`;
  } else if (/\bout of all\s*$/i.test(before.trim())) {
    summary = "✅ Fits “out of all …” — a strong change or contrast.";
  } else {
    summary = "✅ Sounds right in this sentence.";
  }

  const detail = miniGloss
    ? truncate(`${lemma} — ${miniGloss}.`, 160)
    : undefined;

  return { miniGloss, summary: truncate(summary, 120), detail };
}

function inferPassageWrongReason(
  label: string,
  before: string,
  after: string,
  gloss: string | null,
): QuizFeedbackReason {
  const ctx = `${before} ${after}`.toLowerCase();
  const l = label.toLowerCase();
  const g = (gloss ?? "").toLowerCase();

  if (
    /stopped at the|went to the|arrived at the/.test(ctx) &&
    (/fill up|fuel|car|vehicle|petrol|gas\b/.test(ctx) ||
      /station|garage|lot|shop/.test(ctx))
  ) {
    if (
      /fiancé|fiance|spouse|partner|person|people|marry|engaged/.test(l) ||
      /person|marry|engaged/.test(g)
    ) {
      return "category";
    }
    if (
      /mystery|idea|concept|theory|feeling|emotion/.test(l) ||
      /difficult to understand|abstract/.test(g)
    ) {
      return "category";
    }
    if (/expose|reveal|show|verb/.test(l) && l.split(/\s+/).length <= 3) {
      return "grammar";
    }
  }

  if (/\bto\s*$/.test(before.trim()) && !/\bto\s+\w/.test(l)) {
    return "grammar";
  }

  if (gloss && tokenizeRich(gloss).size > 0) {
    const overlap = [...tokenizeRich(gloss)].filter((t) =>
      tokenizeRich(ctx).has(t),
    ).length;
    if (overlap === 0) return "category";
    if (overlap >= 1) return "unnatural";
  }

  return "category";
}

export function buildPassageWrongFeedback(
  label: string,
  before: string,
  after: string,
  pool: Flashcard[],
): PassageOptionFeedback {
  const gloss = glossForLemma(label, pool);
  const ctx = `${before} ${after}`.toLowerCase();
  const l = label.toLowerCase();
  const miniGloss = gloss
    ? truncate(gloss.split(/[.;]/)[0]?.trim() ?? gloss, 72)
    : undefined;

  let summary: string;
  let reasonType = inferPassageWrongReason(label, before, after, gloss);

  if (
    /stopped at|went to the/.test(ctx) &&
    /fill up|fuel|car|vehicle/.test(ctx)
  ) {
    if (/fiancé|fiance|marry|engaged|spouse/.test(l)) {
      summary = "❌ A person, not a place you'd stop at for fuel.";
      reasonType = "category";
    } else if (/mystery|abstract|concept/.test(l)) {
      summary = "❌ Not a place related to cars or fuel.";
      reasonType = "category";
    } else if (/expose|reveal|^to\s+\w+/.test(l)) {
      summary = "❌ A verb phrase, not a place.";
      reasonType = "grammar";
    } else if (/parking lot/.test(l) && !/park/.test(ctx)) {
      summary = "❌ You park there — you don't usually buy fuel there.";
      reasonType = "unnatural";
    } else if (/garage/.test(l) && /fill up/.test(ctx)) {
      summary = "❌ Possible, but “fill up” strongly suggests buying fuel.";
      reasonType = "unnatural";
    } else {
      summary = "❌ Doesn't match what you do with a car here.";
      reasonType = "category";
    }
  } else if (/special dinner|anniversary|celebration/.test(ctx)) {
    if (/war|fight|ceasefire|conflict|harm|risk/.test(l + (gloss ?? ""))) {
      summary = "❌ About conflict — not a celebration.";
      reasonType = "category";
    } else {
      summary = "❌ Not the idea of a celebration or date here.";
      reasonType = "category";
    }
  } else {
    summary = "❌ Doesn't fit what this sentence is about.";
    reasonType = "category";
  }

  return {
    miniGloss,
    summary: truncate(summary, 120),
    detail: undefined,
    reasonType,
  };
}

export function blankSurround(
  passage: string,
  blankId: string,
): { before: string; after: string } {
  const marker = `{{${blankId}}}`;
  const idx = passage.indexOf(marker);
  if (idx < 0) return { before: "", after: "" };
  return {
    before: passage.slice(0, idx).replace(/\s+/g, " ").trim(),
    after: passage.slice(idx + marker.length).replace(/\s+/g, " ").trim(),
  };
}

/** Rank saved cards by overlap with target meaning + gap context (for harder distractors). */
export function semanticSimilarityScore(
  candidate: Flashcard,
  anchor: Flashcard,
  contextTokens: Set<string>,
): number {
  const candTokens = tokenizeRich(
    `${candidate.definition ?? ""} ${candidate.example ?? ""}`,
  );
  const anchorTokens = tokenizeRich(
    `${anchor.definition ?? ""} ${anchor.example ?? ""}`,
  );
  let score = 0;
  for (const t of candTokens) {
    if (contextTokens.has(t)) score += 4;
    if (anchorTokens.has(t)) score += 2;
  }
  if (
    (candidate.partOfSpeech ?? "other") === (anchor.partOfSpeech ?? "other") &&
    candidate.partOfSpeech !== "other"
  ) {
    score += 3;
  }
  const candLemma = cardLemma(candidate);
  const anchorLemma = cardLemma(anchor);
  if (candLemma.includes(" ") === anchorLemma.includes(" ")) score += 2;
  return score;
}

export function tokenizeGapContext(before: string, after: string): Set<string> {
  return tokenizeRich(`${before} ${after}`);
}

export function tokenizeSentenceContext(sentence: string): Set<string> {
  return tokenizeRich(sentence);
}

const GENERIC_CONTEXT_EXPL =
  /wrong sense for the highlighted|right sense for the highlighted|this is the right sense|doesn't fit the meaning|doesn't collocate|meaning mismatch/i;

const CONFLICT_GLOSS_HINTS =
  /war|fight|ceasefire|conflict|weapon|army|battle|harm|risk|jeopard/i;
const CELEBRATION_CTX_HINTS =
  /dinner|party|celebration|anniversary|birthday|wedding|holiday|meal|family|festival|gathering/i;

const NEAR_MISS_PARAPHRASES = [
  "a formal family gathering",
  "a traditional holiday meal",
  "a memorable past experience",
  "a yearly celebration of an important date",
  "an important event remembered each year",
  "a special occasion people mark on the calendar",
] as const;

/** Short option label for context MC (not a wall of dictionary text). */
export function formatContextOptionLabel(raw: string, max = 78): string {
  const plain = plainDef(raw, 240);
  const first =
    plain.split(/[.;!?]/).find((s) => s.trim().length > 8)?.trim() ?? plain;
  if (first.length <= max) return first;
  return `${first.slice(0, max - 1)}…`;
}

export function glossSemanticScore(
  gloss: string,
  sentenceTokens: Set<string>,
  anchorGloss: string,
): number {
  const g = tokenizeRich(gloss);
  const anchor = tokenizeRich(anchorGloss);
  let score = 0;
  for (const t of g) {
    if (sentenceTokens.has(t)) score += 5;
    if (anchor.has(t)) score += 3;
  }
  const lower = gloss.toLowerCase();
  const ctxCelebration = [...sentenceTokens].some((t) =>
    CELEBRATION_CTX_HINTS.test(t),
  );
  if (
    ctxCelebration ||
    CELEBRATION_CTX_HINTS.test([...sentenceTokens].join(" "))
  ) {
    if (CONFLICT_GLOSS_HINTS.test(lower)) score -= 40;
  }
  return score;
}

export function isGenericContextExplanation(text: string): boolean {
  return GENERIC_CONTEXT_EXPL.test(text) || isVerbosePassageExplanation(text);
}

export function inferContextClue(
  sentence: string,
  highlight: string,
): string | undefined {
  const s = sentence.toLowerCase();
  if (/special dinner|family dinner|holiday meal/.test(s)) {
    return "“Special dinner” points to a celebration or important date.";
  }
  if (/anniversary|birthday|wedding/.test(s)) {
    return "The setting suggests a personal milestone or yearly event.";
  }
  if (/meeting|deadline|project|office|work/.test(s)) {
    return "Workplace wording narrows the sense (professional context).";
  }
  if (/research|study|data|evidence|theory/.test(s)) {
    return "Academic wording suggests a formal or technical sense.";
  }
  if (highlight.trim()) {
    const h = highlight.toLowerCase();
    if (h.length >= 4) {
      return `Focus on how “${highlight.trim()}” is used in this sentence.`;
    }
  }
  return undefined;
}

function glossDomainMismatch(
  wrongLabel: string,
  sentence: string,
  highlight: string,
): string | null {
  const lower = wrongLabel.toLowerCase();
  const s = sentence.toLowerCase();
  if (
    CONFLICT_GLOSS_HINTS.test(lower) &&
    (CELEBRATION_CTX_HINTS.test(s) || /dinner|anniversary|party/.test(s))
  ) {
    return "About war or conflict — not personal celebrations.";
  }
  if (
    /\b(verb|to\s+\w+|put\s+something)/i.test(lower) &&
    /anniversary|birthday|holiday|celebration|date|dinner/.test(s)
  ) {
    return "Describes an action, not an event or date.";
  }
  if (/neutral|not support|take sides/i.test(lower) && /dinner|family|anniversary/.test(s)) {
    return "Political neutrality — unrelated to a family occasion.";
  }
  return null;
}

export function buildContextCorrectFeedback(
  highlight: string,
  card: Flashcard,
  contextClue?: string,
): PassageOptionFeedback {
  const lemma = cardLemma(card).replace(/\s*\([^)]*\)\s*/g, "").trim();
  const def = plainDef(card.definition ?? "", 72);
  const miniGloss = def
    ? truncate(def.split(/[.;]/)[0]?.trim() ?? def, 72)
    : undefined;
  const summary = contextClue?.trim()
    ? `✅ ${contextClue.trim()}`
    : miniGloss
      ? `✅ “${highlight}” — ${miniGloss}.`
      : `✅ Right sense for “${highlight}” here.`;
  const detail = miniGloss
    ? truncate(`${lemma}: ${miniGloss}.`, 160)
    : undefined;
  return { miniGloss, summary: truncate(summary, 120), detail };
}

export function buildContextWrongFeedback(
  wrongLabel: string,
  sentence: string,
  highlight: string,
): PassageOptionFeedback {
  const miniGloss = truncate(
    wrongLabel.split(/[.;]/)[0]?.trim() ?? wrongLabel,
    72,
  );
  const domain = glossDomainMismatch(wrongLabel, sentence, highlight);
  if (domain) {
    return {
      miniGloss,
      summary: truncate(`❌ ${domain}`, 110),
      reasonType: "category",
    };
  }

  const lower = wrongLabel.toLowerCase();
  if (CONFLICT_GLOSS_HINTS.test(lower)) {
    return {
      miniGloss,
      summary: "❌ About conflict — not a celebration or date.",
      reasonType: "category",
    };
  }

  return {
    miniGloss,
    summary: "❌ Not what the highlighted phrase means here.",
    reasonType: "category",
  };
}

export function pickNearMissParaphrases(
  correctLabel: string,
  count: number,
): string[] {
  const key = normalizeLemmaKey(correctLabel);
  const out: string[] = [];
  for (const p of shuffleArray([...NEAR_MISS_PARAPHRASES])) {
    if (normalizeLemmaKey(p) === key) continue;
    if (out.some((x) => normalizeLemmaKey(x) === normalizeLemmaKey(p))) continue;
    out.push(p);
    if (out.length >= count) break;
  }
  return out;
}

function shuffleArray<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
