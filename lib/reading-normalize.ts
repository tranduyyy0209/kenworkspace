import { readingTestsWithPassages } from "@/lib/reading-data";
import type {
    ReadingContentMap,
    ReadingNotesCompletionBlock,
    ReadingQuestionBlock,
} from "@/lib/reading-content";
import {
    parseMangledNotesInstruction,
    parseNotesFromPassageContent,
    parseTrueFalseFromPassageContent,
} from "@/lib/reading-notes-parse";

function upgradeNotesBlock(
    block: ReadingNotesCompletionBlock,
    passageContent?: string,
): ReadingNotesCompletionBlock {
    if (block.sections && block.sections.length > 0) return block;

    const fromPassage = passageContent
        ? parseNotesFromPassageContent(passageContent)
        : null;
    if (fromPassage?.sections.length) {
        return {
            ...block,
            title: block.title || fromPassage.title,
            instruction: block.instruction || fromPassage.instruction,
            instructionSub: block.instructionSub || fromPassage.instructionSub,
            sections: fromPassage.sections,
        };
    }

    if (block.items?.length) {
        return block;
    }
    return block;
}

function passageForPart(
    setId: string,
    testId: string,
    part: 1 | 2 | 3,
): string | undefined {
    const test = readingTestsWithPassages[`${setId}|${testId}`];
    return test?.passages.find((p) => p.part === part)?.content;
}

function questionsTextForPart(
    setId: string,
    testId: string,
    part: 1 | 2 | 3,
): string | undefined {
    const test = readingTestsWithPassages[`${setId}|${testId}`];
    const passage = test?.passages.find((p) => p.part === part);
    return passage?.questionsText;
}

function normalizeBlock(
    block: ReadingQuestionBlock,
    passageContent?: string,
): ReadingQuestionBlock {
    if (block.type === "notes") {
        return upgradeNotesBlock(block, passageContent);
    }
    if (block.type === "trueFalseNg") {
        const isNotesMashup = /complete the (?:notes|table) below/i.test(
            block.instruction,
        );
        const placeholderQuestions =
            block.questions.length > 0 &&
            block.questions.every(
                (q) => q.text.trim().toUpperCase() === "NOT GIVEN",
            );

        if (isNotesMashup) {
            const fromPassage = passageContent
                ? parseNotesFromPassageContent(passageContent)
                : null;
            const parsed =
                fromPassage ?? parseMangledNotesInstruction(block.instruction);
            if (parsed) {
                return {
                    type: "notes",
                    instruction: parsed.instruction,
                    instructionSub: parsed.instructionSub,
                    title: parsed.title,
                    sections: parsed.sections,
                };
            }
        }

        if (placeholderQuestions && passageContent) {
            const tf = parseTrueFalseFromPassageContent(passageContent);
            if (tf) {
                return {
                    type: "trueFalseNg",
                    variant: block.variant,
                    instruction: tf.instruction,
                    questions: tf.questions,
                };
            }
        }
    }
    return block;
}

/** Fix engnovate blocks using full question text from reading-data passages. */
export function normalizeReadingContent(
    content: ReadingContentMap,
    setId: string,
    testId: string,
): ReadingContentMap {
    const parts = { ...content.parts };
    for (const part of [1, 2, 3] as const) {
        const passage = passageForPart(setId, testId, part);
        const questionsText = questionsTextForPart(setId, testId, part);
        const parseSource = questionsText ?? passage;
        parts[part] = {
            blocks: parts[part].blocks.map((b) =>
                normalizeBlock(b, parseSource),
            ),
        };
    }
    return { ...content, parts };
}
