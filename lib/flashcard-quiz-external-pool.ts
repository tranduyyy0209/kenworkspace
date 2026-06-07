import type { Flashcard } from "@/lib/flashcard-storage";
import type {
  AiCardQuiz,
  AiContextQuestion,
  AiGapQuestion,
  AiPassageClozeQuestion,
  AiQuizOption,
} from "@/lib/flashcard-quiz-ai";
import { sanitizeMcOptionLabel } from "@/lib/flashcard-display";
import { cardLemma } from "@/lib/flashcard-quiz";
import { pickPassageCategoryDistractors } from "@/lib/flashcard-passage-distractors";
import {
  cardContextGloss,
  formatContextOptionLabel,
  trimContextOptionLabel,
} from "@/lib/flashcard-context-gloss";
import {
  alignHighlightToSentence,
  normalizeQuizSentence,
} from "@/lib/flashcard-context-highlight";
import { formatContextQuizOptionLabel } from "@/lib/flashcard-context-gloss";
import {
  englishContextOptionLabel,
  ensureEnglishContextOptions,
  isSafeEnglishContextOptionLabel,
} from "@/lib/flashcard-context-options-en";
import {
  blankSurround,
  glossSemanticScore,
  pickNearMissParaphrases,
  semanticSimilarityScore,
  tokenizeGapContext,
  tokenizeSentenceContext,
} from "@/lib/flashcard-quiz-feedback";

