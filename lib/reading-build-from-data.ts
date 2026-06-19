import type { ReadingQuestionBlock, ReadingContentMap } from "./reading-content";
import type { ReadingTestWithPassages } from "./reading-data";
import {
    cleanSuffixAfterBlank,
    hasStructuredCompletionBullets,
    parseNotesFromPassageContent,
    parseStructuredCompletionFromBody,
} from "@/lib/reading-notes-parse";

/** Ellipsis blanks often end with extra `.` after `…` (Cambridge source text). */
const DOTS_RE = /…+\.*|\.{2,}/g;
const INLINE_BLANK_RE = /(\d{1,2})\s*(?:…+\.*|\.{2,})/g;
const HAS_INLINE_BLANK_RE = /(\d{1,2})\s*(?:…+\.*|\.{2,})/;
const SECTION_RE =
    /(?:^|\n)Questions\s+(\d+)\s*(?:(?:-\s*(\d+))|(?:and\s+(\d+)))?\s*|(?:^|\n)Question\s+(\d+)\s*/gi;

function stripPassageQuestionsTail(content: string): string {
    const idx = content.search(/\nQuestions\s+\d+\s*-\s*\d+/i);
    return idx >= 0 ? content.slice(0, idx).trim() : content.trim();
}

function getQuestionsSource(passage: {
    questionsText?: string;
    content: string;
}): string {
    if (passage.questionsText?.trim()) return passage.questionsText.trim();
    const tail = passage.content.match(/\nQuestions\s+\d+\s*-\s*\d+[\s\S]*$/i);
    return tail?.[0]?.replace(/^\n+/, "").trim() ?? "";
}

function splitSections(text: string): Array<{
    start: number;
    end: number;
    body: string;
}> {
    const matches = [...text.matchAll(SECTION_RE)];
    if (matches.length === 0) return [];
    return matches.map((m, i) => {
        const start = m[1] != null ? Number(m[1]) : Number(m[4]);
        const end =
            m[2] != null ? Number(m[2]) : m[3] != null ? Number(m[3]) : start;
        const bodyStart = (m.index ?? 0) + m[0].length;
        const bodyEnd =
            i + 1 < matches.length
                ? (matches[i + 1]!.index ?? text.length)
                : text.length;
        let body = text.slice(bodyStart, bodyEnd).trim();
        body = body.replace(/Cam\s+\d+\s+Reading[\s\S]*$/i, "").trim();
        return { start, end, body };
    });
}

function instructionLines(body: string): string[] {
    const lines = body.split("\n").map((l) => l.trim());
    const out: string[] = [];
    for (const line of lines) {
        if (!line) continue;
        if (/^\d+\s/.test(line)) break;
        if (/^NB\s/i.test(line)) {
            out.push(line);
            continue;
        }
        out.push(line);
        if (/^write your answers? in boxes/i.test(line)) break;
    }
    return out;
}

function numberedItems(body: string): Array<{ qNum: number; text: string }> {
    const items: Array<{ qNum: number; text: string }> = [];
    const lines = body.split("\n");
    let buf = "";
    for (const line of lines) {
        const m = line.match(/^(\d+)\s+(.+)$/);
        if (m) {
            if (buf) {
                const prev = buf.match(/^(\d+)\s+([\s\S]+)$/);
                if (prev) items.push({ qNum: Number(prev[1]), text: prev[2]!.trim() });
            }
            buf = line;
        } else if (buf && line.trim()) {
            if (/^Cam\s+\d+\s+Reading/i.test(line.trim())) break;
            if (/^List of/i.test(line.trim())) break;
            buf += " " + line.trim();
        }
    }
    if (buf) {
        const m = buf.match(/^(\d+)\s+(.+)$/);
        if (m) items.push({ qNum: Number(m[1]), text: m[2]!.trim() });
    }
    if (items.length >= 3) return items;

    const flat = body.replace(/\n+/g, " ");
    const re = /(?:^|\s)(\d{1,2})\s+((?:(?!\s\d{1,2}\s)[^])*?)(?=\s\d{1,2}\s|$)/g;
    const inline: Array<{ qNum: number; text: string }> = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(flat)) !== null) {
        const qNum = Number(m[1]);
        if (qNum < 1 || qNum > 40) continue;
        inline.push({ qNum, text: m[2]!.trim() });
    }
    return inline.length > items.length ? inline : items;
}

