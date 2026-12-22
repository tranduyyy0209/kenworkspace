import type {
    ReadingContentMap,
    ReadingQuestionBlock,
} from "./reading-content";
import { collectQuestionNumbersFromNotes } from "./reading-question-utils";

/** Question numbers a block asks (empty for a block with no questions). */
export function qNumsInBlock(block: ReadingQuestionBlock): number[] {
    switch (block.type) {
        case "trueFalseNg":
            return block.questions.map((q) => q.qNum);
        case "sentenceCompletion":
            return block.items.map((i) => i.qNum);
        case "paragraphMatch":
        case "matchPerson":
            return block.items.map((i) => i.qNum);
        case "multipleChoice":
            return block.questions.map((q) => q.qNum);
        case "chooseTwo":
            return [...block.qNums];
        case "notes":
            return collectQuestionNumbersFromNotes(block);
        case "summary":
            if (block.sections?.length) {
                return collectQuestionNumbersFromNotes(block);
            }
            return (block.items ?? []).map((i) => i.qNum);
        case "summaryFromList":
            return (block.items ?? []).map((i) => i.qNum);
        case "tableCompletion":
            return block.rows.flatMap((row) =>
                [...row.stepwells, ...row.date, ...row.features, ...row.otherNotes]
                    .filter((p): p is { blank: number } => "blank" in p)
                    .map((p) => p.blank),
            );
        default:
            return [];
    }
}

function qNumsInBlocks(blocks: ReadingQuestionBlock[]): Set<number> {
    const s = new Set<number>();
    for (const b of blocks) {
        for (const n of qNumsInBlock(b)) s.add(n);
    }
    return s;
}

/** Engnovate TFNG with placeholder stems or notes mashed into the instruction. */
function isInferiorEngnovateTfng(block: ReadingQuestionBlock): boolean {
    return (
        block.type === "trueFalseNg" &&
        (block.questions.every(
            (q) => q.text.trim().toUpperCase() === "NOT GIVEN",
        ) ||
            /complete the (?:notes|table) below/i.test(block.instruction))
    );
}

/** Notes block superseded by engnovate tableCompletion (flat or enhanced from table text). */
function isInferiorTableNotesBlock(block: ReadingQuestionBlock): boolean {
    return (
        block.type === "notes" &&
        /complete the table/i.test(block.instruction)
    );
}

/** Keep built blocks; prefer engnovate tableCompletion over flat parsed notes. */
export function mergeReadingWithEngnovateGaps(
    built: ReadingContentMap,
    eng: ReadingContentMap,
): ReadingContentMap {
    const parts = { ...built.parts };
    for (const part of [1, 2, 3] as const) {
        let blocks = [...parts[part].blocks];

        blocks = blocks.filter((b) => !isInferiorEngnovateTfng(b));

        for (const engBlock of eng.parts[part].blocks) {
            if (engBlock.type !== "tableCompletion") continue;
            const tableNums = new Set(qNumsInBlock(engBlock));
            if (tableNums.size === 0) continue;

            blocks = blocks.filter((b) => !isInferiorTableNotesBlock(b));

            blocks = blocks.filter(
                (b) =>
                    b.type !== "tableCompletion" ||
                    !qNumsInBlock(b).some((n) => tableNums.has(n)),
            );

            const have = qNumsInBlocks(blocks);
            if (![...tableNums].some((n) => have.has(n))) {
                blocks.push(engBlock);
            }
        }

        const have = qNumsInBlocks(blocks);
        const extras: ReadingQuestionBlock[] = [];
        for (const block of eng.parts[part].blocks) {
            if (block.type === "tableCompletion") continue;
            if (isInferiorEngnovateTfng(block)) continue;
            const nums = qNumsInBlock(block);
            if (nums.some((n) => have.has(n))) continue;
            if (nums.some((n) => !have.has(n))) extras.push(block);
        }
        parts[part] = { blocks: [...blocks, ...extras] };
    }
    return { ...built, parts };
}