/** B2–C1 distractors — not tied to the learner's saved list. */
const EXTERNAL_VOCAB: ReadonlyArray<{ lemma: string; gloss: string }> = [
  { lemma: "mitigate", gloss: "make something less harmful or severe" },
  { lemma: "ubiquitous", gloss: "seeming to be everywhere at once" },
  { lemma: "paradigm", gloss: "a typical pattern or model of something" },
  { lemma: "feasible", gloss: "possible and practical to do" },
  { lemma: "inherent", gloss: "existing as a basic part of something" },
  { lemma: "scrutiny", gloss: "careful and detailed examination" },
  { lemma: "coherent", gloss: "logical and easy to understand" },
  { lemma: "ambiguous", gloss: "having more than one possible meaning" },
  { lemma: "plausible", gloss: "seeming reasonable or believable" },
  { lemma: "reluctant", gloss: "unwilling and hesitant to act" },
  { lemma: "substantial", gloss: "large in amount, size, or importance" },
  { lemma: "preliminary", gloss: "coming before the main part" },
  { lemma: "compelling", gloss: "very convincing or interesting" },
  { lemma: "deteriorate", gloss: "become steadily worse" },
  { lemma: "fluctuate", gloss: "change frequently up and down" },
  { lemma: "alleviate", gloss: "make pain or a problem less severe" },
  { lemma: "undermine", gloss: "weaken something gradually" },
  { lemma: "facilitate", gloss: "make an action or process easier" },
  { lemma: "predominant", gloss: "more noticeable than anything else" },
  { lemma: "tentative", gloss: "not certain or fixed yet" },
  { lemma: "resilient", gloss: "able to recover quickly from difficulty" },
  { lemma: "arbitrary", gloss: "based on random choice, not reason" },
  { lemma: "empirical", gloss: "based on observation or experiment" },
  { lemma: "hypothesis", gloss: "an idea tested by investigation" },
  { lemma: "correlate", gloss: "have a mutual relationship or connection" },
  { lemma: "discrepancy", gloss: "a difference that should not be there" },
  { lemma: "consolidate", gloss: "combine into a single stronger whole" },
  { lemma: "detrimental", gloss: "causing harm or damage" },
  { lemma: "exacerbate", gloss: "make a bad situation worse" },
  { lemma: "jurisdiction", gloss: "official power to make legal decisions" },
  { lemma: "legitimate", gloss: "reasonable, fair, or legally acceptable" },
  { lemma: "notion", gloss: "a belief or idea about something" },
  { lemma: "implication", gloss: "a possible effect or meaning involved" },
  { lemma: "inference", gloss: "a conclusion drawn from evidence" },
  { lemma: "analogy", gloss: "a comparison to explain an idea" },
  { lemma: "rhetoric", gloss: "language used to persuade" },
  { lemma: "advocate", gloss: "publicly support a cause or policy" },
  { lemma: "allocate", gloss: "distribute for a particular purpose" },
  { lemma: "comply", gloss: "act according to a rule or request" },
  { lemma: "constrain", gloss: "limit or restrict severely" },
  { lemma: "contemplate", gloss: "think about carefully for a long time" },
  { lemma: "contradict", gloss: "say the opposite of something else" },
  { lemma: "convene", gloss: "come together for a formal meeting" },
  { lemma: "corroborate", gloss: "confirm with supporting evidence" },
  { lemma: "culminate", gloss: "reach a final climactic point" },
  { lemma: "deplete", gloss: "use up the supply of something" },
  { lemma: "clear out", gloss: "remove items to make space available" },
  { lemma: "empty out", gloss: "remove contents so a container has more room" },
  { lemma: "free up", gloss: "make something available by removing what blocks it" },
  { lemma: "make room", gloss: "create space by moving or removing things" },
  { lemma: "devise", gloss: "invent a plan or method carefully" },
  { lemma: "disperse", gloss: "spread over a wide area" },
  { lemma: "elicit", gloss: "draw out a reaction or answer" },
  { lemma: "encompass", gloss: "include a wide range of things" },
  { lemma: "endeavor", gloss: "try hard to achieve something" },
  { lemma: "equate", gloss: "consider two things as equal" },
  { lemma: "erode", gloss: "gradually wear away or weaken" },
  { lemma: "evoke", gloss: "bring a feeling or image to mind" },
  { lemma: "exempt", gloss: "free from an obligation or rule" },
  { lemma: "explicit", gloss: "stated clearly, leaving no doubt" },
  { lemma: "formulate", gloss: "create or express an idea precisely" },
  { lemma: "foster", gloss: "encourage development of something" },
  { lemma: "gauge", gloss: "measure or judge the amount of something" },
  { lemma: "hinder", gloss: "make it difficult for progress" },
  { lemma: "incur", gloss: "become subject to something unpleasant" },
  { lemma: "indigenous", gloss: "originating naturally in a place" },
  { lemma: "invoke", gloss: "cite or appeal to as authority" },
  { lemma: "jeopardize", gloss: "put something at risk of harm" },
  { lemma: "manifest", gloss: "show clearly through signs or actions" },
  { lemma: "marginal", gloss: "small and not very important" },
  { lemma: "mediate", gloss: "help settle a dispute between sides" },
  { lemma: "negate", gloss: "make something ineffective" },
  { lemma: "nuance", gloss: "a subtle difference in meaning" },
  { lemma: "offset", gloss: "counterbalance one thing with another" },
  { lemma: "orient", gloss: "align or adapt to circumstances" },
  { lemma: "perceive", gloss: "become aware of through the senses" },
  { lemma: "persist", gloss: "continue firmly despite difficulty" },
  { lemma: "pertinent", gloss: "relevant to the matter at hand" },
  { lemma: "preclude", gloss: "prevent from happening" },
  { lemma: "presume", gloss: "suppose something is true without proof" },
  { lemma: "proliferate", gloss: "increase rapidly in number" },
  { lemma: "prone", gloss: "likely to suffer from something" },
  { lemma: "reconcile", gloss: "make two conflicting ideas consistent" },
  { lemma: "reinforce", gloss: "strengthen with extra support" },
  { lemma: "relinquish", gloss: "give up power or possession" },
  { lemma: "replicate", gloss: "copy or repeat a process exactly" },
  { lemma: "retain", gloss: "continue to have or keep" },
  { lemma: "scrutinize", gloss: "examine closely and critically" },
  { lemma: "simulate", gloss: "imitate conditions for study or training" },
  { lemma: "stipulate", gloss: "demand as part of an agreement" },
  { lemma: "subordinate", gloss: "lower in rank or importance" },
  { lemma: "supersede", gloss: "replace something older" },
  { lemma: "surpass", gloss: "be greater or better than" },
  { lemma: "sustain", gloss: "keep going over time" },
  { lemma: "tangible", gloss: "clear enough to touch or measure" },
  { lemma: "terminate", gloss: "bring to an end" },
  { lemma: "transient", gloss: "lasting only for a short time" },
  { lemma: "underpin", gloss: "support from below; justify" },
  { lemma: "unprecedented", gloss: "never done or known before" },
  { lemma: "validate", gloss: "check or prove something is correct" },
  { lemma: "versatile", gloss: "able to adapt to many uses" },
  { lemma: "viable", gloss: "capable of working successfully" },
  { lemma: "volatile", gloss: "likely to change suddenly" },
  { lemma: "warrant", gloss: "justify or make an action necessary" },
];

