/** AI helpers for set naming and card placement (brain-mode clusters). */

export const FLASHCARD_REGISTERS = [
  "casual",
  "academic",
  "news",
  "workplace",
  "relationships",
  "daily",
  "other",
] as const;

export type FlashcardRegister = (typeof FLASHCARD_REGISTERS)[number];

export type SetSnapshot = {
  id: string;
  name: string;
  sampleWords: string[];
  cardCount: number;
};

/** Prefer ~5–12 broad buckets; avoid micro-sets from AI tidy. */
export const MIN_CARDS_TO_SUGGEST_NEW_SET = 5;
export const TARGET_LIBRARY_SET_COUNT = 12;

const BUCKET_MATCH_RULES: { suggested: RegExp; existing: RegExp }[] = [
  {
    suggested: /geopolit|conflict|military|diplomat|sanction|ceasefire|war|global|politic|news/i,
    existing: /world\s*news|^news$|geopolit/i,
  },
  {
    suggested: /ielts|writing task|task\s*1|task1|task\s*2|chart|graph|academic writing|cambridge/i,
    existing: /ielts/i,
  },
  {
    suggested: /ielts\s*writing|writing\s*task|task\s*1|charts?|graphs?/i,
    existing: /ielts.*writing|writing.*task/i,
  },
  {
    suggested: /workplace|office|work\s*problem|career|colleague|professional/i,
    existing: /workplace|work|office/i,
  },
  {
    suggested: /relationship|dating|partner|family|friendship/i,
    existing: /relationship/i,
  },
  {
    suggested: /daily|routine|errand|everyday|habit/i,
    existing: /daily|routine/i,
  },
  {
    suggested: /travel|places|trip|airport|hotel|tourism/i,
    existing: /travel|places/i,
  },
  {
    suggested: /movie|film|tv|series|entertainment/i,
    existing: /movie|film|tv|entertainment/i,
  },
];

export type SuggestPlacementResult = {
  action: "existing" | "create";
  setId: string | null;
  setName: string;
  register: FlashcardRegister;
  reason: string;
};

export type TidySetOutlier = {
  cardId: string;
  word: string;
  suggestedSetName: string;
  register: FlashcardRegister;
  reason: string;
};

export type TidySetResult = {
  suggestedSetName: string | null;
  setNameReason: string;
  outliers: TidySetOutlier[];
};

export type TidyAllSetRename = {
  setId: string;
  currentName: string;
  suggestedSetName: string;
  reason: string;
};

export type TidyAllMove = {
  cardId: string;
  word: string;
  fromSetName: string;
  suggestedSetName: string;
  register: FlashcardRegister;
  reason: string;
};

export type TidyAllResult = {
  setRenames: TidyAllSetRename[];
  moves: TidyAllMove[];
  summary: string;
};

export function parseJsonFromModel(raw: string): unknown {
  const json = raw.replace(/^```(?:json)?\n?/i, "").replace(/\n?```$/i, "").trim();
  return JSON.parse(json);
}

/** Robotic taxonomy labels (Mode · scene) — not how humans name folders. */
export function looksLikeTaxonomySetName(name: string): boolean {
  const n = name.trim();
  if (!n) return true;
  if (n.includes("·")) return true;
  if (n.split(/\s+/).filter(Boolean).length > 5) return true;
  const lower = n.toLowerCase();
  if (/\bgeneral vocabulary\b/.test(lower)) return true;
  if (/\bgeopolitics & conflicts\b/.test(lower)) return true;
  return false;
}

/** Strip "Mode · scene" into a short folder-style label when the model slips. */
export function humanizeSetNameSuggestion(name: string): string {
  let n = name.trim();
  if (!n) return n;
  if (n.includes("·")) {
    const parts = n.split("·").map((p) => p.trim()).filter(Boolean);
    n = parts.length > 1 ? (parts[parts.length - 1] ?? n) : n;
  }
  const lower = n.toLowerCase();
  if (lower === "general vocabulary" || lower === "general" || lower === "vocabulary") {
    return "Vocabulary";
  }
  if (lower.includes("geopolitics") || lower.includes("conflict") || lower.includes("diplomat")) {
    return "World news";
  }
  if (lower.includes("writing task 1") || lower === "task 1") return "IELTS Writing Task 1";
  if (n.length > 36) n = n.slice(0, 36).trim();
  return n;
}

