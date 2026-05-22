import { readingTestsWithPassages } from "@/lib/reading-data";
import type {
    ReadingContentMap,
    ReadingNotesCompletionBlock,
    ReadingQuestionBlock,
} from "@/lib/reading-content";
import type { InlinePart, NotesNode, NotesSection } from "@/lib/listening-notes-schema";
import {
    parseMangledNotesInstruction,
    parseNotesFromPassageContent,
    parseTrueFalseFromPassageContent,
} from "@/lib/reading-notes-parse";

function sectionsFromFlatItems(
    items: NonNullable<ReadingNotesCompletionBlock["items"]>,
): NotesSection[] {
    const map = new Map<string, NotesNode[]>();
    for (const item of items) {
        const m = item.prefix.match(/^([A-Za-z][A-Za-z ]*?):\s*(.*)$/);
        const sectionTitle = m?.[1]?.trim() ?? "Notes";
        const before = (m?.[2] ?? item.prefix).trim();
        const suffix = (item.suffix ?? "").trim();
        const parts: InlinePart[] = [];
        const line = [before, suffix].filter(Boolean).join(before.endsWith(" ") ? "" : " ");
        if (line) {
            parts.push({
                type: "text",
                text: line.endsWith(" ") ? line : `${line} `,
            });
        }
        parts.push({ type: "blank", qNum: item.qNum });
        const nodes = map.get(sectionTitle) ?? [];
        nodes.push({ type: "bullet", level: 0, parts });
        map.set(sectionTitle, nodes);
    }
    return [...map.entries()].map(([sectionTitle, nodes]) => ({
        sectionTitle,
        bulletStyle: "hyphen-plus" as const,
        nodes,
    }));
}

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
        const sections = sectionsFromFlatItems(block.items);
        if (sections.length > 0) {
            return { ...block, sections };
        }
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

function normalizeBlock(
    block: ReadingQuestionBlock,
    passageContent?: string,
): ReadingQuestionBlock {
    if (block.type === "notes") {
        return upgradeNotesBlock(block, passageContent);
    }
    if (block.type === "trueFalseNg") {
        const isNotesMashup = /complete the notes below/i.test(block.instruction);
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
        parts[part] = {
            blocks: parts[part].blocks.map((b) =>
                normalizeBlock(b, passage),
            ),
        };
    }
    return { ...content, parts };
}
