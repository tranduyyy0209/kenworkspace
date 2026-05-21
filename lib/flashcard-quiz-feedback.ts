import type { QuizFeedbackReason } from "@/lib/flashcard-quiz-ai";
import type { Flashcard } from "@/lib/flashcard-storage";
import { sanitizeMcOptionLabel } from "@/lib/flashcard-display";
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
  const miniGloss = def
    ? sanitizeMcOptionLabel(truncate(def.split(/[.;]/)[0] ?? def, 72))
    : undefined;

  let summary: string;
  if (/fill up|refuel|fuel|petrol|gas\b/.test(ctx) && /car|vehicle|tank/.test(ctx)) {
    summary =
      "✅ “Fill up my car” points to a place that sells fuel.";
  } else if (/stopped at the|went to the|arrived at/.test(ctx)) {
    summary = `✅ Fits the idea of “${contextTail(after) || "this blank"}”.`;
  } else if (/\bout of all\s*$/i.test(before.trim())) {
    summary = "✅ Fits “out of all …” — a strong change or contrast.";
  } else if (
    /movie|film|book|show|meal|performance/.test(ctx) &&
    /impression|remarkable|forgettable|memorable|ordinary|special/.test(ctx)
  ) {
    summary = miniGloss
      ? `✅ ${miniGloss} — matches the idea that it didn’t stand out.`
      : "✅ Describes how memorable or striking it was.";
  } else {
    summary = miniGloss
      ? `✅ ${miniGloss} — fits this spot in the sentence.`
      : "✅ Fits this spot in the sentence.";
  }

  const detail = miniGloss
    ? truncate(`${lemma} — ${miniGloss}.`, 160)
    : undefined;

  return { miniGloss, summary: truncate(summary, 120), detail };
}

const PERSON_LEMMAS = new Set([
  "friend",
  "stranger",
  "manager",
  "boss",
  "teacher",
  "student",
  "doctor",
  "neighbor",
  "neighbour",
  "colleague",
  "partner",
  "parent",
  "child",
  "man",
  "woman",
  "people",
  "person",
  "employee",
  "worker",
  "customer",
  "client",
  "guest",
  "host",
  "fiancé",
  "fiance",
]);

function shortGlossPhrase(gloss: string | null, max = 52): string | null {
  if (!gloss?.trim()) return null;
  return sanitizeMcOptionLabel(
    truncate(gloss.split(/[.;]/)[0]?.trim() ?? gloss, max),
  );
}

function plugInLine(before: string, after: string, fill: string): string {
  const b = before.trim().split(/\s+/).slice(-5).join(" ");
  const a = after.trim().split(/\s+/).slice(0, 6).join(" ");
  return `${b} ${fill} ${a}`.replace(/\s+/g, " ").trim();
}

function extractSubjectBeforeWas(before: string): string | null {
  const m = before.match(/\b((?:the|a|an)\s+[\w]+)\s+was\s*$/i);
  if (m) return m[1]!.trim();
  const m2 = before.match(/\b([\w]+)\s+was\s*$/i);
  if (m2 && !/^(it|he|she|they|this|that|there)$/i.test(m2[1]!)) {
    return m2[1]!.trim();
  }
  return null;
}

function isTraitOrQualitySlot(before: string, after: string): boolean {
  const b = before.trim().toLowerCase();
  const ctx = `${before} ${after}`.toLowerCase();
  if (!/\b(was|were|is|are|seemed|felt|looked|sounded)\s*$/i.test(b)) {
    return false;
  }
  return /impression|remarkable|unremarkable|forgettable|memorable|ordinary|special|interesting|boring|disappoint|dull|exciting|moving|powerful|weak|strong|amazing|awful|movie|film|book|show|meal|experience|performance|speech|music|concert|quality|stand out|leave much/i.test(
    ctx,
  );
}

function looksLikePersonWord(label: string, gloss: string | null): boolean {
  const head = normalizeLemmaKey(label).split(/\s+/)[0] ?? "";
  if (PERSON_LEMMAS.has(head)) return true;
  if (
    gloss &&
    /\b(someone|somebody|person|people|friend|stranger|manager|boss|colleague|employee|partner|spouse|fianc)/i.test(
      gloss,
    )
  ) {
    return true;
  }
  return false;
}

