/**
 * Generate listening part-content patches from DOL DevTools JSON exports.
 * Run: npx tsx scripts/generate-listening-dol-patches.ts
 */
import fs from "node:fs";
import path from "node:path";

type DolOption = { key: number; value: string };
type DolQuestion = {
  type: string;
  question?: string;
  options?: DolOption[];
  qNums?: number[];
  featureNames?: DolOption[];
  maxSelectedOptions?: number;
};

type DolGroup = {
  questions: DolQuestion[];
  questionType?: string;
  guideline?: { content?: Array<{ children?: Array<{ text?: string }> }> };
  totalQuestion?: number;
};

type DolSection = {
  name?: string;
  questionGroups?: DolGroup[];
};

type DolJson = { testSections?: DolSection[] };

type PartContentPatch = Record<string, unknown>;

function guidelineText(group: DolGroup): string {
  const parts: string[] = [];
  for (const block of group.guideline?.content ?? []) {
    for (const child of block.children ?? []) {
      if (child.text?.trim()) parts.push(child.text.trim());
    }
  }
  return parts.join("\n");
}

function collectBlanks(part: unknown): number[] {
  const nums: number[] = [];
  const walk = (o: unknown) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) {
      o.forEach(walk);
      return;
    }
    const r = o as Record<string, unknown>;
    if (typeof r.blank === "number") nums.push(r.blank);
    if (typeof r.qNum === "number") nums.push(r.qNum);
    if (Array.isArray(r.qNums)) {
      for (const n of r.qNums) if (typeof n === "number") nums.push(n);
    }
    Object.values(r).forEach(walk);
  };
  walk(part);
  return [...new Set(nums)].sort((a, b) => a - b);
}

function convertSection(section: DolSection, partNum: number): PartContentPatch | null {
  const groups = section.questionGroups ?? [];
  if (groups.length === 0) return null;

  const part: PartContentPatch = {};
  const chooseTwoBlocks: unknown[] = [];
  const singleChoiceQuestions: unknown[] = [];
  let matchingRole: unknown = null;
  let qCursor = partNum === 1 ? 1 : partNum === 2 ? 11 : partNum === 3 ? 21 : 31;

  for (const group of groups) {
    const qType = group.questionType ?? group.questions[0]?.type ?? "";
    if (qType === "MULTIPLE_ANSWER") {
      for (const q of group.questions) {
        if (q.type !== "MULTIPLE_ANSWER") continue;
        const qNums = [qCursor, qCursor + 1];
        qCursor += 2;
        chooseTwoBlocks.push({
          instruction: "Choose TWO letters.",
          question: q.question ?? "",
          options: (q.options ?? []).map((o, i) => ({
            letter: String.fromCharCode(65 + i),
            text: o.value,
          })),
          qNums,
        });
      }
      continue;
    }

    if (qType === "MATCHING_DRAG_DROP_V2") {
      const q = group.questions[0];
      if (!q?.featureNames?.length) continue;
      const options = (q.options ?? []).map((o, i) => ({
        letter: String.fromCharCode(65 + i),
        text: o.value,
      }));
      const items = q.featureNames.map((f, i) => ({
        qNum: qCursor + i,
        text: f.value,
      }));
      qCursor += items.length;
      matchingRole = {
        instruction: guidelineText(group) || "Choose the correct letter.",
        options,
        items,
      };
      continue;
    }

    if (qType === "SINGLE_ANSWER" || group.questions.some((q) => q.type === "SINGLE_ANSWER")) {
      for (const q of group.questions) {
        if (q.type !== "SINGLE_ANSWER" || !q.question) continue;
        singleChoiceQuestions.push({
          qNum: qCursor,
          text: q.question,
          options: (q.options ?? []).map((o, i) => ({
            letter: String.fromCharCode(65 + i),
            text: o.value,
          })),
        });
        qCursor += 1;
      }
    }
  }

  if (chooseTwoBlocks.length) part.chooseTwoBlocks = chooseTwoBlocks;
  if (singleChoiceQuestions.length) {
    part.singleChoice = {
      instruction: "Choose the correct letter, A, B or C.",
      questions: singleChoiceQuestions,
    };
  }
  if (matchingRole) part.matchingRole = matchingRole;

  return Object.keys(part).length > 0 ? part : null;
}

function main() {
  const jsonDir = path.join(process.cwd(), "tmp/dol-json");
  const patches: Record<string, PartContentPatch> = {};

  for (const file of fs.readdirSync(jsonDir).filter((f) => f.endsWith(".json"))) {
    const m = file.match(/^cambridge-(\d+)-test-(\d+)\.json$/);
    if (!m) continue;
    const setId = `cambridge-${m[1]}`;
    const testId = `test-${m[2]}`;
    const key = `${setId}|${testId}`;
    const raw = JSON.parse(fs.readFileSync(path.join(jsonDir, file), "utf8")) as DolJson;
    const sections = raw.testSections ?? [];
    const patch: PartContentPatch = {};

    sections.forEach((sec, i) => {
      const partKey = `part${i + 1}` as "part1" | "part2" | "part3" | "part4";
      const converted = convertSection(sec, i + 1);
      if (converted) patch[partKey] = converted;
    });

    if (Object.keys(patch).length > 0) patches[key] = patch;
  }

  const outPath = path.join(process.cwd(), "lib/listening-dol-patches.ts");
  const body = `// Auto-generated from tmp/dol-json — npx tsx scripts/generate-listening-dol-patches.ts
import type { PartContentMap } from "@/lib/listening-part-content";

export const listeningDolPatches: Record<string, Record<string, unknown>> = ${JSON.stringify(patches, null, 4)};
`;
  fs.writeFileSync(outPath, body);
  console.log(`Wrote ${Object.keys(patches).length} test patches to ${outPath}`);
}

main();
