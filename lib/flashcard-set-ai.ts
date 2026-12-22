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
const TARGET_LIBRARY_SET_COUNT = 12;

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
    suggested: /workplace|office|work\s*problem|career|colleague|professional|fired|layoff|employ|salary|hire|quit\s*job/i,
    existing: /workplace|work|office|job|career/i,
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

export function parseJsonFromModel(raw: string): unknown {
  const json = raw.replace(/^```(?:json)?\n?/i, "").replace(/\n?```$/i, "").trim();
  return JSON.parse(json);
}

/** Robotic taxonomy labels (Mode · scene) — not how humans name folders. */
function looksLikeTaxonomySetName(name: string): boolean {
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
function humanizeSetNameSuggestion(name: string): string {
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
function areNearDuplicateSetNames(a: string, b: string): boolean {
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

function findNearDuplicateSet(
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
function resolveToExistingBucket(
  suggestedName: string,
  sets: SetSnapshot[],
): SetSnapshot | null {
  return resolveToExistingBucketInternal(suggestedName, sets, { allowPartial: true });
}

function resolveToExistingBucketInternal(
  suggestedName: string,
  sets: SetSnapshot[],
  opts: { allowPartial: boolean },
): SetSnapshot | null {
  if (!sets.length) return null;
  const raw = suggestedName.trim();
  const norm = normalizeSetName(raw);

  const exact = sets.find((s) => normalizeSetName(s.name) === norm);
  if (exact) return exact;

  if (opts.allowPartial) {
    const partial = sets.filter((s) => {
      const n = normalizeSetName(s.name);
      return n.includes(norm) || norm.includes(n);
    });
    if (partial.length === 1) return partial[0]!;
    if (partial.length > 1) return pickLargestSet(partial);
  }

  for (const rule of BUCKET_MATCH_RULES) {
    if (!rule.suggested.test(raw) && !rule.suggested.test(norm)) continue;
    const matches = sets.filter((s) => rule.existing.test(s.name));
    if (matches.length) return pickLargestSet(matches);
  }

  return null;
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

const ANTI_DUPLICATE_NAMING = `
Anti-duplicate naming (critical):
- NEVER create a collection whose name is almost the same as one that already exists.
- BAD pairs: "IELTS Writing" + "IELTS Writing Task 1", "World news" + "News", "Relationships" + "Relationships & Marriage", "Travel" + "Travel & places".
- If a near-duplicate already exists, action MUST be "existing" — put the card in the larger matching pile.
- Renames must not introduce a second pile that overlaps an existing name.
- Do NOT tweak a name by adding 1–3 words to a sibling set (e.g. do not rename into "IELTS Writing Task 1" when "IELTS Writing" exists).
`;

const CREATIVE_NEW_SET_NAMES = `
When you must create (rare): pick a SHORT, DISTINCT folder name (2–4 words) that clearly differs from every existing name.
Good NEW names (when no bucket fits): "Chart vocabulary", "Office conflicts", "Airport & flights", "Cooking verbs".
BAD new names: generic "Vocabulary", "IELTS Writing" (when any IELTS set exists), "World news 2", copying topic headers like "Travel & general".
`;

const MERGE_FIRST_RULES = `
Merge-first (soft clustering — NOT an ontology):
- REUSE existing collections whenever the card plausibly fits (fuzzy buckets are OK).
- "World news" can hold geopolitics, war, diplomacy, sanctions, economy — do NOT split into Geopolitics / Military / Diplomacy.
- Target library size: about 5–${TARGET_LIBRARY_SET_COUNT} broad buckets total, not 30 micro-categories.
- Only suggest a brand-new collection name when placing a lone new card AND nothing existing fits at all.
- Prefer BROAD names: World news, IELTS Writing, Workplace, Relationships, Daily routine, Movies.
- NO middle dot "·". NO "Mode · scene" pattern. Max ~32 characters.
${ANTI_DUPLICATE_NAMING}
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