function parseTfng(body: string, variant?: "yesNoNg"): ReadingQuestionBlock {
    const lines = instructionLines(body);
    const writeIdx = lines.findIndex((l) => /^write$/i.test(l));
    const instLines = writeIdx >= 0 ? lines.slice(0, writeIdx) : lines;
    let instruction = instLines.join("\n\n").trim();
    if (!/do the following statements agree/i.test(instruction)) {
        const lead =
            variant === "yesNoNg"
                ? "Do the following statements agree with the claims of the writer in Reading Passage?"
                : "Do the following statements agree with the information given in Reading Passage?";
        instruction = instruction ? `${lead}\n\n${instruction}` : lead;
    }
    const items = numberedItems(body);
    return {
        type: "trueFalseNg",
        variant,
        instruction:
            instruction ||
            "Do the following statements agree with the information given in the passage?",
        questions: items.map(({ qNum, text }) => ({ qNum, text })),
    };
}

const RULE_LINE_RE = /^(TRUE|FALSE|NOT GIVEN|YES|NO)\s+if\s/i;

function parseSentenceCompletion(
    body: string,
    start: number,
    end: number,
): ReadingQuestionBlock {
    const lines = instructionLines(body);
    const inst = lines[0] ?? "Complete the sentences below.";
    const sub =
        lines
            .slice(1)
            .map((l) => l.trim())
            .filter(Boolean)
            .join("\n") || "Choose words from the passage for each answer.";
    const items = numberedItems(body)
        .filter((i) => i.qNum >= start && i.qNum <= end)
        .map(({ qNum, text }) => {
            const parts = text.split(DOTS_RE);
            const textBefore = (parts[0] ?? "").trim();
            const afterRaw = cleanSuffixAfterBlank(
                parts.slice(1).join("").trim(),
            ).trim();
            return {
                qNum,
                textBefore: textBefore ? `${textBefore} ` : "",
                textAfter: afterRaw ? ` ${afterRaw}` : undefined,
            };
        });
    return {
        type: "sentenceCompletion",
        instruction: inst,
        instructionSub: sub,
        items,
    };
}

const ROMAN_HEADING_RE = /^([ivxlcdm]+)\s+(.+)$/i;

function paragraphLettersFromBody(body: string): string[] {
    const letterMatch = body.match(/[A-Z]\s*-\s*([A-Za-z])\s*,?/i);
    let endLetter = (letterMatch?.[1] ?? "H").toUpperCase();
    if (endLetter === "L" && /nine paragraphs,\s*A-l/i.test(body)) {
        endLetter = "I";
    }
    const letters: string[] = [];
    for (let c = 65; c <= endLetter.charCodeAt(0); c++) {
        letters.push(String.fromCharCode(c));
    }
    return letters;
}