function targetTraitHint(target: Flashcard): string {
  const lemma = cardLemma(target).replace(/\s*\([^)]*\)\s*/g, "").trim();
  const g = shortGlossPhrase(plainDef(target.definition ?? "", 100));
  return g ? `“${lemma}” (${g})` : `“${lemma}”`;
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
  target: Flashcard,
): PassageOptionFeedback {
  const gloss = glossForLemma(label, pool);
  const ctx = `${before} ${after}`.toLowerCase();
  const l = label.toLowerCase();
  const word = label.trim().split(/\s+/)[0] ?? label.trim();
  const mean = shortGlossPhrase(gloss);
  const need = targetTraitHint(target);
  const line = truncate(plugInLine(before, after, word), 72);
  const subject = extractSubjectBeforeWas(before);

  let summary: string;
  let reasonType = inferPassageWrongReason(label, before, after, gloss);

  if (
    /stopped at|went to the/.test(ctx) &&
    /fill up|fuel|car|vehicle/.test(ctx)
  ) {
    if (/fiancé|fiance|marry|engaged|spouse/.test(l)) {
      summary = `❌ ${mean ? `“${word}” = ${mean}. ` : ""}“…${line}” — a person, not somewhere you stop for fuel.`;
      reasonType = "category";
    } else if (/mystery|abstract|concept/.test(l)) {
      summary = `❌ ${mean ? `“${word}” = ${mean}. ` : ""}“…${line}” needs a place (station, garage), not an idea.`;
      reasonType = "category";
    } else if (/expose|reveal|^to\s+\w+/.test(l)) {
      summary = `❌ “…${line}” needs a noun (place), not a verb phrase like “${word}”.`;
      reasonType = "grammar";
    } else if (/parking lot/.test(l) && !/park/.test(ctx)) {
      summary = `❌ “…${line}” — you park there; “fill up” means buying fuel, not parking.`;
      reasonType = "unnatural";
    } else if (/garage/.test(l) && /fill up/.test(ctx)) {
      summary = `❌ “…${line}” — a garage works, but “fill up” strongly points to a fuel station.`;
      reasonType = "unnatural";
    } else {
      summary = `❌ ${mean ? `“${word}” = ${mean}. ` : ""}“…${line}” doesn’t match stopping to refuel.`;
      reasonType = "category";
    }
  } else if (/special dinner|anniversary|celebration/.test(ctx)) {
    if (/war|fight|ceasefire|conflict|harm|risk/.test(l + (gloss ?? ""))) {
      summary = `❌ ${mean ? `“${word}” = ${mean}. ` : ""}“…${line}” drags in conflict — the sentence is about a celebration.`;
      reasonType = "category";
    } else {
      summary = `❌ ${mean ? `“${word}” = ${mean}. ` : ""}“…${line}” clashes with a celebration/date; need ${need}.`;
      reasonType = "category";
    }
  } else if (looksLikePersonWord(label, gloss) && isTraitOrQualitySlot(before, after)) {
    const subj = subject ? `${subject} ` : "this ";
    summary = mean
      ? `❌ “${word}” = ${mean} — a person. “…${line}” makes ${subj}read as a person; need ${need}.`
      : `❌ “${word}” is a person. “…${line}” doesn’t describe the ${subj}— need ${need}.`;
    reasonType = "category";
  } else if (
    word.toLowerCase() === "stranger" &&
    isTraitOrQualitySlot(before, after)
  ) {
    summary = `❌ “stranger” = someone unknown, not “more strange”. “…${line}” is about how memorable ${subject ?? "it"} was — need ${need}.`;
    reasonType = "category";
  } else if (/\bto\s*$/.test(before.trim()) && /^(to\s+)?[a-z]/i.test(label)) {
    summary = `❌ After “to” you need a bare verb/phrase, not “${word}” as inserted: “…${line}”.`;
    reasonType = "grammar";
  } else if (mean) {
    summary = `❌ “${word}” ≈ ${mean}. If you put it in: “…${line}” — that sense doesn’t match; need ${need}.`;
    reasonType = reasonType ?? "collocation";
  } else {
    summary = `❌ “…${line}” doesn’t work here — the blank needs ${need}.`;
    reasonType = "category";
  }

  return {
    miniGloss: undefined,
    summary: truncate(summary, 168),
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
  /wrong sense for the highlighted|right sense for the highlighted|this is the right sense|doesn't fit the meaning|doesn't collocate|meaning mismatch|not what the highlighted phrase means here|focus on how/i;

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

/** Context MC label: first sentence/clause, full text (UI wraps; no mid-word chop). */
export function formatContextOptionLabel(raw: string): string {
  const plain = plainDef(raw, 1200);
  const first =
    plain.split(/[.;!?]/).find((s) => s.trim().length > 8)?.trim() ?? plain;
  return sanitizeMcOptionLabel(first.trim());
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
    ? sanitizeMcOptionLabel(
        truncate(def.split(/[.;]/)[0]?.trim() ?? def, 72),
      )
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
  const miniGloss = sanitizeMcOptionLabel(
    truncate(wrongLabel.split(/[.;]/)[0]?.trim() ?? wrongLabel, 72),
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
