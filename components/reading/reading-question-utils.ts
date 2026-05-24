import type { ReadingNotesCompletionBlock } from "@/lib/reading-content";

/** YouPass-style: `Questions 1 - 7 :` (spaces around dash, space before colon). */
export function formatReadingQuestionRange(start: number, end: number): string {
    if (start === end) return `Questions ${start} :`;
    return `Questions ${start} - ${end} :`;
}

export function collectQuestionNumbersFromNotes(
    block: ReadingNotesCompletionBlock,
): number[] {
    const nums: number[] = [];
    if (block.sections?.length) {
        for (const section of block.sections) {
            for (const node of section.nodes) {
                if (
                    node.type === "bullet" ||
                    node.type === "row" ||
                    node.type === "paragraph"
                ) {
                    for (const part of node.parts) {
                        if (part.type === "blank") nums.push(part.qNum);
                    }
                }
            }
        }
    }
    if (block.items?.length) {
        nums.push(...block.items.map((item) => item.qNum));
    }
    return nums;
}

export function questionRangeFromNumbers(
    nums: number[],
): { start: number; end: number } | null {
    if (nums.length === 0) return null;
    return {
        start: Math.min(...nums),
        end: Math.max(...nums),
    };
}