function shuffle<T>(arr: readonly T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function normalizeKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function shortGlossFromCard(c: Flashcard): string {
  const d = (c.definition || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!d) return "";
  return trimContextOptionLabel(d);
}

/** Lemmas / words already in the learner's collection (exclude from distractors). */
export function learnerPoolLemmaSet(pool: Flashcard[]): Set<string> {
  const set = new Set<string>();
  for (const c of pool) {
    const lemma = normalizeKey(cardLemma(c));
    if (lemma) set.add(lemma);
    const raw = normalizeKey(c.word);
    if (raw) set.add(raw);
    const first = raw.split(/\s+/)[0];
    if (first && first.length > 2) set.add(first);
  }
  return set;
}

function learnerPoolGlossSet(pool: Flashcard[]): Set<string> {
  const set = new Set<string>();
  for (const c of pool) {
    const g = normalizeKey(shortGlossFromCard(c));
    if (g && g !== "—") set.add(g);
  }
  return set;
}

/** Learner-facing gloss for a word from the external B2–C1 pool. */
export function lookupExternalGlossForLemma(lemma: string): string | null {
  const key = normalizeKey(lemma);
  if (!key) return null;
  for (const entry of EXTERNAL_VOCAB) {
    if (normalizeKey(entry.lemma) === key) return entry.gloss;
  }
  return null;
}

/** Wrong-option lemmas from outside the learner list (for gap / passage MC). */
export function pickExternalLemmaDistractors(opts: {
  correct: string;
  pool: Flashcard[];
  count: number;
}): string[] {
  const banned = learnerPoolLemmaSet(opts.pool);
  banned.add(normalizeKey(opts.correct));
  const out: string[] = [];

  for (const entry of shuffle(EXTERNAL_VOCAB)) {
    const lemma = entry.lemma.trim();
    const key = normalizeKey(lemma);
    if (!key || banned.has(key)) continue;
    if (out.some((x) => normalizeKey(x) === key)) continue;
    out.push(lemma);
    if (out.length >= opts.count) break;
  }
  return out;
}

/** Other saved cards' lemmas (plausible wrong answers — not easy elimination). */
export function pickPoolLemmaDistractors(opts: {
  correct: string;
  card: Flashcard;
  pool: Flashcard[];
  count: number;
}): string[] {
  const banned = new Set<string>();
  banned.add(normalizeKey(opts.correct));
  const out: string[] = [];

  for (const c of shuffle(opts.pool.filter((p) => p.id !== opts.card.id))) {
    const lemma = cardLemma(c).replace(/\s*\([^)]*\)\s*/g, " ").trim();
    const key = normalizeKey(lemma);
    if (!key || banned.has(key)) continue;
    if (out.some((x) => normalizeKey(x) === key)) continue;
    out.push(lemma);
    if (out.length >= opts.count) break;
  }
  return out;
}

