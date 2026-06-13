/**
 * Import Dol listening review from JSON on clipboard (DevTools → Copy response).
 *
 *   npx tsx scripts/dol-import-from-clipboard.ts cambridge-20 test-1
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { parseDolUserTestJsonText } from "../lib/dol-listening-import";

const setId = process.argv[2];
const testId = process.argv[3];
if (!setId || !testId) {
  console.error("Usage: npx tsx scripts/dol-import-from-clipboard.ts <setId> <testId>");
  process.exit(1);
}

let raw: string;
try {
  raw = execSync("pbpaste", { encoding: "utf8" });
} catch {
  console.error("Could not read clipboard (pbpaste).");
  process.exit(1);
}

try {
  parseDolUserTestJsonText(raw, `${setId}|${testId}`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  console.error("DevTools → Network → user-test?trackingTest=false → Response → Copy");
  process.exit(1);
}

const tmp = path.join(process.cwd(), ".cache/dol/clipboard-import.json");
fs.mkdirSync(path.dirname(tmp), { recursive: true });
fs.writeFileSync(tmp, raw.trim(), "utf8");
console.log(`Saved clipboard JSON → ${tmp}`);

const r = spawnSync(
  "npx",
  ["tsx", "scripts/import-listening-from-dol.ts", setId, testId, `--from-json=${tmp}`],
  { stdio: "inherit", cwd: process.cwd() },
);
process.exit(r.status ?? 1);
