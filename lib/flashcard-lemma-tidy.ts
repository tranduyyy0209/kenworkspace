import type { PartOfSpeech } from "@/lib/types";
import type { Flashcard } from "@/lib/flashcard-storage";
import {
  flashcardDrillLemma,
  preserveLemmaCasingFromSelection,
} from "@/lib/flashcard-display";
import { formatWordWithPosShort } from "@/lib/dictionary-pos";
import { normalizeLemmaKey } from "@/lib/flashcard-backfill-sense";
import {
  applyLocalCurateFormat,
  curatePayloadDiffers,
} from "@/lib/flashcard-curate-card";
import {
  buildSnapshotFromDraft,
  cardToEditableDraft,
  legacyFromDraft,
  type FlashcardSavePayload,
} from "@/lib/flashcard-sense-edit";

export type LemmaTidySuggestion = {
  cardId: string;
  currentWord: string;
  lemma: string;
  reason: string;
};

const INFLECTION_SKIP = new Set([
  "this",
  "that",
  "these",
  "those",
  "during",
  "thing",
  "something",
  "nothing",
  "everything",
  "anything",
  "building",
  "evening",
  "morning",
  "spring",
  "string",
  "bring",
  "cling",
  "ring",
  "sing",
  "king",
  "ping",
  "news",
  "series",
  "species",
  "bus",
  "gas",
  "plus",
  "focus",
  "status",
  "alias",
  "bias",
  "chaos",
  "canvas",
  "atlas",
  "tennis",
  "business",
  "class",
  "glass",
  "pass",
  "mass",
  "grass",
  "stress",
  "process",
  "access",
  "success",
  "progress",
  "address",
  "express",
  "unless",
  "less",
  "yes",
  "is",
  "was",
  "has",
  "does",
  "goes",
  "his",
  "hers",
  "its",
  "ours",
  "yours",
  "theirs",
]);

/** Headword token likely saved as an inflected surface form (plural, -ing, -ed). */
export function flashcardLooksInflected(card: Flashcard): boolean {
  const { lemma } = flashcardDrillLemma(card.word, card.partOfSpeech);
  const w = lemma.toLowerCase().trim();
  if (!w || w.includes(" ") || w.includes("-") || w.length < 4) return false;
  if (INFLECTION_SKIP.has(w)) return false;

  const pos = (card.partOfSpeech ?? "").trim().toLowerCase();

  if (w.endsWith("ing") && w.length > 5) return true;

  if (w.endsWith("ied") || (w.endsWith("ed") && w.length > 4)) return true;

  if (pos === "v" || pos === "verb") {
    if (w.endsWith("s") && w.length > 4 && !w.endsWith("ss")) return true;
  }

  if (!pos || pos === "n" || pos === "noun") {
    if (w.endsWith("ies") && w.length > 4) return true;
    if (
      w.endsWith("ches") ||
      w.endsWith("shes") ||
      w.endsWith("sses") ||
      w.endsWith("xes") ||
      w.endsWith("zes")
    ) {
      return true;
    }
    if (w.endsWith("oes") && w.length > 5) return true;
    if (w.endsWith("s") && !w.endsWith("ss") && w.length > 4) return true;
  }

  return false;
}

export function filterLemmaTidyCandidates(cards: Flashcard[]): Flashcard[] {
  return cards.filter(flashcardLooksInflected);
}

export function buildLemmaTidyPrompt(
  items: { id: string; word: string; partOfSpeech?: string | null }[],
): string {
  const lines = items
    .map((c) => {
      const pos = c.partOfSpeech?.trim();
      return `- id="${c.id}" word="${c.word}"${pos ? ` pos="${pos}"` : ""}`;
    })
    .join("\n");

  return `Normalize vocabulary headwords to dictionary base forms (lemmas) for a learner flashcard deck.

Cards to check:
${lines}

Rules:
- Fix clear inflections only: plural nouns → singular (pencils → pencil), verb -ing/-ed → base (sleeping → sleep, walked → walk), 3rd person -s when the saved headword is clearly a verb form.
- Keep phrasal verbs and multi-word phrases unchanged — omit them.
- If the headword is already a base form, omit it.
- Use the part-of-speech hint when provided; do not turn a noun into a verb lemma or vice versa unless the saved form is obviously the wrong POS inflection.
- lemma: lowercase English base form only (no IPA, no gloss).
- reason: one short clause (e.g. "verb -ing form", "plural noun").

Return ONLY JSON:
{
  "suggestions": [
    { "cardId": string, "lemma": string, "reason": string }
  ]
}`;
}

export function normalizeLemmaSuggestions(
  raw: LemmaTidySuggestion[],
  cards: Flashcard[],
): LemmaTidySuggestion[] {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const seenLemma = new Set<string>();
  const out: LemmaTidySuggestion[] = [];

  for (const row of raw) {
    const card = byId.get(row.cardId);
    if (!card) continue;
    const lemma = row.lemma.trim();
    if (!lemma || lemma.includes(" ")) continue;

    const currentLemma = flashcardDrillLemma(
      card.word,
      card.partOfSpeech,
    ).lemma.toLowerCase();
    if (lemma.toLowerCase() === currentLemma) continue;

    const key = `${normalizeLemmaKey(lemma)}:${(card.partOfSpeech ?? "").toLowerCase()}`;
    if (seenLemma.has(key)) continue;
    seenLemma.add(key);

    out.push({
      cardId: card.id,
      currentWord: card.word,
      lemma,
      reason: row.reason.trim() || "base form",
    });
  }

  return out;
}

function savePayloadFromDraft(
  card: Flashcard,
  draft: ReturnType<typeof cardToEditableDraft>,
): FlashcardSavePayload {
  const legacy = legacyFromDraft(draft);
  return {
    id: card.id,
    word: draft.word.trim() || card.word,
    definition: legacy.definition,
    example: legacy.example,
    ipa: legacy.ipa,
    senseSnapshot: buildSnapshotFromDraft(draft, card.senseSnapshot),
  };
}

export function buildLemmaTidySavePayload(
  card: Flashcard,
  lemma: string,
): FlashcardSavePayload | null {
  const draft = cardToEditableDraft(card);
  const pos = draft.sense.partOfSpeech as PartOfSpeech;
  const surface = preserveLemmaCasingFromSelection(
    flashcardDrillLemma(card.word, card.partOfSpeech).lemma,
    lemma,
  );
  const formatted = formatWordWithPosShort(surface, pos) || surface;
  if (formatted.trim() === card.word.trim()) return null;

  draft.word = formatted;
  draft.snapshotLemma = surface;
  applyLocalCurateFormat(draft);
  const payload = savePayloadFromDraft(card, draft);
  return curatePayloadDiffers(card, payload) ? payload : null;
}
