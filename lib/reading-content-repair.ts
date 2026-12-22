import type { ReadingContentMap, ReadingQuestionBlock } from "@/lib/reading-content";
import { READING_BLOCK_FIXES } from "@/lib/reading-content-fixes";
import { qNumsInBlock } from "@/lib/reading-merge-engnovate";
import type { NotesNode, NotesSection } from "@/lib/listening-notes-schema";
import { parseBracketAndEllipsisParts } from "@/lib/reading-notes-parse";

function upgradeNotesNode(node: NotesNode): NotesNode {
    if (!("parts" in node)) return node;
    const needsBracket = node.parts.some(
        (p) => p.type === "text" && /\[(\d{1,2})\]/.test(p.text),
    );
    if (!needsBracket) return node;
    const merged = node.parts.flatMap((p) => {
        if (p.type === "text" && /\[(\d{1,2})\]/.test(p.text)) {
            return parseBracketAndEllipsisParts(p.text);
        }
        return [p];
    });
    return { ...node, parts: merged };
}

function upgradeNotesSections(
    sections: NotesSection[] | undefined,
): NotesSection[] | undefined {
    if (!sections?.length) return sections;
    return sections.map((s) => ({
        ...s,
        nodes: s.nodes.map(upgradeNotesNode),
    }));
}

function stripInvalidQNums(block: ReadingQuestionBlock): ReadingQuestionBlock {
    switch (block.type) {
        case "trueFalseNg":
            return {
                ...block,
                questions: block.questions.filter((q) => q.qNum >= 1 && q.qNum <= 40),
            };
        case "paragraphMatch":
        case "matchPerson":
            return {
                ...block,
                items: block.items.filter((i) => i.qNum >= 1 && i.qNum <= 40),
            };
        case "sentenceCompletion":
            return {
                ...block,
                items: block.items.filter((i) => i.qNum >= 1 && i.qNum <= 40),
            };
        case "multipleChoice":
            return {
                ...block,
                questions: block.questions.filter((q) => q.qNum >= 1 && q.qNum <= 40),
            };
        case "notes":
            return {
                ...block,
                sections: upgradeNotesSections(block.sections),
                items: block.items?.filter((i) => i.qNum >= 1 && i.qNum <= 40),
            };
        case "summary":
            return {
                ...block,
                sections: upgradeNotesSections(block.sections),
                items: block.items?.filter((i) => i.qNum >= 1 && i.qNum <= 40),
            };
        case "summaryFromList":
            return {
                ...block,
                items: (block.items ?? []).filter((i) => i.qNum >= 1 && i.qNum <= 40),
            };
        default:
            return block;
    }
}

function removeMashedTfngNotes(blocks: ReadingQuestionBlock[]): ReadingQuestionBlock[] {
    return blocks.filter(
        (b) =>
            !(
                b.type === "trueFalseNg" &&
                /complete the (?:notes|table) below/i.test(b.instruction)
            ),
    );
}

/**
 * Drop a notes block only when it repeats questions another block already asks
 * (the sources sometimes carry the same notes twice). A second notes block with
 * its own questions (e.g. notes 1-5 then a table 6-8) is kept.
 */
function dropDuplicateNotesBlocks(blocks: ReadingQuestionBlock[]): ReadingQuestionBlock[] {
    const seen = new Set<number>();
    return blocks.filter((b) => {
        const nums = qNumsInBlock(b);
        if (b.type === "notes" && nums.length > 0 && nums.every((n) => seen.has(n))) return false;
        for (const n of nums) seen.add(n);
        return true;
    });
}

/**
 * Put each corrected question group (lib/reading-content-fixes.ts) in place of
 * every block that asks any of its questions; with none, it is inserted later
 * by question order.
 */
function applyBlockFixes(
    blocks: ReadingQuestionBlock[],
    fixes: ReadingQuestionBlock[],
): ReadingQuestionBlock[] {
    let out = [...blocks];
    for (const fix of fixes) {
        const fixNums = new Set(qNumsInBlock(fix));
        const at = out.findIndex((b) => qNumsInBlock(b).some((n) => fixNums.has(n)));
        out = out.filter((b) => !qNumsInBlock(b).some((n) => fixNums.has(n)));
        out.splice(at >= 0 ? Math.min(at, out.length) : out.length, 0, fix);
    }
    return out;
}

