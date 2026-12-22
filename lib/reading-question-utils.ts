import type { ReadingStructuredNotesBlock } from "@/lib/reading-content";


export function collectQuestionNumbersFromNotes(
    block: Pick<ReadingStructuredNotesBlock, "items" | "sections">,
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
