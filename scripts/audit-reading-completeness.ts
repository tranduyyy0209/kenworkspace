/**
 * Every Cambridge Reading test (10–20) must be answerable end to end:
 *   - questions 1–40 each asked exactly once (none missing, none twice)
 *   - every question has an answer key
 *   - every choose-from-a-list block has its list (options, people, headings)
 *   - diagram images exist in public/
 *   - for a choice question, the answer key is one of the choices on screen
 *     (e.g. headings answered i-ix but offered A-H could never be marked right)
 *
 *   npx tsx scripts/audit-reading-completeness.ts        # exit 1 on any problem
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { getReadingContent, type ReadingQuestionBlock } from "../lib/reading-content";
import { qNumsInBlock } from "../lib/reading-merge-engnovate";
import { resolveReadingCorrectAnswers } from "../lib/reading-correct-answers";

const problems: string[] = [];

/** Values a choice block lets the user pick, per question (undefined = typed answer). */
function choicesFor(b: ReadingQuestionBlock): Map<number, string[]> {
    const m = new Map<number, string[]>();
    const set = (nums: number[], values: string[]) => {
        for (const n of nums) m.set(n, values.map((v) => v.trim().toLowerCase()));
    };
    switch (b.type) {
        case "trueFalseNg":
            set(
                b.questions.map((q) => q.qNum),
                b.variant === "yesNoNg" ? ["YES", "NO", "NOT GIVEN"] : ["TRUE", "FALSE", "NOT GIVEN"],
            );
            break;
        case "matchPerson":
            set(b.items.map((i) => i.qNum), b.people.map((p) => p.letter));
            break;
        case "paragraphMatch":
            set(b.items.map((i) => i.qNum), b.letters);
            break;
        case "summaryFromList":
            set(b.items.map((i) => i.qNum), b.options.map((o) => o.letter));
            break;
        case "chooseTwo":
            set([...b.qNums], b.options.map((o) => o.letter));
            break;
        case "multipleChoice":
            for (const q of b.questions) set([q.qNum], q.options.map((o) => o.letter));
            break;
    }
    return m;
}
let tests = 0;

function blockProblems(b: ReadingQuestionBlock): string[] {
    const out: string[] = [];
    const nums = qNumsInBlock(b);
    const where = `${b.type} ${nums.length ? `${Math.min(...nums)}-${Math.max(...nums)}` : "(no questions)"}`;
    if (nums.length === 0) out.push(`${where}: block asks no question`);
    switch (b.type) {
        case "matchPerson":
            if (b.people.length < 2) out.push(`${where}: list of options missing`);
            break;
        case "summaryFromList":
            if (b.options.length < 2) out.push(`${where}: word list missing`);
            break;
        case "chooseTwo":
            if (b.options.length < 3) out.push(`${where}: options missing`);
            break;
        case "multipleChoice":
            for (const q of b.questions) {
                if (q.options.length < 3) out.push(`${where}: Q${q.qNum} has ${q.options.length} options`);
                if (!q.text.trim()) out.push(`${where}: Q${q.qNum} has no question text`);
            }
            break;
        case "paragraphMatch":
            if (/list of headings/i.test(b.instruction) && !(b.headings?.length)) {
                out.push(`${where}: list of headings missing`);
            }
            if (b.letters.length < 2) out.push(`${where}: paragraph letters missing`);
            break;
        case "trueFalseNg":
            for (const q of b.questions) if (!q.text.trim()) out.push(`${where}: Q${q.qNum} has no statement`);
            break;
        case "sentenceCompletion":
            for (const img of b.images ?? []) {
                if (!existsSync(resolve("public", img.src.replace(/^\//, "")))) {
                    out.push(`${where}: image ${img.src} not in public/`);
                }
            }
            break;
    }
    return out;
}

for (let book = 10; book <= 20; book++) {
    for (let t = 1; t <= 4; t++) {
        const setId = `cambridge-${book}`;
        const testId = `test-${t}`;
        const key = `${setId}|${testId}`;
        const content = getReadingContent(setId, testId);
        if (!content) {
            problems.push(`${key}: no content`);
            continue;
        }
        tests++;
        const count = new Map<number, number>();
        const choices = new Map<number, string[]>();
        for (const part of [1, 2, 3] as const) {
            for (const b of content.parts[part].blocks) {
                for (const n of qNumsInBlock(b)) count.set(n, (count.get(n) ?? 0) + 1);
                for (const [n, c] of choicesFor(b)) choices.set(n, c);
                for (const p of blockProblems(b)) problems.push(`${key} P${part} ${p}`);
            }
        }
        const missing = [];
        const twice = [];
        for (let q = 1; q <= 40; q++) {
            const c = count.get(q) ?? 0;
            if (c === 0) missing.push(q);
            if (c > 1) twice.push(q);
        }
        if (missing.length) problems.push(`${key}: questions missing ${missing.join(",")}`);
        if (twice.length) problems.push(`${key}: questions asked twice ${twice.join(",")}`);

        const answers = resolveReadingCorrectAnswers(setId, testId) as Record<string, unknown> | null;
        const noKey = [];
        for (let q = 1; q <= 40; q++) {
            const a = answers?.[q] ?? answers?.[String(q)];
            if (a == null || (typeof a === "string" && !a.trim()) || (Array.isArray(a) && a.length === 0)) noKey.push(q);
        }
        if (noKey.length) problems.push(`${key}: no answer key for ${noKey.join(",")}`);

        // Choose-two keys may name both letters ("A / C"): each must be on offer.
        const notChoosable = [];
        for (const [q, offered] of choices) {
            const a = answers?.[q] ?? answers?.[String(q)];
            if (a == null) continue;
            const accepted = (Array.isArray(a) ? a : [a]).map((x) => String(x).trim().toLowerCase());
            if (!accepted.some((x) => offered.includes(x))) notChoosable.push(`${q} (key ${accepted.join("/")}, offered ${offered.join(",")})`);
        }
        if (notChoosable.length) problems.push(`${key}: answer not among the choices for ${notChoosable.join("; ")}`);
    }
}

console.log(`${tests} tests checked, ${problems.length} problem(s)`);
for (const p of problems) console.log("  " + p);
process.exit(problems.length ? 1 : 0);
