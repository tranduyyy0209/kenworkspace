import { listeningPartContentCam1019 } from "./listening-part-content-cam10-19";
import type {
    Part1CellPart,
    Part1NotesContentData,
    SingleChoiceQuestion,
} from "./listening-part-content";

function part1TextBlob(part1: Part1NotesContentData): string {
    return part1.sections
        .flatMap((s) => s.content ?? [])
        .filter((p): p is { text: string } => "text" in p)
        .map((p) => p.text)
        .join("");
}

function minBlankNum(part1: Part1NotesContentData): number {
    let min = 99;
    for (const s of part1.sections) {
        for (const p of s.content ?? []) {
            if ("blank" in p && p.blank < min) min = p.blank;
        }
        if (s.nodes) {
            for (const node of s.nodes) {
                if (!("parts" in node)) continue;
                for (const p of node.parts) {
                    if (p.type === "blank" && p.qNum < min) min = p.qNum;
                }
            }
        }
    }
    return min;
}

function parseMcqFromBlob(blob: string): {
    instruction: string;
    questions: SingleChoiceQuestion[];
    rest: string;
} | null {
    const mcqIdx = blob.search(/Choose the correct letter/i);
    if (mcqIdx < 0) return null;
    const afterMcq = blob.slice(mcqIdx);
    const notesIdx = afterMcq.search(
        /Complete the (?:notes|sentences|table|form) below/i,
    );
    const mcqBlock = notesIdx >= 0 ? afterMcq.slice(0, notesIdx) : afterMcq;
    const rest = notesIdx >= 0 ? afterMcq.slice(notesIdx) : "";

    const instruction =
        mcqBlock.match(/Choose the correct letter[^.]*\./i)?.[0]?.trim() ??
        "Choose the correct letter, A, B or C.";

    const questions: SingleChoiceQuestion[] = [];
    const qRe =
        /(?:^|\s)([1-6])\s+([\s\S]*?)(?=\s[1-6]\s|Example\b|Complete the|$)/gi;
    let m: RegExpExecArray | null;
    while ((m = qRe.exec(mcqBlock)) !== null) {
        const qNum = Number(m[1]);
        const chunk = m[2]!
            .replace(/&lsquo;|&rsquo;/g, "'")
            .replace(/\s+/g, " ")
            .trim();
        if (/^Example\b/i.test(chunk)) continue;
        const optRe = /\b([A-C])\s+(.+?)(?=\s+[A-C]\s+|$)/gi;
        const options: Array<{ letter: string; text: string }> = [];
        let om: RegExpExecArray | null;
        while ((om = optRe.exec(chunk)) !== null) {
            options.push({ letter: om[1]!.toUpperCase(), text: om[2]!.trim() });
        }
        const qText = chunk.replace(/\b[A-C]\s+.+$/gi, "").trim();
        if (options.length >= 2) {
            questions.push({
                qNum,
                text: qText,
                options,
            });
        }
    }
    if (questions.length === 0) return null;
    return { instruction, questions, rest };
}

function parseNotesTail(
    rest: string,
    title: string,
): Part1NotesContentData["sections"] {
    const sections: Part1NotesContentData["sections"] = [];
    const lines = rest
        .replace(/&lsquo;|&rsquo;/g, "'")
        .split(/\n+/)
        .map((l) => l.trim())
        .filter(Boolean);
    const titleUsed = title;
    const content: Part1CellPart[] = [];
    const flat = rest.replace(/\n+/g, " ").trim();
    const blankRe = /(\d+)\s+([^0-9]*?)(?=\s+\d+\s|$)/g;
    let foundBlank = false;
    let m: RegExpExecArray | null;
    while ((m = blankRe.exec(flat)) !== null) {
        const qNum = Number(m[1]);
        if (qNum < 1 || qNum > 10) continue;
        const chunk = m[2]!.trim();
        const parts = chunk.split(/_{2,}|\.{3,}/);
        if (parts[0]?.trim()) {
            content.push({ text: parts[0]!.trim() + " " });
        }
        content.push({ blank: qNum });
        if (parts[1]?.trim()) {
            content.push({ text: " " + parts[1]!.trim() });
        }
        foundBlank = true;
    }
    if (!foundBlank) {
        for (const line of lines) {
            if (/^Complete the/i.test(line) || /^Write /i.test(line)) continue;
            content.push({ text: line + "\n" });
        }
    }
    if (content.length) {
        sections.push({ title: titleUsed, content });
    }
    return sections;
}

/** Split mashed Part 1 blobs (MCQ 1–6 + notes 7–10) using cam10–19 override text when needed. */
export function repairPart1NotesContent(
    key: string,
    part1: Part1NotesContentData,
): Part1NotesContentData {
    if (minBlankNum(part1) <= 1 && !part1.singleChoice?.questions.length) {
        return part1;
    }

    let blob = part1TextBlob(part1);
    if (!/Choose the correct letter/i.test(blob)) {
        const altEntry =
            listeningPartContentCam1019[
                key as keyof typeof listeningPartContentCam1019
            ];
        if (altEntry && "part1" in altEntry && altEntry.part1) {
            blob = part1TextBlob(altEntry.part1 as Part1NotesContentData);
        }
    }
    const parsed = parseMcqFromBlob(blob);
    if (!parsed) return part1;

    const title =
        part1.sections[0]?.title ??
        blob.match(
            /(?:Free activities|HIRING|Paxton|Burnham)[^\n.]*/i,
        )?.[0]?.trim() ??
        "";
    const noteSections =
        parseNotesTail(parsed.rest, title).length > 0
            ? parseNotesTail(parsed.rest, title)
            : part1.sections.map((s) => ({
                  title: s.title,
                  content: (s.content ?? []).filter(
                      (p) =>
                          !(
                              "text" in p &&
                              /Choose the correct letter|Listen From Here/i.test(
                                  p.text,
                              )
                          ),
                  ),
              }));

    return {
        instruction: part1.instruction,
        instructionSub: part1.instructionSub,
        bulletStyle: part1.bulletStyle,
        singleChoice: {
            instruction: parsed.instruction,
            questions: parsed.questions,
        },
        sections: noteSections,
    };
}