/** Other saved cards' glosses (for context-meaning MC). */
export function pickPoolGlossDistractors(opts: {
  correctGloss: string;
  card: Flashcard;
  pool: Flashcard[];
  count: number;
}): string[] {
  const banned = new Set<string>();
  banned.add(normalizeKey(opts.correctGloss));
  const out: string[] = [];

  for (const c of shuffle(opts.pool.filter((p) => p.id !== opts.card.id))) {
      const gloss = formatContextOptionLabel(shortGlossFromCard(c));
    const key = normalizeKey(gloss);
    if (!gloss || gloss === "—" || banned.has(key)) continue;
    if (out.some((x) => normalizeKey(x) === key)) continue;
    out.push(gloss);
    if (out.length >= opts.count) break;
  }
  return out;
}

function preferNounLikeLemma(lemma: string): boolean {
  const w = lemma.trim().split(/\s+/).pop() ?? lemma;
  return !/(ate|ify|ize|ish)$/i.test(w);
}

function pickSemanticPoolLemmaDistractors(opts: {
  correct: string;
  card: Flashcard;
  pool: Flashcard[];
  count: number;
  contextTokens: Set<string>;
}): string[] {
  const banned = new Set<string>();
  banned.add(normalizeKey(opts.correct));
  const scored = shuffle(
    opts.pool.filter((p) => p.id !== opts.card.id),
  )
    .map((c) => {
      const lemma = cardLemma(c).replace(/\s*\([^)]*\)\s*/g, " ").trim();
      return {
        lemma,
        score: semanticSimilarityScore(c, opts.card, opts.contextTokens),
      };
    })
    .filter((x) => {
      const key = normalizeKey(x.lemma);
      return key && !banned.has(key);
    })
    .sort((a, b) => b.score - a.score);

  const out: string[] = [];
  for (const { lemma } of scored) {
    if (out.length >= opts.count) break;
    if (out.some((x) => x.toLowerCase() === lemma.toLowerCase())) continue;
    out.push(lemma);
  }
  return out;
}

function pickSemanticExternalLemmaDistractors(opts: {
  correct: string;
  card: Flashcard;
  pool: Flashcard[];
  count: number;
  contextTokens: Set<string>;
}): string[] {
  const banned = learnerPoolLemmaSet(opts.pool);
  banned.add(normalizeKey(opts.correct));
  const anchorTokens = tokenizeGapContext(
    opts.card.definition ?? "",
    opts.card.example ?? "",
  );
  const ranked = shuffle(EXTERNAL_VOCAB)
    .map((entry) => {
      const glossTokens = tokenizeGapContext(entry.gloss, entry.gloss);
      let score = 0;
      for (const t of glossTokens) {
        if (opts.contextTokens.has(t)) score += 3;
        if (anchorTokens.has(t)) score += 2;
      }
      return { lemma: entry.lemma, score };
    })
    .filter((x) => {
      const key = normalizeKey(x.lemma);
      return key && !banned.has(key);
    })
    .sort((a, b) => b.score - a.score);

  const out: string[] = [];
  for (const { lemma } of ranked) {
    if (out.length >= opts.count) break;
    if (out.some((x) => x.toLowerCase() === lemma.toLowerCase())) continue;
    out.push(lemma);
  }
  return out;
}

