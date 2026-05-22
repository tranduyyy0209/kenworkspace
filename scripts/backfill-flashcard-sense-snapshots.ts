#!/usr/bin/env tsx
/**
 * Backfill flashcard_cards.sense_snapshot for legacy rows (NULL snapshot).
 * Uses library `words.senses` when available, else the same OpenAI define as /api/define.
 *
 * Usage:
 *   npx tsx scripts/backfill-flashcard-sense-snapshots.ts [--dry-run] [--limit=N] [--user=UUID]
 *
 * Env (from `.env` / `.env.local` in project root, or exported in shell):
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *   OPENAI_API_KEY
 */
import { loadProjectEnv } from "./load-env";

loadProjectEnv();

import { createClient } from "@supabase/supabase-js";
import { fetchDictionaryEntryFromOpenAI } from "../lib/define-word-openai";
import {
  buildBackfillUpdate,
  normalizeLemmaKey,
  parseLibrarySenses,
  type FlashcardBackfillRow,
} from "../lib/flashcard-backfill-sense";
import { flashcardHeading } from "../lib/flashcard-display";
import type { DictionaryEntry } from "../lib/types";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const limitArg = args.find((a) => a.startsWith("--limit="));
const userArg = args.find((a) => a.startsWith("--user="));
const limit = limitArg ? Number(limitArg.split("=")[1]) || 0 : 0;
const userId = userArg ? userArg.split("=")[1] : null;

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
if (!supabaseUrl || !serviceKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.",
  );
  console.error(
    "Add them to .env or .env.local in the project root (same as npm run dev).",
  );
  process.exit(1);
}
if (!process.env.OPENAI_API_KEY?.trim()) {
  console.error("Missing OPENAI_API_KEY");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey);
const PAGE = 80;
const defineDelayMs = 220;

const entryByLemma = new Map<string, DictionaryEntry>();

async function fetchCardsNeedingBackfill(): Promise<FlashcardBackfillRow[]> {
  const all: FlashcardBackfillRow[] = [];
  let from = 0;

  while (true) {
    let q = supabase
      .from("flashcard_cards")
      .select(
        "id,user_id,word,definition,example,part_of_speech,ipa",
      )
      .is("sense_snapshot", null)
      .order("created_at", { ascending: true })
      .range(from, from + PAGE - 1);

    if (userId) q = q.eq("user_id", userId);

    const { data, error } = await q;
    if (error) throw error;
    const batch = (data ?? []) as FlashcardBackfillRow[];
    all.push(...batch);
    if (batch.length < PAGE) break;
    from += PAGE;
    if (limit && all.length >= limit) break;
  }

  return limit ? all.slice(0, limit) : all;
}

async function lookupLibraryEntry(
  userIdForCard: string,
  lemmaKey: string,
): Promise<DictionaryEntry | null> {
  const { data, error } = await supabase
    .from("words")
    .select("word,senses")
    .eq("user_id", userIdForCard)
    .eq("normalized_word", lemmaKey)
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  const senses = parseLibrarySenses((data as { senses?: unknown }).senses);
  if (!senses) return null;
  const word = (data as { word?: string }).word?.trim() || lemmaKey;
  return { word, senses };
}

async function lookupSharedLibraryEntry(
  lemmaKey: string,
): Promise<DictionaryEntry | null> {
  const { data, error } = await supabase
    .from("words")
    .select("word,senses")
    .eq("normalized_word", lemmaKey)
    .not("senses", "is", null)
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  const senses = parseLibrarySenses((data as { senses?: unknown }).senses);
  if (!senses) return null;
  return {
    word: (data as { word?: string }).word?.trim() || lemmaKey,
    senses,
  };
}

async function resolveDictionaryEntry(
  card: FlashcardBackfillRow,
  lemmaKey: string,
): Promise<DictionaryEntry | null> {
  const cached = entryByLemma.get(lemmaKey);
  if (cached) return cached;

  const ownLib = await lookupLibraryEntry(card.user_id, lemmaKey);
  if (ownLib?.senses?.length) {
    entryByLemma.set(lemmaKey, ownLib);
    return ownLib;
  }

  const sharedLib = await lookupSharedLibraryEntry(lemmaKey);
  if (sharedLib?.senses?.length) {
    entryByLemma.set(lemmaKey, sharedLib);
    return sharedLib;
  }

  try {
    const lemma = flashcardHeading(card.word).lemma;
    const entry = await fetchDictionaryEntryFromOpenAI(lemma);
    entryByLemma.set(lemmaKey, entry);
    await new Promise((r) => setTimeout(r, defineDelayMs));
    return entry;
  } catch (e) {
    console.error(`  define failed for "${lemmaKey}":`, (e as Error).message);
    return null;
  }
}

async function main() {
  console.log(
    `Backfill flashcard sense_snapshot${dryRun ? " (dry-run)" : ""}…`,
  );

  const cards = await fetchCardsNeedingBackfill();
  console.log(`Found ${cards.length} cards without sense_snapshot`);

  if (cards.length === 0) return;

  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (const card of cards) {
    const lemmaKey = normalizeLemmaKey(card.word);
    if (!lemmaKey) {
      skipped++;
      continue;
    }

    const entry = await resolveDictionaryEntry(card, lemmaKey);
    if (!entry) {
      failed++;
      continue;
    }

    const patch = buildBackfillUpdate(entry, card);
    if (!patch) {
      failed++;
      continue;
    }

    if (dryRun) {
      console.log(
        `  ✓ ${card.word} → ${patch.word} | ${patch.definition.slice(0, 50)}…`,
      );
      updated++;
      continue;
    }

    const { error } = await supabase
      .from("flashcard_cards")
      .update({
        sense_snapshot: patch.sense_snapshot,
        word: patch.word,
        definition: patch.definition,
        example: patch.example,
        part_of_speech: patch.part_of_speech,
        ipa: patch.ipa,
        short_definition: patch.short_definition,
      })
      .eq("id", card.id);

    if (error) {
      console.error(`  ✗ ${card.word} (${card.id}):`, error.message);
      failed++;
    } else {
      console.log(`  ✓ ${patch.word}`);
      updated++;
    }
  }

  console.log(
    `\nDone: ${updated} ${dryRun ? "would update" : "updated"}, ${skipped} skipped, ${failed} failed`,
  );
  console.log(`Unique lemmas resolved: ${entryByLemma.size}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
