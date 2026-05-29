import {
  legacyFieldsFromSnapshot,
  parseFlashcardSenseSnapshot,
  type FlashcardSenseSnapshot,
} from "@/lib/flashcard-sense-snapshot";
import { normalizeFlashcardIpa } from "@/lib/flashcard-ipa";

export const FLASHCARD_CARD_SELECT =
  "id,set_id,word,definition,example,part_of_speech,ipa,is_active,created_at,sense_snapshot";

const CARD_POS = new Set([
  "noun",
  "verb",
  "adjective",
  "adverb",
  "phrase",
  "other",
]);

export function normalizeCardPartOfSpeech(raw: unknown): string {
  if (typeof raw !== "string") return "other";
  const v = raw.trim().toLowerCase();
  return CARD_POS.has(v) ? v : "other";
}

export type FlashcardApiRow = {
  id: string;
  set_id: string;
  word: string;
  definition: string | null;
  example: string | null;
  part_of_speech: string | null;
  ipa: string | null;
  is_active: boolean | null;
  created_at: string;
  sense_snapshot?: unknown;
};

export type FlashcardJson = {
  id: string;
  setId: string;
  word: string;
  definition: string;
  example: string;
  partOfSpeech: string;
  ipa?: string;
  isActive: boolean;
  createdAt: string;
  senseSnapshot?: FlashcardSenseSnapshot;
};

export function mapFlashcardRow(r: FlashcardApiRow): FlashcardJson {
  const snapshot = parseFlashcardSenseSnapshot(r.sense_snapshot);
  return {
    id: r.id,
    setId: r.set_id,
    word: r.word,
    definition: r.definition ?? "",
    example: r.example ?? "",
    partOfSpeech: (r.part_of_speech as string) ?? "other",
    ipa: (r.ipa as string | null)?.trim() || undefined,
    isActive: r.is_active === true,
    createdAt: r.created_at,
    ...(snapshot ? { senseSnapshot: snapshot } : {}),
  };
}

export type FlashcardInsertPayload = {
  word: string;
  definition: string;
  example: string;
  part_of_speech: string;
  ipa: string | null;
  sense_snapshot: FlashcardSenseSnapshot | null;
  short_definition?: string;
};

/** Merge flat body fields with optional `sense_snapshot` from client. */
export function buildFlashcardInsertPayload(body: {
  word?: unknown;
  definition?: unknown;
  example?: unknown;
  part_of_speech?: unknown;
  ipa?: unknown;
  sense_snapshot?: unknown;
  senseSnapshot?: unknown;
}): FlashcardInsertPayload | { error: string } {
  const word = typeof body?.word === "string" ? body.word.trim() : "";
  if (!word) return { error: "word required" };

  const snapshot = parseFlashcardSenseSnapshot(
    body.sense_snapshot ?? body.senseSnapshot,
  );

  let definition =
    typeof body?.definition === "string" ? body.definition.trim() : "";
  const example = typeof body?.example === "string" ? body.example.trim() : "";
  let part_of_speech = normalizeCardPartOfSpeech(body?.part_of_speech);
  let ipa = normalizeFlashcardIpa(body?.ipa);
  let short_definition: string | undefined;

  if (snapshot) {
    const legacy = legacyFieldsFromSnapshot(snapshot);
    if (!definition) definition = legacy.definition;
    if (!body?.part_of_speech) part_of_speech = legacy.part_of_speech;
    if (!ipa && legacy.ipa) ipa = legacy.ipa;
    short_definition = legacy.shortMeaning || undefined;
  }

  return {
    word,
    definition,
    example,
    part_of_speech,
    ipa,
    sense_snapshot: snapshot,
    ...(short_definition ? { short_definition } : {}),
  };
}