function normalizeSetName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s*·\s*/g, " ")
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** "IELTS Writing" vs "IELTS Writing Task 1", "Relationships" vs "Relationships & Marriage". */
export function areNearDuplicateSetNames(a: string, b: string): boolean {
  const na = normalizeSetName(a);
  const nb = normalizeSetName(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const shorter = na.length <= nb.length ? na : nb;
  const longer = na.length <= nb.length ? nb : na;
  if (longer.startsWith(shorter) && longer.length - shorter.length <= 14) {
    return true;
  }
  if (shorter.length >= 4 && longer.includes(shorter)) {
    return true;
  }
  const tokens = (s: string) =>
    new Set(s.split(/[\s-]+/).filter((t) => t.length > 2));
  const ta = tokens(na);
  const tb = tokens(nb);
  if (ta.size === 0 || tb.size === 0) return false;
  let shared = 0;
  for (const t of ta) {
    if (tb.has(t)) shared++;
  }
  const ratio = shared / Math.min(ta.size, tb.size);
  return ratio >= 0.8;
}

export function findNearDuplicateSet(
  name: string,
  sets: SetSnapshot[],
  excludeId?: string,
): SetSnapshot | null {
  const matches = sets.filter(
    (s) => s.id !== excludeId && areNearDuplicateSetNames(name, s.name),
  );
  if (matches.length === 0) return null;
  return pickLargestSet(matches);
}

function pickLargestSet(candidates: SetSnapshot[]): SetSnapshot {
  return [...candidates].sort((a, b) => b.cardCount - a.cardCount)[0]!;
}

/** Map a suggested label onto an existing fuzzy bucket (merge-first). */
export function resolveToExistingBucket(
  suggestedName: string,
  sets: SetSnapshot[],
): SetSnapshot | null {
  if (!sets.length) return null;
  const raw = suggestedName.trim();
  const norm = normalizeSetName(raw);

  const exact = sets.find((s) => normalizeSetName(s.name) === norm);
  if (exact) return exact;

  const partial = sets.filter((s) => {
    const n = normalizeSetName(s.name);
    return n.includes(norm) || norm.includes(n);
  });
  if (partial.length === 1) return partial[0]!;
  if (partial.length > 1) return pickLargestSet(partial);

  for (const rule of BUCKET_MATCH_RULES) {
    if (!rule.suggested.test(raw) && !rule.suggested.test(norm)) continue;
    const matches = sets.filter((s) => rule.existing.test(s.name));
    if (matches.length) return pickLargestSet(matches);
  }

  return null;
}

/** Never suggest fragmenting a broad bucket into a narrow one. */
export function isFragmentationRename(currentName: string, suggestedName: string): boolean {
  const cur = currentName.toLowerCase();
  const sug = suggestedName.toLowerCase();
  if (/world\s*news/.test(cur) && /geopolit|conflict|military|diplomat/.test(sug) && !/world/.test(sug)) {
    return true;
  }
  if (/ielts/.test(cur) && /ielts/.test(sug) && cur !== sug && sug.split(/\s+/).length <= 3) {
    return false;
  }
  return false;
}

export function coerceMoveToExistingSet(
  suggestedName: string,
  sets: SetSnapshot[],
): string | null {
  let name = suggestedName.trim();
  if (looksLikeTaxonomySetName(name)) {
    name = humanizeSetNameSuggestion(name);
  }
  const bucket = resolveToExistingBucket(name, sets);
  return bucket?.name ?? null;
}

export function enforcePlacementMerge(
  action: "existing" | "create",
  setId: string | null,
  setName: string,
  sets: SetSnapshot[],
): { action: "existing" | "create"; setId: string | null; setName: string } {
  if (!sets.length) return { action, setId, setName };

  let name = setName.trim();
  if (looksLikeTaxonomySetName(name)) {
    name = humanizeSetNameSuggestion(name);
  }

  if (action === "existing" && setId) {
    const byId = sets.find((s) => s.id === setId);
    if (byId) return { action: "existing", setId: byId.id, setName: byId.name };
  }

  const bucket = resolveToExistingBucket(name, sets);
  if (bucket) {
    return { action: "existing", setId: bucket.id, setName: bucket.name };
  }

  const nearDup = findNearDuplicateSet(name, sets, setId ?? undefined);
  if (nearDup) {
    return { action: "existing", setId: nearDup.id, setName: nearDup.name };
  }

  return {
    action: action === "create" ? "create" : action,
    setId: action === "create" ? null : setId,
    setName: name,
  };
}

/** Accept only short, human-style collection titles. */
export function isMeaningfulSetRename(
  currentName: string,
  suggestedName: string,
  otherSetNames: string[] = [],
): boolean {
  const cur = currentName.trim();
  const sug = suggestedName.trim();
  if (!cur || !sug || cur.toLowerCase() === sug.toLowerCase()) return false;
  if (looksLikeTaxonomySetName(sug)) return false;
  if (isFragmentationRename(cur, sug)) return false;
  if (sug.length > 36) return false;
  if (sug.split(/\s+/).filter(Boolean).length > 4) return false;

  const curLower = cur.toLowerCase();
  const sugLower = sug.toLowerCase();
  if (sugLower.startsWith(curLower) && sug.length <= cur.length + 10) return false;

  const tokenize = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .split(/[\s·\-–&,]+/)
        .filter((t) => t.length > 2),
    );
  const curT = tokenize(cur);
  const newWords = sug
    .toLowerCase()
    .split(/[\s·\-–&,]+/)
    .filter((t) => t.length > 2 && !curT.has(t));
  if (newWords.length === 0) return false;

  for (const other of otherSetNames) {
    const o = other.trim();
    if (!o || o.toLowerCase() === curLower) continue;
    if (areNearDuplicateSetNames(sug, o)) return false;
  }

  return true;
}