function parseParagraphMatch(body: string): ReadingQuestionBlock {
    const rawLines = body.split("\n").map((l) => l.trim());
    const listIdx = rawLines.findIndex((l) => /^list of headings?$/i.test(l));
    const exampleIdx = rawLines.findIndex((l) =>
        /^example(\s+answer)?$/i.test(l),
    );
    const firstQLineIdx = rawLines.findIndex((l) => /^\d+\s/.test(l));

    let instruction: string;
    let listTitle: string | undefined;
    let exampleText: string | undefined;
    let headings: Array<{ letter: string; text: string }> | undefined;
    const letters: string[] = [];

    if (listIdx >= 0) {
        instruction = rawLines.slice(0, listIdx).filter(Boolean).join("\n\n");
        listTitle = rawLines[listIdx];

        const headingsEnd =
            exampleIdx >= 0
                ? exampleIdx
                : firstQLineIdx >= 0
                  ? firstQLineIdx
                  : rawLines.length;
        headings = [];
        for (const line of rawLines.slice(listIdx + 1, headingsEnd)) {
            if (!line) continue;
            const m = line.match(ROMAN_HEADING_RE);
            if (m) {
                const letter = m[1]!.toLowerCase();
                headings.push({ letter, text: m[2]!.trim() });
                letters.push(letter);
            }
        }

        if (exampleIdx >= 0) {
            const exEnd =
                firstQLineIdx >= 0 ? firstQLineIdx : rawLines.length;
            const exLines = rawLines.slice(exampleIdx, exEnd).filter(Boolean);
            const paragraphLine = exLines.find((l) => /^paragraph\s/i.test(l));
            exampleText = paragraphLine
                ? `Example\n${paragraphLine}`
                : exLines.join("\n");
        }
    } else {
        const lines = instructionLines(body);
        letters.push(...paragraphLettersFromBody(body));
        instruction = lines.join("\n\n");
    }

    const items = numberedItems(body).map(({ qNum, text }) => ({
        qNum,
        text: listIdx >= 0
            ? text.replace(/^Paragraph\s+[A-Z]\s*,?\s*/i, "").trim() || text
            : text.trim(),
    }));

    return {
        type: "paragraphMatch",
        instruction,
        letters,
        listTitle,
        exampleText,
        headings,
        items,
    };
}

function parseMatchPerson(body: string): ReadingQuestionBlock {
    const listHeader = body.match(
        /\nList of (?:People|Scientists|Researchers|Experts)[^\n]*\n/i,
    );
    const listIdx = listHeader?.index ?? -1;
    const firstQ = body.search(/^\d+\s/m);
    const instEnd =
        firstQ >= 0 ? firstQ : listIdx >= 0 ? listIdx : body.length;
    const inst = body.slice(0, instEnd).trim();
    const itemsBlock =
        firstQ >= 0
            ? body.slice(firstQ, listIdx >= 0 ? listIdx : body.length).trim()
            : "";
    const people: Array<{ letter: string; name: string }> = [];
    let listLabel = "List of People";
    if (listIdx >= 0) {
        const headerLine = body
            .slice(listIdx)
            .split("\n")[0]
            ?.trim();
        if (headerLine) listLabel = headerLine;
        for (const line of body.slice(listIdx).split("\n")) {
            const m = line.match(/^([A-G])\s+(.+)$/);
            if (m) people.push({ letter: m[1]!, name: m[2]!.trim() });
        }
    }
    const items = numberedItems(itemsBlock || body);
    const instLines = instructionLines(inst).filter(
        (l) => !/^write your answers in boxes/i.test(l),
    );
    return {
        type: "matchPerson",
        instruction:
            instLines.join("\n\n") ||
            "Match each statement with the correct person.",
        listLabel,
        people,
        items: items.map(({ qNum, text }) => ({ qNum, text })),
    };
}

function parseFlowingSummary(body: string): ReadingQuestionBlock {
    const allLines = body.split("\n").map((l) => l.trim()).filter(Boolean);
    const instLines: string[] = [];
    let i = 0;
    while (i < allLines.length) {
        const line = allLines[i]!;
        if (HAS_INLINE_BLANK_RE.test(line)) break;
        instLines.push(line);
        i++;
    }
    const summaryText = allLines.slice(i).join("\n");
    const items = parseInlineSummaryBlanks(summaryText);
    const inst = instLines[0] ?? "Complete the summary below.";
    const subLines: string[] = [];
    let title = "";
    for (const line of instLines.slice(1)) {
        if (/^write your answers/i.test(line) || /^choose/i.test(line)) {
            subLines.push(line);
        } else {
            title = line;
        }
    }
    return {
        type: "summary",
        instruction: inst,
        instructionSub:
            subLines.join("\n") ||
            "Choose words from the passage for each answer.",
        title,
        items,
    };
}

