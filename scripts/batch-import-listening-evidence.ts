/**
 * Batch offline import: Cambridge Listening evidence from Engnovate.
 *
 * Usage:
 *   npx tsx scripts/batch-import-listening-evidence.ts --from=10 --to=20 --tests=1,2,3,4 --delayMs=8000 --continueOnError
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { loadProjectEnv } from "./load-env";

loadProjectEnv();

type CliOptions = {
  from: number;
  to: number;
  tests: number[];
  delayMs: number;
  continueOnError: boolean;
  skipExisting: boolean;
  withDetail: boolean;
  detailDelayMs: number;
};

type FailureRecord = {
  setId: string;
  testId: string;
  error: string;
  exitCode: number | null;
  at: string;
};

type ImportJob = {
  setId: string;
  testId: string;
  key: string;
};

const PROJECT_ROOT = process.cwd();
const IMPORT_SCRIPT = path.join(
  PROJECT_ROOT,
  "scripts/import-listening-evidence-from-engnovate.ts",
);
const FAILURES_PATH = path.join(
  PROJECT_ROOT,
  "scripts/logs/listening-evidence-import-failures.json",
);
const EVIDENCE_PATH = path.join(
  PROJECT_ROOT,
  "lib/engnovate-listening-generated/evidence.ts",
);

function parseArgs(argv: string[]): CliOptions {
  const getNum = (prefix: string): number | undefined => {
    const arg = argv.find((a) => a.startsWith(prefix));
    if (!arg) return undefined;
    const n = Number(arg.slice(prefix.length));
    return Number.isFinite(n) ? n : undefined;
  };

  const from = getNum("--from=") ?? 10;
  const to = getNum("--to=") ?? 20;
  const testsArg = argv.find((a) => a.startsWith("--tests="))?.slice("--tests=".length);
  const tests = (testsArg ?? "1,2,3,4")
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 4);

  if (tests.length === 0) {
    console.error("Invalid --tests= value. Example: --tests=1,2,3,4");
    process.exit(1);
  }
  if (from > to) {
    console.error("--from must be <= --to");
    process.exit(1);
  }

  return {
    from,
    to,
    tests,
    delayMs: Math.max(0, getNum("--delayMs=") ?? 8000),
    continueOnError: argv.includes("--continueOnError"),
    skipExisting: !argv.includes("--force"),
    withDetail: argv.includes("--with-detail"),
    detailDelayMs: Math.max(0, getNum("--detailDelayMs=") ?? 4000),
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function countQuestionsForKey(key: string): number {
  if (!fs.existsSync(EVIDENCE_PATH)) return 0;
  const text = fs.readFileSync(EVIDENCE_PATH, "utf8");
  const start = text.indexOf(`"${key}": {`);
  if (start < 0) return 0;
  const rest = text.slice(start);
  const end = rest.indexOf("\n  },");
  const block = end >= 0 ? rest.slice(0, end) : rest;
  return (block.match(/^\s+\d+:\s*\{/gm) ?? []).length;
}

function buildJobs(options: CliOptions): ImportJob[] {
  const jobs: ImportJob[] = [];
  for (let book = options.from; book <= options.to; book += 1) {
    for (const testNum of options.tests) {
      const setId = `cambridge-${book}`;
      const testId = `test-${testNum}`;
      jobs.push({ setId, testId, key: `${setId}|${testId}` });
    }
  }
  return jobs;
}

function runImport(
  job: ImportJob,
  options: CliOptions,
  detailOnly: boolean,
): Promise<{ code: number | null; output: string }> {
  const args = ["tsx", IMPORT_SCRIPT, job.setId, job.testId];
    if (options.withDetail) {
      args.push("--with-detail");
      if (detailOnly) {
        args.push("--detail-only", "--only-missing");
      }
      args.push(`--detailDelayMs=${options.detailDelayMs}`);
    }

  return new Promise((resolve) => {
    const child = spawn("npx", args, {
      cwd: PROJECT_ROOT,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let output = "";
    child.stdout?.on("data", (chunk: Buffer) => {
      const text = chunk.toString();
      output += text;
      process.stdout.write(text);
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      const text = chunk.toString();
      output += text;
      process.stderr.write(text);
    });
    child.on("close", (code) => resolve({ code, output }));
    child.on("error", (err) => {
      output += `\n${err.message}\n`;
      resolve({ code: 1, output });
    });
  });
}

function writeFailures(failures: FailureRecord[]) {
  fs.mkdirSync(path.dirname(FAILURES_PATH), { recursive: true });
  fs.writeFileSync(
    FAILURES_PATH,
    `${JSON.stringify(failures, null, 2)}\n`,
    "utf8",
  );
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const jobs = buildJobs(options);
  const failures: FailureRecord[] = [];
  let success = 0;
  let failed = 0;
  let skipped = 0;

  console.log(
    `Batch import: Cambridge ${options.from}–${options.to}, tests [${options.tests.join(", ")}]`,
  );
  console.log(
    `Options: delayMs=${options.delayMs}, continueOnError=${options.continueOnError}, skipExisting=${options.skipExisting}, withDetail=${options.withDetail}`,
  );
  console.log(`Total jobs: ${jobs.length}\n`);

  for (let i = 0; i < jobs.length; i += 1) {
    const job = jobs[i];
    const label = `[${i + 1}/${jobs.length}] ${job.key}`;

    const existingCount = countQuestionsForKey(job.key);
    if (options.skipExisting && existingCount >= 40 && !options.withDetail) {
      skipped += 1;
      console.log(`${label} — SKIP (already has 40 questions in evidence.ts)\n`);
      continue;
    }

    const detailOnly = options.withDetail && existingCount >= 40;
    if (detailOnly) {
      console.log(`${label} — START (detail-only enrich)`);
    } else {
      console.log(`${label} — START`);
    }
    const { code, output } = await runImport(job, options, detailOnly);

    if (code === 0) {
      success += 1;
      console.log(`${label} — OK\n`);
    } else {
      failed += 1;
      const error = output.trim().split("\n").pop() ?? `exit code ${code}`;
      failures.push({
        setId: job.setId,
        testId: job.testId,
        error,
        exitCode: code,
        at: new Date().toISOString(),
      });
      console.error(`${label} — FAIL (${error})\n`);
      writeFailures(failures);

      if (!options.continueOnError) {
        console.error("Stopped on first failure (--continueOnError not set).");
        break;
      }
    }

    if (i < jobs.length - 1 && options.delayMs > 0) {
      console.log(`Waiting ${options.delayMs}ms before next import…\n`);
      await sleep(options.delayMs);
    }
  }

  if (failures.length > 0) {
    writeFailures(failures);
    console.log(`Failures written to ${FAILURES_PATH}`);
  }

  console.log("\n=== Summary ===");
  console.log(`total:   ${jobs.length}`);
  console.log(`success: ${success}`);
  console.log(`failed:  ${failed}`);
  console.log(`skipped: ${skipped}`);

  if (failed > 0 && !options.continueOnError) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
