/**
 * Import Dol Listening review metadata → bundled TS (offline, no runtime Dol calls).
 *
 * 1. DevTools → Network → user-test/… → Response → Copy response
 * 2. mkdir -p tmp && pbpaste > tmp/dol-user-test.json
 * 3. npm run dol:import-listening -- cambridge-20 test-1 --from-json=tmp/dol-user-test.json
 */
import fs from "node:fs";
import path from "node:path";
import {
  mergeDolReviewMeta,
  parseDolUserTestJsonText,
  writeDolReviewMetaFile,
  type DolListeningReviewMeta,
} from "../lib/dol-listening-import";
import { loadProjectEnv } from "./load-env";

loadProjectEnv();

const args = process.argv.slice(2);
const setId = args[0];
const testId = args[1];
const fromJson = args.find((a) => a.startsWith("--from-json="))?.slice("--from-json=".length);

if (!setId || !testId) {
  console.error(
    "Usage: npx tsx scripts/import-listening-from-dol.ts <setId> <testId> --from-json=path",
  );
  console.error("");
  console.error("DevTools → Network → user-test → Response → Copy");
  console.error("  mkdir -p tmp && pbpaste > tmp/dol-user-test.json");
  console.error(
    `  npm run dol:import-listening -- ${setId ?? "cambridge-20"} ${testId ?? "test-1"} --from-json=tmp/dol-user-test.json`,
  );
  process.exit(1);
}

if (!fromJson) {
  console.error("Missing --from-json=path (no browser / login — paste DevTools Response to a file).");
  console.error("");
  console.error("  mkdir -p tmp && pbpaste > tmp/dol-user-test.json");
  console.error(
    `  npm run dol:import-listening -- ${setId} ${testId} --from-json=tmp/dol-user-test.json`,
  );
  process.exit(1);
}

const kenKey = `${setId}|${testId}`;
const outPath = path.join(process.cwd(), "lib/dol-listening-generated/review-meta.ts");

async function loadExisting(): Promise<DolListeningReviewMeta> {
  try {
    const mod = await import("../lib/dol-listening-generated/review-meta");
    return structuredClone(mod.dolListeningReviewMeta ?? {});
  } catch {
    return {};
  }
}

async function main() {
  const abs = path.isAbsolute(fromJson!) ? fromJson! : path.join(process.cwd(), fromJson!);
  const raw = fs.readFileSync(abs, "utf8");
  console.log(`Loaded JSON from ${abs}`);

  const { kenKey: parsedKey, rows } = parseDolUserTestJsonText(raw, kenKey);
  const qCount = Object.keys(rows).length;
  console.log(`Parsed ${qCount} questions for ${parsedKey}.`);

  const existing = await loadExisting();
  const merged = mergeDolReviewMeta(existing, parsedKey, rows);
  writeDolReviewMetaFile(merged, outPath);
  console.log(`Wrote ${outPath}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