export const ANTI_DUPLICATE_NAMING = `
Anti-duplicate naming (critical):
- NEVER create a collection whose name is almost the same as one that already exists.
- BAD pairs: "IELTS Writing" + "IELTS Writing Task 1", "World news" + "News", "Relationships" + "Relationships & Marriage", "Travel" + "Travel & places".
- If a near-duplicate already exists, action MUST be "existing" — put the card in the larger matching pile.
- Renames must not introduce a second pile that overlaps an existing name.
- Do NOT tweak a name by adding 1–3 words to a sibling set (e.g. do not rename into "IELTS Writing Task 1" when "IELTS Writing" exists).
`;

export const CREATIVE_NEW_SET_NAMES = `
When you must create (rare): pick a SHORT, DISTINCT folder name (2–4 words) that clearly differs from every existing name.
Good NEW names (when no bucket fits): "Chart vocabulary", "Office conflicts", "Airport & flights", "Cooking verbs".
BAD new names: generic "Vocabulary", "IELTS Writing" (when any IELTS set exists), "World news 2", copying topic headers like "Travel & general".
`;

export const MERGE_FIRST_RULES = `
Merge-first (soft clustering — NOT an ontology):
- REUSE existing collections whenever the card plausibly fits (fuzzy buckets are OK).
- "World news" can hold geopolitics, war, diplomacy, sanctions, economy — do NOT split into Geopolitics / Military / Diplomacy.
- Target library size: about 5–${TARGET_LIBRARY_SET_COUNT} broad buckets total, not 30 micro-categories.
- NEVER suggest creating a new collection in moves/outliers — only exact names from the provided list.
- Only suggest a brand-new collection name when placing a lone new card AND nothing existing fits at all.
- Prefer BROAD names: World news, IELTS Writing, Workplace, Relationships, Daily routine, Movies.
- NO middle dot "·". NO "Mode · scene" pattern. Max ~32 characters.
${ANTI_DUPLICATE_NAMING}
`;

export const SET_RENAME_PROMPT_RULES = `
${MERGE_FIRST_RULES}
- Renames should WIDEN awkward names (e.g. "News · geopolitics & conflicts" → "World news"), never narrow "World news" → "Geopolitics".
- If the current name is already a good broad bucket, return null (no rename).
`;

export function buildPlacementPrompt(
  word: string,
  definition: string | undefined,
  sets: SetSnapshot[],
): string {
  const setLines =
    sets.length > 0
      ? sets
          .map(
            (s) =>
              `- id="${s.id}" name="${s.name}" (${s.cardCount} cards) samples: ${s.sampleWords.slice(0, 6).join(", ") || "(empty)"}`,
          )
          .join("\n")
      : "(no sets yet)";

  const setCount = sets.length;
  return `You help place ONE new vocabulary card into the learner's existing mental buckets (merge-first).

New card:
- word/phrase: ${word}
${definition ? `- gloss: ${definition.slice(0, 300)}` : ""}

Existing collections (${setCount} total — reuse before creating):
${setLines}

${MERGE_FIRST_RULES}
${CREATIVE_NEW_SET_NAMES}

Pick the best home:
- DEFAULT: action "existing" — merge into the broadest matching collection (e.g. ceasefire/sanctions/diplomatic → "World news", not a new Geopolitics set).
- action "create" ONLY if no existing bucket fits even loosely; name must be DISTINCT from every existing collection (see anti-duplicate rules).
- register: one of ${FLASHCARD_REGISTERS.join(", ")}

Return ONLY JSON:
{
  "action": "existing" | "create",
  "setId": "<id when existing, else null>",
  "setName": "<existing name or new name>",
  "register": "<register>",
  "reason": "<one short sentence>"
}`;
}

