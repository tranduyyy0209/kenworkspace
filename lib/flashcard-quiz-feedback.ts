import type { QuizFeedbackReason } from "@/lib/flashcard-quiz-ai";
import type { Flashcard } from "@/lib/flashcard-storage";
import { sanitizeMcOptionLabel } from "@/lib/flashcard-display";
import { cardLemma } from "@/lib/flashcard-quiz";
import { lookupExternalGlossForLemma } from "@/lib/flashcard-quiz-external-pool";
import { quizTargetPhrases } from "@/lib/flashcard-sentence-distractors";

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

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

/** Strip full-sentence quotes from wrong-option lines (sentence already shown above). */
export function externalizeWrongExplanation(
  explanation: string,
  optionLabel?: string,
): string {
  let s = explanation.replace(/\s+/g, " ").trim();
  if (!s) return s;

  s = s.replace(
    /^Misuses\s+["'""].+?["'""]\s*\([^)]+\)\s*\.?\s*/i,
    "❌ ",
  );

  const inQuoted = /^In\s+["'""].+?["'""]\s*,\s*/i;
  if (inQuoted.test(s)) {
    s = s.replace(inQuoted, "❌ ");
  }

  const label = optionLabel?.replace(/\s+/g, " ").trim() ?? "";
  if (label.length >= 28) {
    const leadQuote = s.match(/^["'""](.+?)["'""]\s*[-–—:]\s*/);
    if (leadQuote && leadQuote[1]!.length >= 24) {
      const rest = s.slice(leadQuote[0].length).trim();
      if (rest) s = rest.startsWith("❌") ? rest : `❌ ${rest}`;
    }
    const lower = label.toLowerCase();
    if (s.toLowerCase().includes(lower.slice(0, Math.min(48, lower.length)))) {
      const split = s.split(/\s+[-–—]\s+/);
      if (split.length > 1) {
        const tail = split.slice(1).join(" — ").trim();
        if (tail.length >= 12) {
          s = tail.startsWith("❌") ? tail : `❌ ${tail}`;
        }
      }
    }
  }

  if (!s.startsWith("✅") && !s.startsWith("❌")) {
    s = `❌ ${s}`;
  }
  return truncate(s, 150);
}

export function aiExplanationToFeedback(
  explanation: string,
  explanationDetail?: string,
  reasonType?: QuizFeedbackReason,
  optionLabel?: string,
): PassageOptionFeedback | null {
  let summary = explanation.trim();
  if (!summary || isVerbosePassageExplanation(summary)) return null;
  if (optionLabel && reasonType) {
    summary = externalizeWrongExplanation(summary, optionLabel);
  } else if (optionLabel && !summary.startsWith("✅")) {
    summary = externalizeWrongExplanation(summary, optionLabel);
  }
  return {
    summary: truncate(summary, 150),
    detail: explanationDetail?.trim()
      ? truncate(explanationDetail.trim(), 280)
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

export {
  cardContextGloss,
  formatContextOptionLabel,
  isValidContextOptionLabel,
} from "@/lib/flashcard-context-gloss";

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
  _highlight: string,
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

const GENERIC_SENTENCE_EXPL =
  /Misuses\s+[“"']?.+[”"']?\s*\(grammar|grammar, collocation, or sense|Natural use of\s+[“"']|Natural use here|doesn't fit|does not fit|wrong usage|incorrect usage/i;

export function isGenericSentenceExplanation(text: string): boolean {
  return GENERIC_SENTENCE_EXPL.test(text) || isVerbosePassageExplanation(text);
}

export type SentenceOptionFeedback = PassageOptionFeedback & {
  wrongHighlight?: string;
  microTip?: string;
};

function findPhraseSpan(sentence: string, phrases: string[]): string | undefined {
  const lower = sentence.toLowerCase();
  for (const p of phrases) {
    const needle = p.toLowerCase();
    const idx = lower.indexOf(needle);
    if (idx >= 0) return sentence.slice(idx, idx + needle.length);
  }
  return undefined;
}

/** Rule-based diagnosis for sentence-pick wrong options. */
export function detectSentenceUsageIssue(
  sentence: string,
  phrases: string[],
): SentenceOptionFeedback | null {
  const s = sentence.replace(/\s+/g, " ").trim();
  if (!s) return null;

  const passiveBase = s.match(/\b(was|were)\s+(get\s+rid\s+of)\b/i);
  if (passiveBase) {
    return {
      reasonType: "grammar",
      wrongHighlight: passiveBase[0],
      summary: `❌ After “${passiveBase[1]}”, use a past participle (“got rid of” / “were removed”), not “${passiveBase[2]}”.`,
    };
  }

  const missingOf = s.match(/\b(get\s+rid)\s+(?!of\b)(\w+)/i);
  if (missingOf && phrases.some((p) => /get\s+rid/i.test(p))) {
    return {
      reasonType: "grammar",
      wrongHighlight: missingOf[0],
      summary: `❌ Missing “of” — the phrasal verb is “get rid of”, not “get rid ${missingOf[2]}”.`,
    };
  }

  const wrongPrepFor = s.match(/\b(getting\s+rid\s+for)\b/i);
  if (wrongPrepFor) {
    return {
      reasonType: "grammar",
      wrongHighlight: wrongPrepFor[0],
      summary: '❌ Wrong preposition: say “getting rid of”, not “getting rid for”.',
    };
  }

  const wrongPrepIn = s.match(/\b(get\s+rid\s+in)\b/i);
  if (wrongPrepIn) {
    return {
      reasonType: "grammar",
      wrongHighlight: wrongPrepIn[0],
      summary: '❌ Wrong preposition: “get rid of” + object, not “get rid in”.',
    };
  }

  for (const p of phrases) {
    const re = new RegExp(`(${escapeRegex(p)}\\s+){2,}`, "i");
    const m = s.match(re);
    if (m) {
      return {
        reasonType: "grammar",
        wrongHighlight: m[0].trim(),
        summary: `❌ Repeated phrase — use “${p.trim()}” only once.`,
      };
    }
  }

  const toAfterBe = s.match(/\b(was|were)\s+to\s+([a-z][\w\s]{0,40})/i);
  if (toAfterBe && phrases.some((p) => toAfterBe[2]!.toLowerCase().includes(p.toLowerCase().split(/\s+/)[0]!))) {
    return {
      reasonType: "grammar",
      wrongHighlight: toAfterBe[0],
      summary: `❌ After “${toAfterBe[1]}” you need a participle or adjective, not “to …” here.`,
    };
  }

  if (/\bmissing out\b/i.test(s) && !/\bmissing out on\b/i.test(s) && phrases.some((p) => /missing out/i.test(p))) {
    const span = s.match(/\bmissing out\b/i)?.[0];
    return {
      reasonType: "collocation",
      wrongHighlight: span,
      summary: '❌ Incomplete phrase — say “missing out on” + something, not “missing out” alone.',
    };
  }

  if (/\bmissing out on the\b/i.test(s) && phrases.some((p) => /missing out/i.test(p))) {
    return {
      reasonType: "grammar",
      wrongHighlight: "missing out on the",
      summary: '❌ Extra “the” — “missing out on” is usually followed by a specific thing (e.g. “missing out on the chance”).',
    };
  }

  if (
    /\btried\s+to\s+get\s+rid\s+of\s+(?:the\s+)?\w*\s*notes\b/i.test(s) ||
    /\btried\s+to\s+get\s+rid\s+of\s+(?:the\s+)?meeting\s+notes\b/i.test(s)
  ) {
    return {
      reasonType: "unnatural",
      wrongHighlight: findPhraseSpan(s, ["get rid of"]),
      summary:
        '❌ Sounds unnatural — we usually “delete” or “destroy” notes, not “get rid of” them in this context.',
    };
  }

  if (/\b(?:the\s+)?documents\s+were\s+get\s+rid\b/i.test(s)) {
    return {
      reasonType: "grammar",
      wrongHighlight: s.match(/\bwere\s+get\s+rid(?:\s+of)?\b/i)?.[0],
      summary:
        '❌ Passive needs “were got rid of” (rare) or, more naturally, “were removed” / “were disposed of”.',
    };
  }

  const insertedTo = s.match(
    new RegExp(
      `\\bto\\s+(${phrases.map(escapeRegex).join("|")})\\b`,
      "i",
    ),
  );
  if (
    insertedTo &&
    /\b(?:documents|files|items|data)\s+were\s+to\b/i.test(s)
  ) {
    return {
      reasonType: "grammar",
      wrongHighlight: insertedTo[0],
      summary: `❌ “${insertedTo[0]}” cannot follow “were” — wrong verb form after a passive subject.`,
    };
  }

  return null;
}

function sentenceMicroTip(surface: string, card: Flashcard): string | undefined {
  const key = surface.toLowerCase();
  if (/\bget\s+rid\s+of\b/.test(key)) {
    return "Pattern: get rid of + noun · Similar: dispose of · throw away · remove";
  }
  if (/\bmissing out on\b/.test(key)) {
    return "Pattern: miss out on + opportunity/event · Similar: lose out on";
  }
  if (/\bcomprehensive\b/.test(key)) {
    return "Pattern: comprehensive + noun (review, plan) · Similar: thorough · complete";
  }
  const def = plainDef(card.definition ?? "", 60);
  if (surface.includes(" ") && def) {
    return `Pattern: ${surface} + …`;
  }
  return undefined;
}

export function isDefinitionDumpCorrectExplanation(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  return (
    /used naturally\s*[—–-]\s*means/i.test(t) ||
    /^in this card:/i.test(t) ||
    /\bmeans\s+(a|an|the)\s+/i.test(t) ||
    t.length > 72
  );
}

export function buildSentenceCorrectFeedback(
  card: Flashcard,
  lemma: string,
): SentenceOptionFeedback {
  const surface = cardLemma(card).replace(/\s*\([^)]*\)\s*/g, "").trim();
  const summary = surface
    ? `✅ Correct — natural use of “${surface}”.`
    : `✅ Correct — natural use of “${lemma}”.`;
  const microTip = sentenceMicroTip(surface, card);

  return {
    summary: truncate(summary, 80),
    detail: undefined,
    microTip,
  };
}

export function buildSentenceWrongFeedback(
  label: string,
  lemma: string,
  card: Flashcard,
  hintReason?: QuizFeedbackReason,
): SentenceOptionFeedback {
  const phrases = quizTargetPhrases(card.word, card.partOfSpeech);
  const detected = detectSentenceUsageIssue(label, phrases);
  if (detected) return detected;

  const span = findPhraseSpan(label, phrases);
  const surface = cardLemma(card).replace(/\s*\([^)]*\)\s*/g, "").trim();

  const reason = hintReason ?? "collocation";
  const templates: Record<QuizFeedbackReason, string> = {
    grammar: span
      ? `❌ Grammar breaks around “${span}” — check tense, preposition, or verb form with “${surface}”.`
      : `❌ Grammar doesn’t work with “${lemma}” in this sentence.`,
    collocation: span
      ? `❌ “${span}” doesn’t collocate naturally with the rest of this sentence.`
      : `❌ Unnatural collocation for “${surface}” here.`,
    unnatural: span
      ? `❌ “${span}” is grammatically possible but sounds odd in this context.`
      : `❌ Possible grammar, but this sentence doesn’t sound natural with “${surface}”.`,
    category: `❌ Wrong sense — this sentence doesn’t match how “${surface}” is normally used.`,
  };

  return {
    reasonType: reason,
    wrongHighlight: span,
    summary: truncate(templates[reason], 168),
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
