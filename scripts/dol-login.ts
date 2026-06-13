#!/usr/bin/env npx tsx
/** Save Dol login for offline import scripts. */
import { saveDolAuthInteractive } from "../lib/dol-listening-import/dol-listening-browser";

saveDolAuthInteractive().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