/**
 * "Complete the summary … from the passage" parsed as summaryFromList with no
 * list: it rendered as a dropdown with nothing to choose. Typed answers instead.
 */
function summaryFromListWithoutOptions(block: ReadingQuestionBlock): ReadingQuestionBlock {
    if (block.type !== "summaryFromList" || block.options.length > 0) return block;
    const [instruction, ...rest] = block.instruction.split(/\n+/);
    return {
        type: "summary",
        instruction: instruction ?? block.instruction,
        instructionSub: rest.join("\n"),
        title: block.title ?? "",
        items: block.items,
    };
}

/**
 * Lists of options whose rows were collapsed: the source printed them in
 * columns, so one entry holds a whole row, e.g. "D" → "public E paints F artist"
 * (and then "G" → …). Each entry is split at the letters that follow it, up to
 * the next entry's letter. A letter splits only when it stands alone between
 * spaces, so initials like "F." stay inside a name.
 */
function splitCollapsedList<T extends { letter: string }>(
    list: T[],
    textKey: "name" | "text",
): T[] {
    const isLetter = (l: string) => /^[A-Z]$/.test(l);
    if (list.length === 0 || !list.every((e) => isLetter(e.letter))) return list;
    const out: T[] = [];
    let changed = false;
    list.forEach((entry, idx) => {
        const stop = list[idx + 1]?.letter.charCodeAt(0) ?? 91; // past "Z"
        let letter = entry.letter;
        let rest = String((entry as Record<string, unknown>)[textKey] ?? "");
        for (;;) {
            const next = String.fromCharCode(letter.charCodeAt(0) + 1);
            if (next.charCodeAt(0) >= stop) break;
            const at = rest.indexOf(` ${next} `);
            if (at < 0) break;
            out.push({ ...entry, letter, [textKey]: rest.slice(0, at).trim() } as T);
            rest = rest.slice(at + 3);
            letter = next;
            changed = true;
        }
        out.push({ ...entry, letter, [textKey]: rest.trim() } as T);
    });
    return changed ? out : list;
}

/**
 * YES / NO / NOT GIVEN when the instruction lists YES; when it lists neither YES
 * nor TRUE, when it asks about the writer's claims or views.
 */
function yesNoVariant(block: ReadingQuestionBlock): ReadingQuestionBlock {
    if (block.type !== "trueFalseNg" || block.variant === "yesNoNg") return block;
    const text = block.instruction;
    const yes =
        /\bYES\b/.test(text) ||
        (!/\bTRUE\b/.test(text) && /(?:claims|views|opinions?) of the writer/i.test(text));
    return yes ? { ...block, variant: "yesNoNg" } : block;
}

function repairOptionLists(block: ReadingQuestionBlock): ReadingQuestionBlock {
    if (block.type === "matchPerson") return { ...block, people: splitCollapsedList(block.people, "name") };
    if (block.type === "summaryFromList") return { ...block, options: splitCollapsedList(block.options, "text") };
    return block;
}

/** Blocks in question order; a block that asks nothing (an orphan instruction) is dropped. */
function orderAndDropEmpty(blocks: ReadingQuestionBlock[]): ReadingQuestionBlock[] {
    return blocks
        .map((b) => ({ b, nums: qNumsInBlock(b) }))
        .filter(({ nums }) => nums.length > 0)
        .map((x, i) => ({ ...x, first: Math.min(...x.nums), i }))
        .sort((a, b) => a.first - b.first || a.i - b.i)
        .map(({ b }) => b);
}

export function repairReadingContent(
    content: ReadingContentMap,
    setId: string,
    testId: string,
): ReadingContentMap {
    const fixes = READING_BLOCK_FIXES[`${setId}|${testId}`];
    const parts = { ...content.parts };

    for (const part of [1, 2, 3] as const) {
        let blocks = parts[part].blocks.map(stripInvalidQNums);
        blocks = removeMashedTfngNotes(blocks);
        blocks = dropDuplicateNotesBlocks(blocks);
        if (fixes?.[part]) blocks = applyBlockFixes(blocks, fixes[part]!);
        blocks = blocks.map(repairOptionLists).map(summaryFromListWithoutOptions).map(yesNoVariant);
        parts[part] = { blocks: orderAndDropEmpty(blocks) };
    }

    return { ...content, parts };
}
