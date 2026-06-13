/**
 * Batch import Dol Listening review metadata from DevTools JSON files.
 *
 * Save one user-test Response per test, e.g.:
 *   tmp/dol-json/cambridge-20-test-1.json
 *   tmp/dol-json/cambridge-19-test-2.json
 *
 * Run:
 *   npx tsx scripts/batch-import-listening-from-dol.ts --json-dir=tmp/dol-json --from=16 --to=20
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { loadProjectEnv } from "./load-env";

loadProjectEnv();

const PROJECT_ROOT = process.cwd();
const IMPORT_SCRIPT = path.join(PROJECT_ROOT, "scripts/import-listening-from-dol.ts");
const OUT_PATH = path.join(PROJECT_ROOT, "lib/dol-listening-generated/review-meta.ts");

function parseArgs(argv: string[]) {
  const getNum = (prefix: string) => {
    const arg = argv.find((a) => a.startsWith(prefix));
    return arg ? Number(arg.slice(prefix.length)) : undefined;
  };
  const from = getNum("--from=") ?? 20;
  const to = getNum("--to=") ?? 20;
  const testsArg = argv.find((a) => a.startsWith("--tests="))?.slice("--tests=".length);
  const tests = (testsArg ?? "1,2,3,4")
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => n >= 1 && n <= 4);
  const jsonDirArg = argv.find((a) => a.startsWith("--json-dir="))?.slice("--json-dir=".length);
  const jsonDir = jsonDirArg
    ? path.isAbsolute(jsonDirArg)
      ? jsonDirArg
      : path.join(PROJECT_ROOT, jsonDirArg)
    : path.join(PROJECT_ROOT, "tmp/dol-json");
  const minQuestions = Math.max(1, getNum("--minQuestions=") ?? 35);
  const force = argv.includes("--force");
  return {
    from,
    to,
    tests,
    jsonDir,
    minQuestions,
    force,
    delayMs: Math.max(0, getNum("--delayMs=") ?? 0),
    continueOnError: argv.includes("--continueOnError"),
  };
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function countQuestions(key: string): number {
  if (!fs.existsSync(OUT_PATH)) return 0;
  const text = fs.readFileSync(OUT_PATH, "utf8");
  const start = text.indexOf(`"${key}": {`);
  if (start < 0) return 0;
  const rest = text.slice(start);
  const end = rest.indexOf("\n  },");
  const block = end >= 0 ? rest.slice(0, end) : rest;
  return (block.match(/^\s+\d+:\s*\{/gm) ?? []).length;
}

function jsonPathForJob(jsonDir: string, setId: string, testId: string): string {
  return path.join(jsonDir, `${setId}-${testId}.json`);
}

async function runImport(setId: string, testId: string, jsonPath: string) {
  const args = ["tsx", IMPORT_SCRIPT, setId, testId, `--from-json=${jsonPath}`];
  return new Promise<number>((resolve) => {
    const child = spawn("npx", args, { cwd: PROJECT_ROOT, stdio: "inherit", env: process.env });
    child.on("close", (code) => resolve(code ?? 1));
  });
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  fs.mkdirSync(opts.jsonDir, { recursive: true });

  const jobs: { setId: string; testId: string; key: string; jsonPath: string }[] = [];
  for (let book = opts.from; book <= opts.to; book += 1) {
    for (const t of opts.tests) {
      const setId = `cambridge-${book}`;
      const testId = `test-${t}`;
      jobs.push({
        setId,
        testId,
        key: `${setId}|${testId}`,
        jsonPath: jsonPathForJob(opts.jsonDir, setId, testId),
      });
    }
  }

  console.log(`Batch Dol import: ${jobs.length} jobs from ${opts.jsonDir}`);
  console.log(`Skip when test already has >= ${opts.minQuestions} questions in review-meta.ts`);
  let ok = 0;
  let fail = 0;
  let skip = 0;
  let missing = 0;

  for (let i = 0; i < jobs.length; i += 1) {
    const job = jobs[i]!;
    const label = `[${i + 1}/${jobs.length}] ${job.key}`;

    if (countQuestions(job.key) >= opts.minQuestions && !opts.force) {
      skip += 1;
      console.log(`${label} — SKIP (already ${countQuestions(job.key)} questions)\n`);
      continue;
    }

    if (!fs.existsSync(job.jsonPath)) {
      missing += 1;
      console.log(`${label} — MISSING ${job.jsonPath}\n`);
      if (!opts.continueOnError) break;
      continue;
    }

    console.log(`${label} — START`);
    const code = await runImport(job.setId, job.testId, job.jsonPath);
    if (code === 0) {
      ok += 1;
      console.log(`${label} — OK (${countQuestions(job.key)} questions)\n`);
    } else {
      fail += 1;
      console.error(`${label} — FAIL\n`);
      if (!opts.continueOnError) break;
    }

    if (i < jobs.length - 1 && opts.delayMs > 0) {
      await sleep(opts.delayMs);
    }
  }

  console.log("\n=== Summary ===");
  console.log(`ok: ${ok}, fail: ${fail}, skip: ${skip}, missing: ${missing}`);
  console.log(`Output: ${OUT_PATH}`);
  if (missing > 0) {
    console.log("\nMissing JSON → DevTools user-test Response → save as:");
    console.log(`  ${opts.jsonDir}/cambridge-20-test-1.json`);
  }
  if (fail > 0 || (missing > 0 && !opts.continueOnError)) process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