/** Passage blanks: prefer same semantic field (harder than random pool words). */
export function pickSemanticLemmaDistractors(
  correct: string,
  card: Flashcard,
  pool: Flashcard[],
  surround: { before: string; after: string },
): string[] {
  const contextTokens = tokenizeGapContext(surround.before, surround.after);
  const othersInPool = pool.filter((p) => p.id !== card.id).length;
  const poolCount = othersInPool >= 3 ? 3 : othersInPool >= 1 ? othersInPool : 0;

  const poolWrong = pickSemanticPoolLemmaDistractors({
    correct,
    card,
    pool,
    count: poolCount,
    contextTokens,
  });

  const needExternal = Math.max(0, 3 - poolWrong.length);
  if (needExternal === 0) return shuffle(poolWrong).slice(0, 3);

  const external = pickSemanticExternalLemmaDistractors({
    correct,
    card,
    pool,
    count: needExternal + 4,
    contextTokens,
  });

  const out = [...poolWrong];
  for (const e of external) {
    if (out.length >= 3) break;
    if (out.some((x) => x.toLowerCase() === e.toLowerCase())) continue;
    out.push(e);
  }
  return shuffle(out).slice(0, 3);
}

/**
 * Wrong options from the learner's saved words when possible; at most one outside word.
 */
export function pickMixedLemmaDistractors(
  correct: string,
  card: Flashcard,
  pool: Flashcard[],
): string[] {
  const othersInPool = pool.filter((p) => p.id !== card.id).length;
  const poolCount = othersInPool >= 3 ? 3 : othersInPool >= 1 ? othersInPool : 0;

  const poolWrong = pickPoolLemmaDistractors({
    correct,
    card,
    pool,
    count: poolCount,
  });

  const needExternal = Math.max(0, 3 - poolWrong.length);
  if (needExternal === 0) return shuffle(poolWrong).slice(0, 3);

  const wantNounish = preferNounLikeLemma(correct);
  const external = pickExternalLemmaDistractors({ correct, pool, count: 12 });
  const ranked = wantNounish
    ? [...external.filter(preferNounLikeLemma), ...external]
    : external;

  const out = [...poolWrong];
  for (const e of ranked) {
    if (out.length >= 3) break;
    if (out.some((x) => x.toLowerCase() === e.toLowerCase())) continue;
    out.push(e);
  }
  return shuffle(out).slice(0, 3);
}

function pickSemanticPoolGlossDistractors(opts: {
  correctGloss: string;
  card: Flashcard;
  pool: Flashcard[];
  count: number;
  sentenceTokens: Set<string>;
}): string[] {
  const banned = new Set<string>();
  banned.add(normalizeKey(opts.correctGloss));
  const anchorGloss = opts.correctGloss;

  const scored = shuffle(
    opts.pool.filter((p) => p.id !== opts.card.id),
  )
    .map((c) => {
      const gloss = formatContextOptionLabel(shortGlossFromCard(c));
      return {
        gloss,
        score: glossSemanticScore(gloss, opts.sentenceTokens, anchorGloss),
      };
    })
    .filter((x) => {
      const key = normalizeKey(x.gloss);
      return key && key !== "—" && !banned.has(key) && x.score > -10;
    })
    .sort((a, b) => b.score - a.score);

  const out: string[] = [];
  for (const { gloss } of scored) {
    if (out.length >= opts.count) break;
    if (out.some((x) => normalizeKey(x) === normalizeKey(gloss))) continue;
    out.push(gloss);
  }
  return out;
}

function pickSemanticExternalGlossDistractors(opts: {
  correctGloss: string;
  pool: Flashcard[];
  count: number;
  sentenceTokens: Set<string>;
}): string[] {
  const banned = learnerPoolGlossSet(opts.pool);
  banned.add(normalizeKey(opts.correctGloss));

  const ranked = shuffle(EXTERNAL_VOCAB)
    .map((entry) => ({
      gloss: entry.gloss.trim(),
      score: glossSemanticScore(
        entry.gloss,
        opts.sentenceTokens,
        opts.correctGloss,
      ),
    }))
    .filter((x) => {
      const key = normalizeKey(x.gloss);
      return key && !banned.has(key);
    })
    .sort((a, b) => b.score - a.score);

  const out: string[] = [];
  for (const { gloss, score } of ranked) {
    if (out.length >= opts.count) break;
    if (score < -5) continue;
    if (out.some((x) => normalizeKey(x) === normalizeKey(gloss))) continue;
    out.push(gloss);
  }
  return out;
}