export function buildTidySetPrompt(
  setName: string,
  cards: { id: string; word: string }[],
  otherSets: SetSnapshot[],
): string {
  const cardLines = cards.map((c) => `- id="${c.id}" word="${c.word}"`).join("\n");
  const otherLines =
    otherSets.length > 0
      ? otherSets
          .map(
            (s) =>
              `- id="${s.id}" name="${s.name}" (${s.cardCount} cards) samples: ${s.sampleWords.slice(0, 5).join(", ") || "(empty)"}`,
          )
          .join("\n")
      : "(none)";

  return `Audit a vocabulary collection. Suggest a shorter human folder name if needed, and which cards belong elsewhere.

Current set name: "${setName}"
Cards in this set:
${cardLines}

Other sets (move targets):
${otherLines}

${SET_RENAME_PROMPT_RULES}
${ANTI_DUPLICATE_NAMING}
- suggestedSetName: widen vague/fragmented names only (e.g. taxonomy → "World news"). If already broad, return null. Never rename into a near-duplicate of another existing set.
- outliers: cards that fit better in ANOTHER listed collection (max 6). suggestedSetName MUST be an exact name from "Other sets" — never invent a new collection.
- If this set overlaps another (e.g. two IELTS Writing folders), prefer moving outliers into the larger sibling set instead of inventing a third similar name.
- Do NOT list cards that fit the majority.
- register per outlier: one of ${FLASHCARD_REGISTERS.join(", ")}

Return ONLY JSON:
{
  "suggestedSetName": string | null,
  "setNameReason": string,
  "outliers": [
    { "cardId": string, "word": string, "suggestedSetName": string, "register": string, "reason": string }
  ]
}`;
}

export function buildTidyAllPrompt(
  sets: { id: string; name: string; cards: { id: string; word: string }[] }[],
): string {
  const blocks = sets
    .map((s) => {
      const lines =
        s.cards.length > 0
          ? s.cards.map((c) => `    - id="${c.id}" word="${c.word}"`).join("\n")
          : "    (empty)";
      return `  Set id="${s.id}" name="${s.name}" (${s.cards.length} cards):\n${lines}`;
    })
    .join("\n\n");

  const setCount = sets.length;
  const existingNames = sets.map((s) => s.name).join(", ");

  return `You gently tidy a personal vocabulary library — like a friend merging piles into a few big boxes, NOT building a taxonomy.

Library: ${setCount} collections (aim for ~5–${TARGET_LIBRARY_SET_COUNT} broad buckets over time).

All sets and cards:
${blocks}

${MERGE_FIRST_RULES}

Existing collection names (moves MUST use one of these exactly): ${existingNames}

${ANTI_DUPLICATE_NAMING}

Tasks:
1) setRenames: Widen fragmented/robotic names only (max 4). Example: "News · geopolitics & conflicts" → "World news". Never narrow a broad bucket. Never rename into a name that is a near-duplicate of another existing set.
2) moves: Cards sitting in the WRONG pile — merge into a better EXISTING collection (max 15). Prioritize: (a) tiny sets (1–3 cards), (b) near-duplicate sibling sets (e.g. move cards from the smaller "IELTS Writing" pile into "IELTS Writing Task 1"). suggestedSetName = exact name from the list above — NEVER a new collection name.
3) summary: one friendly sentence, assistive tone (e.g. "6 words may fit better in World news").

- Do NOT suggest moves for cards that already fit their set.
- Do NOT propose new collection names anywhere in moves or renames.
- register: one of ${FLASHCARD_REGISTERS.join(", ")}
- Keep reasons short.

Return ONLY JSON:
{
  "setRenames": [{ "setId": string, "currentName": string, "suggestedSetName": string, "reason": string }],
  "moves": [{ "cardId": string, "word": string, "fromSetName": string, "suggestedSetName": string, "register": string, "reason": string }],
  "summary": string
}`;
}