function parseSummaryFromList(body: string): ReadingQuestionBlock {
    const lines = body.split("\n").map((l) => l.trim());

    const options: Array<{ letter: string; text: string }> = [];
    let contentEnd = lines.length;
    while (contentEnd > 0) {
        const line = lines[contentEnd - 1]!;
        if (!line) {
            contentEnd--;
            continue;
        }
        const m = line.match(/^([A-J])\s+(.+)$/i);
        if (!m) break;
        options.unshift({ letter: m[1]!.toUpperCase(), text: m[2]!.trim() });
        contentEnd--;
    }

    const contentLines = lines.slice(0, contentEnd).filter(Boolean);
    const instLines: string[] = [];
    let i = 0;
    while (i < contentLines.length) {
        const line = contentLines[i]!;
        if (/\d{1,2}\s*(?:…+|\.{2,})/.test(line)) break;
        if (
            /^(complete|choose|write|do the following)/i.test(line) ||
            /^write your answers in boxes/i.test(line) ||
            /^write the correct letter/i.test(line)
        ) {
            instLines.push(line);
            i++;
            continue;
        }
        break;
    }

    let title: string | undefined;
    if (i < contentLines.length) {
        const candidate = contentLines[i]!;
        if (!/\d{1,2}\s*(?:…+|\.{2,})/.test(candidate)) {
            title = candidate;
            i++;
        }
    }

    const summaryText = contentLines.slice(i).join("\n");
    const items = parseInlineSummaryBlanks(summaryText);

    const optIdx = body.search(/List of/i);
    if (options.length === 0 && optIdx >= 0) {
        const afterList = body.slice(optIdx);
        const itemStart = afterList.search(/^\d+\s/m);
        const listPart =
            itemStart >= 0 ? afterList.slice(0, itemStart) : afterList;
        for (const line of listPart.split("\n")) {
            const m = line.match(/^([A-J])\s+(.+)$/i);
            if (m) options.push({ letter: m[1]!.toUpperCase(), text: m[2]!.trim() });
        }
    }

    return {
        type: "summaryFromList",
        instruction:
            instLines
                .filter((l) => !/^write your answers in boxes/i.test(l))
                .join("\n\n") || "Complete the summary below.",
        title,
        options,
        items,
    };
}

function parseInlineSummaryBlanks(
    text: string,
): Array<{ qNum: number; prefix: string; suffix?: string }> {
    const items: Array<{ qNum: number; prefix: string; suffix?: string }> = [];
    const paragraphs = text.split(/\n+/).map((p) => p.trim()).filter(Boolean);
    for (const paragraph of paragraphs) {
        const re = INLINE_BLANK_RE;
        const matches = [...paragraph.matchAll(re)];
        for (let mi = 0; mi < matches.length; mi++) {
            const m = matches[mi]!;
            const qNum = Number(m[1]);
            let prefix =
                mi === 0 ? paragraph.slice(0, m.index!) : "";
            prefix = prefix.trimEnd();
            if (prefix && !prefix.endsWith(" ")) prefix += " ";

            const suffixStart = m.index! + m[0].length;
            const suffixEnd =
                mi + 1 < matches.length
                    ? matches[mi + 1]!.index!
                    : paragraph.length;
            let suffix = cleanSuffixAfterBlank(
                paragraph.slice(suffixStart, suffixEnd).replace(/^\n+/, " "),
            );
            if (suffix.startsWith(",")) suffix = suffix.replace(/^\s*,\s*/, ", ");

            items.push({
                qNum,
                prefix,
                suffix: suffix || undefined,
            });
        }
    }
    return items;
}

function parseSummaryItems(
    body: string,
): Array<{ qNum: number; prefix: string; suffix?: string }> {
    const items: Array<{ qNum: number; prefix: string; suffix?: string }> = [];
    for (const { qNum, text } of numberedItems(body)) {
        const parts = text.split(DOTS_RE);
        items.push({
            qNum,
            prefix: (parts[0] ?? "").trim() ? `${parts[0]!.trim()} ` : "",
            suffix: parts[1]?.trim() ? ` ${parts[1]!.trim()}` : undefined,
        });
    }
    return items;
}