/** Context meaning MC: near-miss glosses from the same semantic field. */
export function pickSemanticGlossDistractors(
  correctGloss: string,
  card: Flashcard,
  pool: Flashcard[],
  sentence: string,
): string[] {
  const sentenceTokens = tokenizeSentenceContext(sentence);
  const othersInPool = pool.filter((p) => p.id !== card.id).length;
  const poolCount = othersInPool >= 3 ? 3 : othersInPool >= 1 ? othersInPool : 0;

  const poolWrong = pickSemanticPoolGlossDistractors({
    correctGloss,
    card,
    pool,
    count: poolCount,
    sentenceTokens,
  });

  const out = [...poolWrong];
  const need = 3 - out.length;
  if (need > 0) {
    const external = pickSemanticExternalGlossDistractors({
      correctGloss,
      pool,
      count: need + 4,
      sentenceTokens,
    });
    for (const g of external) {
      if (out.length >= 3) break;
      if (out.some((x) => normalizeKey(x) === normalizeKey(g))) continue;
      out.push(formatContextOptionLabel(g));
    }
  }
  if (out.length < 3) {
    for (const p of pickNearMissParaphrases(correctGloss, 3 - out.length)) {
      if (out.length >= 3) break;
      if (out.some((x) => normalizeKey(x) === normalizeKey(p))) continue;
      out.push(p);
    }
  }
  return shuffle(out).slice(0, 3);
}

export function rebuildContextMeaningMc(
  block: AiContextQuestion,
  card: Flashcard,
  pool: Flashcard[],
): AiContextQuestion {
  const lemma = cardLemma(card).replace(/\s*\([^)]*\)\s*/g, "").trim();
  const sentence = normalizeQuizSentence(block.sentence);
  const highlight = alignHighlightToSentence(
    sentence,
    block.highlight?.trim() || lemma,
    lemma,
  );
  const formattedOptions = block.options
    .map((opt) => ({
      ...opt,
      label: formatContextQuizOptionLabel(opt.label),
    }))
    .filter((opt) => opt.label.length >= 6);

  let withEnglish = ensureEnglishContextOptions({
    ...block,
    sentence,
    highlight,
    options: formattedOptions,
    correctId: block.correctId,
  });

  const needsPoolRebuild =
    withEnglish.options.length < 4 ||
    withEnglish.options.some((o) => !isSafeEnglishContextOptionLabel(o.label));

  if (needsPoolRebuild) {
    const correctGloss = englishContextOptionLabel(cardContextGloss(card));
    if (correctGloss && isSafeEnglishContextOptionLabel(correctGloss)) {
      const poolDistractors = pickSemanticGlossDistractors(
        correctGloss,
        card,
        pool,
        sentence,
      )
        .map((d) => englishContextOptionLabel(d))
        .filter(isSafeEnglishContextOptionLabel);

      withEnglish = ensureEnglishContextOptions({
        ...block,
        sentence,
        highlight,
        options: [
          { id: block.correctId, label: correctGloss },
          ...poolDistractors.slice(0, 3).map((label, i) => ({
            id: `ctx-pool-${i}`,
            label,
          })),
        ],
        correctId: block.correctId,
      });
    }
  }

  return withEnglish;
}

