/**
 * One-time import: engnovate learner_results → bundled evidence.ts.
 *
 * Usage:
 *   npx tsx scripts/import-listening-evidence-from-engnovate.ts cambridge-10 test-1
 *   npx tsx scripts/import-listening-evidence-from-engnovate.ts cambridge-10 test-1 --from-json=./learner-results.json
 *   npx tsx scripts/import-listening-evidence-from-engnovate.ts cambridge-10 test-1 --with-detail
 *   npx tsx scripts/import-listening-evidence-from-engnovate.ts cambridge-10 test-1 --with-detail --detail-only
 *   npx tsx scripts/import-listening-evidence-from-engnovate.ts cambridge-10 test-1 --with-detail --detailDelayMs=1500
 */
import fs from "node:fs";
import path from "node:path";
import {
  attachListeningQuestionMeta,
  enrichListeningEvidenceWithDetailsViaBrowser,
  importListeningAnswersViaBrowser,
} from "../lib/listening-engnovate-browser";
import type { EngnovateListeningEvidenceRow } from "../lib/engnovate-listening-generated/evidence";
import {
  parseEngnovateListeningLearnerResults,
  type EngnovateListeningLearnerResults,
} from "../lib/listening-engnovate-import";
import { loadProjectEnv } from "./load-env";

loadProjectEnv();

const args = process.argv.slice(2);
const setId = args[0];
const testId = args[1];
const fromJsonArg = args.find((a) => a.startsWith("--from-json="))?.slice("--from-json=".length);
const nonceArg = args.find((a) => a.startsWith("--nonce="))?.slice("--nonce=".length);
const withDetail = args.includes("--with-detail");
const detailOnly = args.includes("--detail-only");
const detailDelayMs = Math.max(
  0,
  Number(args.find((a) => a.startsWith("--detailDelayMs="))?.slice("--detailDelayMs=".length)) ||
    2500,
);
const onlyQuestionsArg = args.find((a) => a.startsWith("--only-questions="))?.slice("--only-questions=".length);
const onlyMissing = args.includes("--only-missing");
const onlyQuestions = onlyQuestionsArg
  ? onlyQuestionsArg.split(",").map((s) => Number(s.trim())).filter(Number.isFinite)
  : undefined;

if (!setId || !testId) {
  console.error(
    "Usage: npx tsx scripts/import-listening-evidence-from-engnovate.ts <setId> <testId> [--from-json=path] [--with-detail] [--detail-only] [--detailDelayMs=1200] [--nonce=...]",
  );
  process.exit(1);
}

if (detailOnly && !withDetail) {
  console.error("--detail-only requires --with-detail");
  process.exit(1);
}

const key = `${setId}|${testId}`;
const evidencePath = path.join(
  process.cwd(),
  "lib/engnovate-listening-generated/evidence.ts",
);

async function loadFromJson(jsonPath: string): Promise<Record<number, EngnovateListeningEvidenceRow>> {
  const abs = path.isAbsolute(jsonPath) ? jsonPath : path.join(process.cwd(), jsonPath);
  const raw = JSON.parse(fs.readFileSync(abs, "utf8")) as unknown;
  const { parseEngnovateListeningLearnerResultsJson } = await import(
    "../lib/listening-engnovate-import"
  );
  return parseEngnovateListeningLearnerResultsJson(raw);
}

async function loadFromBrowser(): Promise<{
  imported: Record<number, EngnovateListeningEvidenceRow>;
  meta: Awaited<ReturnType<typeof importListeningAnswersViaBrowser>>["meta"];
}> {
  console.log(`Opening engnovate in headless browser (hashcash bypass)…`);
  const { meta, submit } = await importListeningAnswersViaBrowser(setId, testId, {
    nonce: nonceArg,
  });
  console.log(
    `Submitted via browser (post_id=${meta.postId}, ${meta.questions.length} fields, ${submit.results.length} results).`,
  );
  const payload: EngnovateListeningLearnerResults = {
    correct_answer_count: submit.correct_answer_count,
    results: submit.results.map((row) => ({
      your_answer: row.your_answer,
      correct_answer: row.correct_answer,
      is_correct: row.is_correct,
      explanation: row.explanation,
    })),
  };
  const imported = parseEngnovateListeningLearnerResults(payload);
  return { imported: attachListeningQuestionMeta(imported, meta), meta };
}