function parseNotesOrSummary(body: string, type: "notes" | "summary"): ReadingQuestionBlock {
    const lines = instructionLines(body);
    const inst = lines[0] ?? `Complete the ${type} below.`;
    const sub =
        lines.slice(1).join(" ").trim() ||
        "Choose words from the passage for each answer.";
    const titleLine = lines.find(
        (l) =>
            l.length > 0 &&
            l.length < 80 &&
            !/choose|write your answers|complete the/i.test(l),
    );
    const items = parseSummaryItems(body);
    if (type === "notes") {
        return {
            type: "notes",
            instruction: inst,
            instructionSub: sub,
            title: titleLine ?? "",
            items: items.map((i) => ({
                qNum: i.qNum,
                prefix: i.prefix ? `● ${i.prefix}` : "● ",
                suffix: i.suffix,
            })),
        };
    }
    return {
        type: "summary",
        instruction: inst,
        instructionSub: sub,
        title: titleLine ?? "",
        items,
    };
}

function parseTableAsNotes(body: string): ReadingQuestionBlock {
    const lines = instructionLines(body);
    const inst = lines[0] ?? "Complete the table below.";
    const sub = lines.slice(1).join(" ").trim();
    const titleLine = lines.find((l) => /^[A-Z][A-Z\s]+$/.test(l));
    const items: Array<{ qNum: number; prefix: string; suffix?: string }> = [];
    const flat = body.replace(/\n+/g, " ");
    const re = /(\d+)\s+([^0-9]*?)(?=\s+\d+\s+|$)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(flat)) !== null) {
        const qNum = Number(m[1]);
        const chunk = m[2]!.trim();
        const dotParts = chunk.split(DOTS_RE);
        items.push({
            qNum,
            prefix: dotParts[0]?.trim() ? `${dotParts[0]!.trim()} ` : "",
            suffix: dotParts[1]?.trim() ? ` ${dotParts[1]!.trim()}` : undefined,
        });
    }
    if (items.length === 0) {
        return parseNotesOrSummary(body, "notes");
    }
    return {
        type: "notes",
        instruction: inst,
        instructionSub: sub,
        title: titleLine ?? "",
        items: items.map((i) => ({
            ...i,
            prefix: i.prefix ? `● ${i.prefix}` : "● ",
        })),
    };
}

function parseChooseTwo(
    body: string,
    start: number,
    end: number,
): ReadingQuestionBlock {
    const optStart = body.search(/(?:^|\n)[A-E]\s+\S/m);
    const header = optStart >= 0 ? body.slice(0, optStart).trim() : body.trim();
    const options: Array<{ letter: string; text: string }> = [];
    if (optStart >= 0) {
        for (const line of body.slice(optStart).split("\n")) {
            const m = line.match(/^([A-E])\s+(.+)$/);
            if (m) options.push({ letter: m[1]!, text: m[2]!.trim() });
        }
    }

    const headerLines = header.split("\n").map((l) => l.trim()).filter(Boolean);
    const instructionParts: string[] = [];
    let question = "";
    for (const line of headerLines) {
        if (/^which two/i.test(line)) {
            question = line;
        } else {
            instructionParts.push(line);
        }
    }
    if (!question && headerLines.length > 0) {
        question = headerLines[headerLines.length - 1]!;
        instructionParts.pop();
    }

    return {
        type: "chooseTwo",
        instruction:
            instructionParts.join("\n\n") || "Choose TWO letters, A-E.",
        question,
        options,
        qNums: [start, end],
    };
}

