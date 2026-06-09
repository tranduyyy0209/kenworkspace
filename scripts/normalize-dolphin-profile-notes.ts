#!/usr/bin/env tsx
/**
 * Normalize every Dolphin profile Notes to `email|password|recovery_or_totp`.
 *
 * Usage:
 *   npx tsx scripts/normalize-dolphin-profile-notes.ts [--dry-run] [--id=PROFILE_ID]
 *
 * Env (from `.env` / `.env.local`):
 *   DOLPHIN_API_TOKEN
 */
import { loadProjectEnv } from "./load-env";

loadProjectEnv();

import { normalizeAllDolphinProfileNotes } from "../lib/dolphin/normalize-all-profile-notes";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const profileIds = args
  .filter((a) => a.startsWith("--id="))
  .map((a) => a.slice("--id=".length).trim())
  .filter(Boolean);

async function main() {
  if (!process.env.DOLPHIN_API_TOKEN?.trim()) {
    console.error("Missing env: DOLPHIN_API_TOKEN");
    process.exit(1);
  }

  console.log(
    dryRun
      ? "Dry run — listing changes only (no PATCH)."
      : "Patching Dolphin profile Notes…",
  );

  const { results, summary } = await normalizeAllDolphinProfileNotes({
    dryRun,
    ...(profileIds.length > 0 ? { profileIds } : {}),
  });

  for (const row of results) {
    if (row.status === "updated") {
      console.log(`✓ ${row.name} (${row.profileId})`);
      console.log(`  before: ${row.before?.slice(0, 100)}`);
      console.log(`  after:  ${row.after}`);
    } else if (row.status === "skipped") {
      console.log(`= ${row.name} (${row.profileId}) already canonical`);
    } else if (row.status === "no_creds") {
      console.log(`? ${row.name} (${row.profileId}) — ${row.reason ?? "no creds"}`);
      if (row.before) console.log(`  notes: ${row.before}`);
    } else {
      console.log(`✗ ${row.name} (${row.profileId}) — ${row.reason ?? "error"}`);
    }
  }

  console.log("");
  console.log(
    `Done: ${summary.updated} updated, ${summary.skipped} skipped, ${summary.noCreds} no creds, ${summary.errors} errors (${summary.total} profiles).`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
