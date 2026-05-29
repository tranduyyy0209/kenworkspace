import { listeningPartContentCam1019 } from "./listening-part-content-cam10-19";
import type { Part1CellPart, Part4NotesContentData } from "./listening-part-content";

function collectBlanks(part4: Part4NotesContentData): number[] {
    const nums: number[] = [];
    for (const s of part4.sections) {
        if (s.nodes?.length) {
            for (const node of s.nodes) {
                if (!("parts" in node)) continue;
                for (const p of node.parts) {
                    if (p.type === "blank") nums.push(p.qNum);
                }
            }
            continue;
        }
        for (const p of s.content ?? []) {
            if ("blank" in p) nums.push(p.blank);
        }
    }
    return nums;
}

function isStructuredContent(content: Part1CellPart[]): boolean {
    if (!content.length) return false;
    const longText = content.find(
        (p) => "text" in p && p.text.length > 200,
    );
    return !longText;
}

/** Engnovate often drops Q31–32 intro; restore leading blanks from cam10–19 scrape. */
export function repairPart4MissingLowBlanks(
    key: string,
    part4: Part4NotesContentData,
): Part4NotesContentData {
    if (part4.sections.some((s) => s.nodes?.length)) return part4;

    const have = new Set(collectBlanks(part4));
    if (have.has(31)) return part4;

    const engMin = Math.min(
        ...[...have].filter((n) => n >= 31 && n <= 40),
        41,
    );
    if (engMin <= 31) return part4;

    const camEntry =
        listeningPartContentCam1019[
            key as keyof typeof listeningPartContentCam1019
        ];
    const camPart4 =
        camEntry && "part4" in camEntry ? camEntry.part4 : undefined;
    if (!camPart4 || !("sections" in camPart4)) {
        if (key === "cambridge-11|test-3") {
            return {
                ...part4,
                sections: [
                    {
                        title: "ETHNOGRAPHY IN BUSINESS",
                        content: [
                            {
                                text: "Ethnography: research which explores human cultures\nIt can be used in business:\nto investigate customer needs and ",
                            },
                            { blank: 31 },
                            {
                                text: "\nto help companies develop new designs",
                            },
                        ],
                    },
                    ...part4.sections,
                ],
            };
        }
        return part4;
    }

    const camSections = (camPart4 as Part4NotesContentData).sections;
    const introParts: Part1CellPart[] = [];
    let title = "Notes";
    for (const sec of camSections) {
        const content = sec.content ?? [];
        if (!isStructuredContent(content)) continue;
        for (const p of content) {
            if ("blank" in p) {
                if (p.blank < engMin) introParts.push(p);
                else break;
            } else if (introParts.length || ("text" in p && p.text.length < 120)) {
                introParts.push(p);
            }
        }
        if (introParts.some((p) => "blank" in p)) {
            title = sec.title || title;
            break;
        }
    }

    if (!introParts.some((p) => "blank" in p && p.blank === 31)) {
        return part4;
    }

    return {
        ...part4,
        sections: [{ title, content: introParts }, ...part4.sections],
    };
}