function parseMultipleChoice(
    body: string,
    start: number,
    end: number,
): ReadingQuestionBlock {
    const lines = instructionLines(body);
    const instruction =
        lines.filter((l) => !RULE_LINE_RE.test(l)).join("\n\n") ||
        "Choose the correct letter, A, B, C or D.";
    const qs: Array<{
        qNum: number;
        text: string;
        options: Array<{ letter: string; text: string }>;
    }> = [];
    for (const { qNum, text } of numberedItems(body)) {
        if (qNum < start || qNum > end) continue;
        if (/^on your answer sheet/i.test(text.trim())) continue;
        const optRe = /\b([A-D])\s+(.+?)(?=\s+[A-D]\s+|$)/g;
        const options: Array<{ letter: string; text: string }> = [];
        let om: RegExpExecArray | null;
        while ((om = optRe.exec(text)) !== null) {
            options.push({ letter: om[1]!, text: om[2]!.trim() });
        }
        const qText = text.replace(/\b[A-D]\s+.+$/g, "").trim();
        qs.push({
            qNum,
            text: qText || text,
            options:
                options.length > 0
                    ? options
                    : [
                          { letter: "A", text: "A" },
                          { letter: "B", text: "B" },
                          { letter: "C", text: "C" },
                          { letter: "D", text: "D" },
                      ],
        });
    }

    if (qs.length === 0 && start === end) {
        const optStart = body.search(/(?:^|\n)[A-D]\s+/m);
        if (optStart >= 0) {
            const options: Array<{ letter: string; text: string }> = [];
            for (const line of body.slice(optStart).split("\n")) {
                const m = line.match(/^([A-D])\s+(.+)$/);
                if (m) options.push({ letter: m[1]!, text: m[2]!.trim() });
            }
            const stemLines = body
                .slice(0, optStart)
                .split("\n")
                .map((l) => l.trim())
                .filter(Boolean);
            const stem =
                [...stemLines]
                    .reverse()
                    .find(
                        (l) =>
                            !/^(choose|write)/i.test(l) &&
                            !/write the correct letter/i.test(l),
                    ) ?? "";
            if (options.length > 0 && stem) {
                qs.push({ qNum: start, text: stem, options });
            }
        }
    }

    return { type: "multipleChoice", instruction, questions: qs };
}

function parseMatchEndings(body: string): ReadingQuestionBlock {
    const listIdx = body.search(/(?:^|\n)[A-G]\s+/m);
    const firstQ = body.search(/^\d+\s/m);
    const instEnd = firstQ >= 0 ? firstQ : listIdx >= 0 ? listIdx : body.length;
    const inst = body.slice(0, instEnd).trim();
    const itemsBlock =
        firstQ >= 0 && listIdx >= 0
            ? body.slice(firstQ, listIdx).trim()
            : firstQ >= 0
              ? body.slice(firstQ).trim()
              : "";
    const people: Array<{ letter: string; name: string }> = [];
    if (listIdx >= 0) {
        for (const line of body.slice(listIdx).split("\n")) {
            const m = line.match(/^([A-G])\s+(.+)$/);
            if (m) people.push({ letter: m[1]!, name: m[2]!.trim() });
        }
    }
    const instLines = instructionLines(inst).filter(
        (l) => !/^write your answers in boxes/i.test(l),
    );
    return {
        type: "matchPerson",
        instruction:
            instLines.join("\n\n") ||
            "Complete each sentence with the correct ending.",
        listLabel: "List of Endings",
        people,
        items: numberedItems(itemsBlock).map(({ qNum, text }) => ({
            qNum,
            text,
        })),
    };
}

