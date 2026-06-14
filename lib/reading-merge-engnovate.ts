import type {
    ReadingContentMap,
    ReadingNotesCompletionBlock,
    ReadingQuestionBlock,
} from "./reading-content";
import { collectQuestionNumbersFromNotes } from "./reading-question-utils";

function qNumsInBlock(block: ReadingQuestionBlock): number[] {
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
                return collectQuestionNumbersFromNotes(
                    block as ReadingNotesCompletionBlock,
                );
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

/** Keep built blocks; add engnovate blocks only for question numbers still missing. */
export function mergeReadingWithEngnovateGaps(
    built: ReadingContentMap,
    eng: ReadingContentMap,
): ReadingContentMap {
    const parts = { ...built.parts };
    for (const part of [1, 2, 3] as const) {
        const have = qNumsInBlocks(parts[part].blocks);
        const extras: ReadingQuestionBlock[] = [];
        for (const block of eng.parts[part].blocks) {
            const nums = qNumsInBlock(block);
            if (nums.some((n) => have.has(n))) continue;
            if (nums.some((n) => !have.has(n))) extras.push(block);
        }
        if (extras.length) {
            parts[part] = {
                blocks: [...parts[part].blocks, ...extras],
            };
        }
    }
    return { ...built, parts };
}
