import type { IeltsIntroLine } from "@/components/ielts/IeltsQuestionIntro";
import type {
    ReadingNotesCompletionBlock,
    ReadingQuestionBlock,
} from "@/lib/reading-content";
import {
    collectQuestionNumbersFromNotes,
    questionRangeFromNumbers,
} from "@/lib/reading-question-utils";

const RULE_LINE_RE = /^(TRUE|FALSE|NOT GIVEN|YES|NO)\s+if\s/i;
const INLINE_RULE_SPLIT_RE =
    /\s+(?=(?:TRUE|FALSE|NOT GIVEN|YES|NO)\s+if\s)/gi;

/** Expand one-line Cambridge instructions into paragraph breaks. */
export function normalizeReadingInstruction(instruction: string): string {
    const raw = instruction.replace(/\r\n/g, "\n").trim();
    if (/\n{2,}/.test(raw)) return raw;

    let text = raw.replace(/\n/g, " ").replace(/\s+/g, " ").trim();

    text = text.replace(/\s+(NB\s)/i, "\n\n$1");
    text = text.replace(/\s+(N\.B\.\s)/i, "\n\n$1");
    text = text.replace(INLINE_RULE_SPLIT_RE, "\n");
    text = text.replace(/(\?)\s+(In boxes\b)/i, "$1\n\n$2");
    text = text.replace(
        /(\?)\s+(Write\s+(?:TRUE|FALSE|YES|NO|NOT GIVEN)\b)/i,
        "$1\n\n$2",
    );
    text = text.replace(
        /(answer sheet,?\s*)(write)\s+/i,
        "$1\n\nWrite\n\n",
    );
    text = text.replace(
        /\b(Write)\s+(?=(?:TRUE|FALSE|YES|NO|NOT GIVEN)\s+if\s)/i,
        "\n\n$1\n\n",
    );
    text = text.replace(/\.\s+(Which section\b)/i, ".\n\n$1");
    text = text.replace(/\.\s+(Match each\b)/i, ".\n\n$1");
    text = text.replace(/\.\s+(Look at the following\b)/i, ".\n\n$1");

    return text.trim();
}

/** Parse Cambridge-style instructions into intro lines. */
export function parseReadingInstructionLines(instruction: string): IeltsIntroLine[] {
    const normalized = normalizeReadingInstruction(instruction);
    const parts = normalized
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
            for (const rule of part
                .split(/\n/)
                .map((r) => r.trim().replace(/,\s*$/, ""))
                .filter(Boolean)) {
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
        case "chooseTwo":
            return [...block.qNums];
        case "paragraphMatch":
        case "matchPerson":
            return block.items.map((i) => i.qNum);
        case "sentenceCompletion":
        case "summaryFromList":
            return (block.items ?? []).map((i) => i.qNum);
        case "summary":
            if (block.sections?.length) {
                return collectQuestionNumbersFromNotes(
                    block as ReadingNotesCompletionBlock,
                );
            }
            return (block.items ?? []).map((i) => i.qNum);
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

function completionIntroLines(
    instruction: string,
    instructionSub: string,
): IeltsIntroLine[] {
    const lines = parseReadingInstructionLines(instruction);
    const subParts = instructionSub
        .split(/\n+/)
        .map((s) => s.trim())
        .filter(Boolean);
    subParts.forEach((text, i) => {
        lines.push({ id: `instsub-${i}`, text, emphasis: true });
    });
    return lines;
}

/** Build intro content for any reading question block. */
export function buildReadingBlockIntro(
    block: ReadingQuestionBlock,
): ReadingBlockIntroContent | null {
    const range = questionRangeFromBlock(block);
    if (!range) return null;

    if (block.type === "notes" || block.type === "tableCompletion") {
        return {
            qStart: range.start,
            qEnd: range.end,
            lines: completionIntroLines(block.instruction, block.instructionSub),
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
        return {
            qStart: range.start,
            qEnd: range.end,
            lines: completionIntroLines(block.instruction, block.instructionSub),
        };
    }

    if (block.type === "summary") {
        return {
            qStart: range.start,
            qEnd: range.end,
            lines: completionIntroLines(block.instruction, block.instructionSub),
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

    if (block.type === "chooseTwo") {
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
