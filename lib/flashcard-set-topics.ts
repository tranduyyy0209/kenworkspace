import type { TranslationKey } from "@/lib/i18n";
import { capitalizeDisplayLabel } from "@/lib/flashcard-display";
import type { FlashcardRegister } from "@/lib/flashcard-set-ai";
import { FLASHCARD_REGISTERS } from "@/lib/flashcard-set-ai";

export type { FlashcardRegister };

export const FLASHCARD_TOPIC_ORDER: FlashcardRegister[] = [
  "academic",
  "news",
  "workplace",
  "relationships",
  "daily",
  "casual",
  "other",
];

const TOPIC_LABEL_KEYS: Record<FlashcardRegister, TranslationKey> = {
  academic: "flashcardTopicAcademic",
  news: "flashcardTopicNews",
  workplace: "flashcardTopicWorkplace",
  relationships: "flashcardTopicRelationships",
  daily: "flashcardTopicDaily",
  casual: "flashcardTopicCasual",
  other: "flashcardTopicOther",
};

export function normalizeFlashcardTopic(raw: unknown): FlashcardRegister {
  if (typeof raw === "string" && FLASHCARD_REGISTERS.includes(raw as FlashcardRegister)) {
    return raw as FlashcardRegister;
  }
  return "other";
}

/** Guess topic from folder name when `topic` column is empty (legacy sets). */
export function inferTopicFromSetName(name: string): FlashcardRegister {
  const n = name.toLowerCase();
  if (/ielts|writing task|task\s*1|task\s*2|cambridge|reading test|listening/.test(n)) {
    return "academic";
  }
  if (/world\s*news|^news$|geopolit|conflict|politic|current affairs/.test(n)) {
    return "news";
  }
  if (/workplace|work\s*problem|office|career|professional|colleague/.test(n)) {
    return "workplace";
  }
  if (/relationship|marriage|dating|partner|family/.test(n)) {
    return "relationships";
  }
  if (/daily|routine|errand|everyday|habit/.test(n)) {
    return "daily";
  }
  if (/travel|places|trip|movie|film|entertainment|general/.test(n)) {
    return "casual";
  }
  return "other";
}

export function resolveSetTopic(
  name: string,
  storedTopic?: string | null,
): FlashcardRegister {
  if (storedTopic?.trim()) {
    return normalizeFlashcardTopic(storedTopic.trim());
  }
  return inferTopicFromSetName(name);
}

export function flashcardTopicLabel(
  topic: FlashcardRegister,
  t: (k: TranslationKey) => string,
): string {
  return t(TOPIC_LABEL_KEYS[topic] ?? "flashcardTopicOther");
}

/** Sidebar label under a topic header — drop repeated topic words (IELTS & study → Writing). */
const DISPLAY_NAME_STRIP: Record<FlashcardRegister, RegExp[]> = {
  academic: [/^ielts\s+/i],
  news: [],
  workplace: [/^workplace\s*[-·–]\s*/i, /^workplace\s+/i],
  relationships: [/^relationships\s*&\s*/i, /^relationships\s+/i],
  daily: [/^daily\s+/i],
  casual: [/^travel\s*&\s*/i],
  other: [],
};

export function displaySetNameInTopicGroup(
  setName: string,
  topic: FlashcardRegister,
): string {
  const original = setName.trim();
  let n = original;
  for (const re of DISPLAY_NAME_STRIP[topic] ?? []) {
    const next = n.replace(re, "").trim();
    if (next) n = next;
  }
  if (!n) return capitalizeDisplayLabel(original);
  return capitalizeDisplayLabel(n);
}

export type FlashcardSetWithTopic = {
  id: string;
  name: string;
  topic: FlashcardRegister;
  pinned?: boolean;
  cardCount?: number;
};

export function groupSetsByTopic<T extends FlashcardSetWithTopic>(
  sets: T[],
): { topic: FlashcardRegister; sets: T[] }[] {
  const pinned = sets.filter((s) => s.pinned);
  const unpinned = sets.filter((s) => !s.pinned);
  const byTopic = new Map<FlashcardRegister, T[]>();
  for (const s of unpinned) {
    const list = byTopic.get(s.topic) ?? [];
    list.push(s);
    byTopic.set(s.topic, list);
  }
  const groups: { topic: FlashcardRegister; sets: T[] }[] = [];
  if (pinned.length > 0) {
    groups.push({ topic: "other", sets: pinned });
  }
  for (const topic of FLASHCARD_TOPIC_ORDER) {
    const list = byTopic.get(topic);
    if (list?.length) groups.push({ topic, sets: list });
  }
  return groups;
}

/** Pinned sets use a synthetic group shown first with a dedicated label. */
export function isPinnedGroup(
  group: { topic: FlashcardRegister; sets: FlashcardSetWithTopic[] },
  index: number,
): boolean {
  return index === 0 && group.sets.every((s) => s.pinned);
}