/** Wrong glosses from saved cards when possible; at most one external gloss. */
export function pickMixedGlossDistractors(
  correctGloss: string,
  card: Flashcard,
  pool: Flashcard[],
): string[] {
  const othersInPool = pool.filter((p) => p.id !== card.id).length;
  const poolCount = othersInPool >= 3 ? 3 : othersInPool >= 1 ? othersInPool : 0;

  const poolWrong = pickPoolGlossDistractors({
    correctGloss,
    card,
    pool,
    count: poolCount,
  });

  const needExternal = Math.max(0, 3 - poolWrong.length);
  if (needExternal === 0) return shuffle(poolWrong).slice(0, 3);

  const external = pickExternalGlossDistractors({
    correctGloss,
    pool,
    count: 6,
  });
  const out = [...poolWrong];
  for (const e of external) {
    if (out.length >= 3) break;
    if (out.some((x) => normalizeKey(x) === normalizeKey(e))) continue;
    out.push(e);
  }
  return shuffle(out).slice(0, 3);
}

/** Wrong-option glosses from outside the learner list (for context meaning MC). */
export function pickExternalGlossDistractors(opts: {
  correctGloss: string;
  pool: Flashcard[];
  count: number;
}): string[] {
  const banned = learnerPoolGlossSet(opts.pool);
  banned.add(normalizeKey(opts.correctGloss));
  const out: string[] = [];

  for (const entry of shuffle(EXTERNAL_VOCAB)) {
    const gloss = formatContextOptionLabel(entry.gloss.trim());
    const key = normalizeKey(gloss);
    if (!key || banned.has(key)) continue;
    if (out.some((x) => normalizeKey(x) === key)) continue;
    out.push(gloss);
    if (out.length >= opts.count) break;
  }
  return out;
}

const MC_IDS = ["a", "b", "c", "d"] as const;

export function rebuildLemmaMcOptions(
  correctLabel: string,
  correctId: string,
  distractors: string[],
  wrongIdPrefix: string,
): { options: AiQuizOption[]; correctId: string } {
  const correct = sanitizeMcOptionLabel(correctLabel);
  const options = shuffle([
    { id: correctId, label: correct },
    ...distractors.slice(0, 3).map((label, i) => ({
      id: `${wrongIdPrefix}${i}`,
      label: sanitizeMcOptionLabel(label),
    })),
  ]).map((o, i) => ({ ...o, id: MC_IDS[i] ?? o.id }));
  const correctIdOut =
    options.find(
      (o) =>
        o.label.trim().toLowerCase() === correct.trim().toLowerCase(),
    )?.id ?? options[0]!.id;
  return { options, correctId: correctIdOut };
}

/** Re-mix MC distractors: mostly from learner list; at most one external word. */
export function externalizeQuizDistractors(
  quiz: AiCardQuiz,
  card: Flashcard,
  pool: Flashcard[],
): AiCardQuiz {
  const context: AiContextQuestion | null = quiz.context
    ? rebuildContextMeaningMc(quiz.context, card, pool)
    : null;

  const gap: AiGapQuestion | null =
    quiz.gap && quiz.gap.options.length > 0
      ? (() => {
          const correctLabel = quiz.gap!.answer.trim() || cardLemma(card);
          const { options, correctId } = rebuildLemmaMcOptions(
            correctLabel,
            card.id,
            pickMixedLemmaDistractors(correctLabel, card, pool),
            "gap-d",
          );
          return { ...quiz.gap!, options, correctId };
        })()
      : quiz.gap;

  let passage: AiPassageClozeQuestion | null = quiz.passage;
  if (passage) {
    const blanks = passage.blanks.map((blank) => {
      const correctLabel =
        blank.options.find((o) => o.id === blank.correctId)?.label.trim() ??
        "";
      if (!correctLabel) return blank;
      const surround = blankSurround(passage!.passage, blank.id);
      const cleanCorrect = sanitizeMcOptionLabel(correctLabel);
      const { options, correctId } = rebuildLemmaMcOptions(
        cleanCorrect,
        blank.correctId,
        pickPassageCategoryDistractors(cleanCorrect, surround),
        `p${blank.id}-`,
      );
      return { ...blank, options, correctId };
    });
    passage = { ...passage, blanks };
  }

  return {
    context,
    sentence: quiz.sentence,
    gap,
    order: quiz.order,
    passage,
  };
}