async function main() {
  let imported: Record<number, EngnovateListeningEvidenceRow>;

  if (detailOnly) {
    const existingMod = await import("../lib/engnovate-listening-generated/evidence");
    const existingRows = existingMod.engnovateListeningEvidence[key];
    if (!existingRows || Object.keys(existingRows).length === 0) {
      console.error(`No existing evidence for ${key}. Run bulk import first.`);
      process.exit(1);
    }
    const missingQs = Object.entries(existingRows)
      .filter(([, row]) => !row.detailedExplanation?.trim())
      .map(([q]) => Number(q))
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    const targetQs = onlyQuestions?.length
      ? onlyQuestions
      : onlyMissing
        ? missingQs
        : Object.keys(existingRows).map(Number);
    console.log(
      `Enriching ${targetQs.length} questions with detailed explanations (delay ${detailDelayMs}ms)…`,
    );
    imported = await enrichListeningEvidenceWithDetailsViaBrowser(
      setId,
      testId,
      structuredClone(existingRows),
      { nonce: nonceArg, delayMs: detailDelayMs, onlyQuestions: targetQs },
    );
  } else if (fromJsonArg) {
    imported = await loadFromJson(fromJsonArg);
    if (withDetail) {
      console.log(`Fetching per-question detailed explanations (--with-detail)…`);
      imported = await enrichListeningEvidenceWithDetailsViaBrowser(
        setId,
        testId,
        imported,
        { nonce: nonceArg, delayMs: detailDelayMs },
      );
    }
  } else {
    const bulk = await loadFromBrowser();
    imported = bulk.imported;
    if (withDetail) {
      console.log(`Fetching per-question detailed explanations (--with-detail)…`);
      imported = await enrichListeningEvidenceWithDetailsViaBrowser(
        setId,
        testId,
        imported,
        { nonce: nonceArg, delayMs: detailDelayMs },
      );
    }
  }

  console.log(`Imported ${Object.keys(imported).length} questions for ${key}.`);

  const existingMod = await import("../lib/engnovate-listening-generated/evidence");
  const existing = structuredClone(existingMod.engnovateListeningEvidence ?? {});
  const prev = existing[key] ?? {};
  existing[key] = { ...prev, ...imported };
  writeEvidenceFile(evidencePath, existing);
  console.log(`Wrote ${evidencePath}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

function writeEvidenceFile(
  filePath: string,
  data: Record<string, Record<number, EngnovateListeningEvidenceRow>>,
) {
  const sortedKeys = Object.keys(data).sort();
  const lines: string[] = [
    "/** Generated by scripts/import-listening-evidence-from-engnovate.ts — do not edit by hand. */",
    "export type EngnovateListeningEvidenceRow = {",
    "  correctAnswer: string[];",
    "  evidence?: string;",
    "  sectionId?: string;",
    "  questionNumberInSection?: number;",
    "  partNumber?: 1 | 2 | 3 | 4;",
    "  detailedExplanation?: string;",
    "};",
    "",
    "export const engnovateListeningEvidence: Record<",
    "  string,",
    "  Record<number, EngnovateListeningEvidenceRow>",
    "> = {",
  ];

  for (const testKey of sortedKeys) {
    lines.push(`  "${testKey}": {`);
    const qNums = Object.keys(data[testKey])
      .map(Number)
      .sort((a, b) => a - b);
    for (const qNum of qNums) {
      const row = data[testKey][qNum];
      const optionalParts: string[] = [];
      if (row.evidence) optionalParts.push(`evidence: ${JSON.stringify(row.evidence)}`);
      if (row.sectionId) optionalParts.push(`sectionId: ${JSON.stringify(row.sectionId)}`);
      if (row.questionNumberInSection != null) {
        optionalParts.push(`questionNumberInSection: ${row.questionNumberInSection}`);
      }
      if (row.partNumber != null) optionalParts.push(`partNumber: ${row.partNumber}`);
      if (row.detailedExplanation) {
        optionalParts.push(`detailedExplanation: ${JSON.stringify(row.detailedExplanation)}`);
      }
      const optional =
        optionalParts.length > 0 ? `, ${optionalParts.join(", ")}` : "";
      lines.push(
        `    ${qNum}: { correctAnswer: ${JSON.stringify(row.correctAnswer)}${optional} },`,
      );
    }
    lines.push("  },");
  }

  lines.push("};", "");
  fs.writeFileSync(filePath, lines.join("\n"), "utf8");
}
