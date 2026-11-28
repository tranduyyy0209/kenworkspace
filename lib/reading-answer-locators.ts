// Pure helper split out of reading-content.ts so client code can use it
// without bundling every test's content.
import type { ReadingContentMap } from "@/lib/reading-content";

/** Question wording around each blank — disambiguates passage highlights (e.g. feathers vs yellow-green feathers). */
export function buildReadingAnswerLocators(
    content: ReadingContentMap | null,
    part: number,
): Record<number, string> {
    const locators: Record<number, string> = {};
    const blocks = content?.parts?.[part as 1 | 2 | 3]?.blocks;
    if (!blocks) return locators;

    for (const block of blocks) {
        if (block.type === "notes") {
            const noteItems =
                block.items ??
                block.sections?.flatMap((sec) =>
                    sec.nodes.flatMap((node) => {
                        if (node.type === "bullet" || node.type === "row") {
                            return node.parts
                                .filter((p) => p.type === "blank")
                                .map((p) => ({
                                    qNum: p.qNum,
                                    prefix: "",
                                    suffix: "",
                                }));
                        }
                        return [];
                    }),
                ) ??
                [];
            if (block.sections?.length) {
                for (const sec of block.sections) {
                    for (const node of sec.nodes) {
                        if (
                            node.type !== "bullet" &&
                            node.type !== "row" &&
                            node.type !== "paragraph"
                        ) {
                            continue;
                        }
                        let context = "";
                        for (const part of node.parts) {
                            if (part.type === "text") {
                                context += part.text + " ";
                            } else {
                                const hint = context
                                    .replace(/\s+/g, " ")
                                    .trim();
                                if (hint.length > 10) locators[part.qNum] = hint;
                                context = "";
                            }
                        }
                    }
                }
            }
            for (const item of noteItems) {
                const hint = `${item.prefix ?? ""} ${item.suffix ?? ""}`
                    .replace(/●/g, " ")
                    .replace(/_+/g, " ")
                    .replace(/\s+/g, " ")
                    .trim();
                if (hint.length > 10) locators[item.qNum] = hint;
            }
        } else if (block.type === "tableCompletion") {
            for (const row of block.rows) {
                for (const parts of [
                    row.stepwells,
                    row.date,
                    row.features,
                    row.otherNotes,
                ]) {
                    let context = "";
                    for (const part of parts) {
                        if ("text" in part) {
                            context += part.text + " ";
                        } else {
                            const hint = context.replace(/\s+/g, " ").trim();
                            if (hint.length > 10) locators[part.blank] = hint;
                            context = "";
                        }
                    }
                }
            }
        } else if (block.type === "sentenceCompletion") {
            for (const item of block.items) {
                const hint = `${item.textBefore ?? ""} ${item.textAfter ?? ""}`
                    .replace(/\s+/g, " ")
                    .trim();
                if (hint.length > 10) locators[item.qNum] = hint;
            }
        } else if (block.type === "summary") {
            if (block.sections?.length) {
                for (const sec of block.sections) {
                    for (const node of sec.nodes) {
                        if (
                            node.type !== "bullet" &&
                            node.type !== "row" &&
                            node.type !== "paragraph"
                        ) {
                            continue;
                        }
                        let context = "";
                        for (const part of node.parts) {
                            if (part.type === "text") {
                                context += part.text + " ";
                            } else {
                                const hint = context
                                    .replace(/\s+/g, " ")
                                    .trim();
                                if (hint.length > 10) locators[part.qNum] = hint;
                                context = "";
                            }
                        }
                    }
                }
            }
            for (const item of block.items ?? []) {
                const hint = `${item.prefix ?? ""} ${item.suffix ?? ""}`
                    .replace(/●/g, " ")
                    .replace(/\s+/g, " ")
                    .trim();
                if (hint.length > 10) locators[item.qNum] = hint;
            }
        } else if (block.type === "summaryFromList") {
            for (const item of block.items) {
                const hint = `${item.prefix ?? ""} ${item.suffix ?? ""}`
                    .replace(/\s+/g, " ")
                    .trim();
                if (hint.length > 10) locators[item.qNum] = hint;
            }
        }
    }
    return locators;
}
