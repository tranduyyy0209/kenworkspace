#!/usr/bin/env tsx
/**
 * Set flashcard_sets.topic from folder name when column is null.
 *
 *   npx tsx scripts/backfill-flashcard-set-topics.ts [--dry-run]
 */
import { createClient } from "@supabase/supabase-js";
import { loadProjectEnv } from "./load-env";
import { inferTopicFromSetName } from "../lib/flashcard-set-topics";

loadProjectEnv();

const dryRun = process.argv.includes("--dry-run");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
if (!url || !key) {
  console.error("Missing Supabase env");
  process.exit(1);
}

const supabase = createClient(url, key);

async function main() {
  const { data, error } = await supabase
    .from("flashcard_sets")
    .select("id,name,topic")
    .is("topic", null);
  if (error) throw error;
  const rows = data ?? [];
  console.log(`${rows.length} sets without topic${dryRun ? " (dry-run)" : ""}`);
  for (const row of rows) {
    const topic = inferTopicFromSetName((row.name as string) ?? "");
    console.log(`  ${row.name} → ${topic}`);
    if (!dryRun) {
      await supabase
        .from("flashcard_sets")
        .update({ topic })
        .eq("id", row.id as string);
    }
  }
  console.log("Done.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