function detectAndParse(
    body: string,
    start: number,
    end: number,
): ReadingQuestionBlock | null {
    const lower = body.toLowerCase();
    if (/yes\s+if\s+the\s+statement/i.test(body)) {
        return parseTfng(body, "yesNoNg");
    }
    if (/true\s+if\s+the\s+statement/i.test(body) || RULE_LINE_RE.test(body)) {
        return parseTfng(body);
    }
    if (/which (?:paragraph|section) contains/i.test(body)) {
        return parseParagraphMatch(body);
    }
    if (/match each statement/i.test(body) && /list of/i.test(body)) {
        return parseMatchPerson(body);
    }
    if (
        /complete the summary/i.test(body) &&
        (/list of words/i.test(body) ||
            /list of phrases/i.test(body) ||
            /from the list below/i.test(body) ||
            /\n[A-J]\s+\S/i.test(body))
    ) {
        return parseSummaryFromList(body);
    }
    if (/from the list below/i.test(body) || /list of headings/i.test(lower)) {
        if (/complete the summary/i.test(body)) return parseSummaryFromList(body);
        return parseParagraphMatch(body);
    }
    if (/complete each sentence with the correct ending/i.test(body)) {
        return parseMatchEndings(body);
    }
    if (
        /choose two letters/i.test(body) &&
        /(?:^|\n)[A-E]\s+\S/m.test(body)
    ) {
        return parseChooseTwo(body, start, end);
    }
    if (/choose the correct letter/i.test(body) && /\bA\s+.+\bB\s+/i.test(body)) {
        return parseMultipleChoice(body, start, end);
    }
    if (/complete the table/i.test(body)) {
        return parseTableAsNotes(body);
    }
    if (/complete the summary/i.test(body)) {
        if (hasStructuredCompletionBullets(body)) {
            const parsed = parseStructuredCompletionFromBody(body);
            if (parsed?.sections.some((s) => s.nodes.length > 0)) {
                return {
                    type: "summary",
                    instruction: parsed.instruction,
                    instructionSub: parsed.instructionSub,
                    title: parsed.title,
                    sections: parsed.sections,
                };
            }
        }
        if (HAS_INLINE_BLANK_RE.test(body)) {
            return parseFlowingSummary(body);
        }
        return parseNotesOrSummary(body, "summary");
    }
    if (/complete the notes/i.test(body)) {
        const parsed = parseStructuredCompletionFromBody(body);
        if (parsed?.sections.some((s) => s.nodes.length > 0)) {
            return {
                type: "notes",
                instruction: parsed.instruction,
                instructionSub: parsed.instructionSub,
                title: parsed.title,
                sections: parsed.sections,
            };
        }
        return parseNotesOrSummary(body, "notes");
    }
    if (
        /complete the sentences/i.test(body) ||
        /label the diagram/i.test(body) ||
        DOTS_RE.test(body)
    ) {
        return parseSentenceCompletion(body, start, end);
    }
    if (numberedItems(body).length > 0) {
        return parseSentenceCompletion(body, start, end);
    }
    return null;
}

function buildPartBlocks(questionsText: string): ReadingQuestionBlock[] {
    const sections = splitSections(questionsText);
    const blocks: ReadingQuestionBlock[] = [];
    for (const { start, end, body } of sections) {
        const block = detectAndParse(body, start, end);
        if (block) blocks.push(block);
    }
    return blocks;
}

export function buildReadingContentFromPassageData(
    test: ReadingTestWithPassages,
): ReadingContentMap {
    const passages: ReadingContentMap["passages"] = test.passages.map((p) => ({
        part: p.part as 1 | 2 | 3,
        title: p.title,
        content: stripPassageQuestionsTail(p.content),
    }));

    const parts: ReadingContentMap["parts"] = {
        1: { blocks: [] },
        2: { blocks: [] },
        3: { blocks: [] },
    };
    for (const passage of test.passages) {
        const qText = getQuestionsSource(passage);
        if (!qText) continue;
        const part = passage.part as 1 | 2 | 3;
        parts[part].blocks.push(...buildPartBlocks(qText));
    }

    return { passages, parts };
}

export function buildReadingContentForTest(
    setId: string,
    testId: string,
    getTest: (setId: string, testId: string) => ReadingTestWithPassages | undefined,
): ReadingContentMap | null {
    const test = getTest(setId, testId);
    if (!test) return null;
    return buildReadingContentFromPassageData(test);
}

/** Upgrade flat notes blocks using structured bullets from question text. */
export function enhanceReadingNotesSections(
    content: ReadingContentMap,
    test: ReadingTestWithPassages,
): ReadingContentMap {
    const parts = { ...content.parts };
    for (const part of [1, 2, 3] as const) {
        const passage = test.passages.find((p) => p.part === part);
        if (!passage) continue;
        const parseSource = passage.questionsText?.trim()
            ? passage.questionsText
            : passage.content;
        const partKey = part;
        parts[partKey] = {
            blocks: parts[part].blocks.map((block) => {
                if (block.type !== "notes" || block.sections?.length) {
                    return block;
                }
                const parsed = parseNotesFromPassageContent(parseSource);
                if (!parsed?.sections.length) return block;
                return {
                    ...block,
                    title: block.title || parsed.title,
                    instruction: block.instruction || parsed.instruction,
                    instructionSub:
                        block.instructionSub || parsed.instructionSub,
                    sections: parsed.sections,
                    items: undefined,
                };
            }),
        };
    }
    return { ...content, parts };
}
