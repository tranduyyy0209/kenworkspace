import type { IeltsIntroLine } from "@/components/ielts/IeltsQuestionIntro";
import type { ReadingQuestionBlock } from "@/lib/reading-content";
import {
    collectQuestionNumbersFromNotes,
    questionRangeFromNumbers,
} from "@/lib/reading-question-utils";

const RULE_LINE_RE = /^(TRUE|FALSE|NOT GIVEN|YES|NO)\s+if\s/i;

/** Parse Cambridge-style instructions into blue-panel lines. */
export function parseReadingInstructionLines(instruction: string): IeltsIntroLine[] {
    const parts = instruction
        .replace(/\r\n/g, "\n")
        .trim()
        .split(/\n\n+/)
        .map((p) => p.trim())
        .filter(Boolean);

    const lines: IeltsIntroLine[] = [];
    for (const part of parts) {
        if (/^write$/i.test(part)) {
            lines.push({ id: "write", text: "Write", emphasis: true });
            continue;
        }
        if (RULE_LINE_RE.test(part)) {
            for (const rule of part.split(/\n/).map((r) => r.trim()).filter(Boolean)) {
                lines.push({ id: `rule-${lines.length}`, text: rule });
            }
            continue;
        }
        lines.push({ id: `inst-${lines.length}`, text: part });
    }
    return lines;
}

/** @deprecated Use parseReadingInstructionLines */
export function splitInstructionParagraphs(instruction: string): IeltsIntroLine[] {
    return parseReadingInstructionLines(instruction);
}

/** @deprecated */
export function buildTfngIntroLines(instruction: string): IeltsIntroLine[] {
    return parseReadingInstructionLines(instruction);
}

export function collectQuestionNumbersFromBlock(
    block: ReadingQuestionBlock,
): number[] {
    switch (block.type) {
        case "trueFalseNg":
            return block.questions.map((q) => q.qNum);
        case "multipleChoice":
            return block.questions.map((q) => q.qNum);
        case "paragraphMatch":
        case "matchPerson":
            return block.items.map((i) => i.qNum);
        case "sentenceCompletion":
        case "summary":
        case "summaryFromList":
            return block.items.map((i) => i.qNum);
        case "notes":
            return collectQuestionNumbersFromNotes(block);
        case "tableCompletion": {
            const nums: number[] = [];
            for (const row of block.rows) {
                for (const parts of [
                    row.stepwells,
                    row.date,
                    row.features,
                    row.otherNotes,
                ]) {
                    for (const p of parts) {
                        if ("blank" in p) nums.push(p.blank);
                    }
                }
            }
            return nums;
        }
        default:
            return [];
    }
}

export function questionRangeFromBlock(
    block: ReadingQuestionBlock,
): { start: number; end: number } | null {
    return questionRangeFromNumbers(collectQuestionNumbersFromBlock(block));
}

export type ReadingBlockIntroContent = {
    qStart: number;
    qEnd: number;
    lines?: IeltsIntroLine[];
    instruction?: string;
    instructionSub?: string;
    title?: string;
};

/** Build blue-panel intro content for any reading question block. */
export function buildReadingBlockIntro(
    block: ReadingQuestionBlock,
): ReadingBlockIntroContent | null {
    const range = questionRangeFromBlock(block);
    if (!range) return null;

    if (block.type === "notes" || block.type === "tableCompletion") {
        const sub = block.instructionSub.replace(/\n\n+/g, " ").trim();
        return {
            qStart: range.start,
            qEnd: range.end,
            lines: [
                { id: "inst", text: block.instruction },
                { id: "instsub", text: sub, emphasis: true },
            ],
            title: block.title || undefined,
        };
    }

    if (block.type === "trueFalseNg") {
        return {
            qStart: range.start,
            qEnd: range.end,
            lines: parseReadingInstructionLines(block.instruction),
        };
    }

    if (block.type === "sentenceCompletion") {
        const sub = block.instructionSub.replace(/\n\n+/g, " ").trim();
        return {
            qStart: range.start,
            qEnd: range.end,
            lines: [
                { id: "inst", text: block.instruction },
                { id: "instsub", text: sub, emphasis: true },
            ],
        };
    }

    if (block.type === "summary") {
        const sub = block.instructionSub.replace(/\n\n+/g, " ").trim();
        return {
            qStart: range.start,
            qEnd: range.end,
            lines: [
                { id: "inst", text: block.instruction },
                { id: "instsub", text: sub, emphasis: true },
            ],
            title: block.title || undefined,
        };
    }

    if (block.type === "summaryFromList") {
        return {
            qStart: range.start,
            qEnd: range.end,
            lines: parseReadingInstructionLines(block.instruction),
            title: block.title,
        };
    }

    if (block.type === "multipleChoice") {
        return {
            qStart: range.start,
            qEnd: range.end,
            lines: parseReadingInstructionLines(block.instruction),
        };
    }

    if (block.type === "paragraphMatch" || block.type === "matchPerson") {
        return {
            qStart: range.start,
            qEnd: range.end,
            lines: parseReadingInstructionLines(block.instruction),
        };
    }

    return null;
}
