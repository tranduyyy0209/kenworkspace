import type { InlinePart, NotesNode, NotesSection } from "@/lib/listening-notes-schema";
import {
    consolidateInlineBlankSuffixes,
    normalizeInlineParts,
} from "@/lib/listening-notes-schema";

export type ParsedReadingNotes = {
    instruction: string;
    instructionSub: string;
    title: string;
    sections: NotesSection[];
};

const INLINE_BLANK_IN_TEXT_RE = /(\d{1,2})\s*(?:…+\.*|\.{2,}|_+)/g;
const BRACKET_BLANK_IN_TEXT_RE = /\[(\d{1,2})\]/g;

function hasInlineBlank(line: string): boolean {
    return (
        /(\d{1,2})\s*(?:…+\.*|\.{2,}|_+)/.test(line) || BRACKET_BLANK_IN_TEXT_RE.test(line)
    );
}

export function parseBracketAndEllipsisParts(text: string): InlinePart[] {
    const parts: InlinePart[] = [];
    const combinedRe = /(\d{1,2})\s*(?:…+\.*|\.{2,}|_+)|\[(\d{1,2})\]/g;
    let last = 0;
    let found = false;
    for (const match of text.matchAll(combinedRe)) {
        found = true;
        const idx = match.index ?? 0;
        if (idx > last) {
            parts.push({ type: "text", text: text.slice(last, idx) });
        }
        const qNum = Number(match[1] ?? match[2]);
        parts.push({ type: "blank", qNum });
        last = idx + match[0].length;
    }
    if (!found) {
        parts.push({ type: "text", text });
        return parts;
    }
    if (last < text.length) {
        parts.push({
            type: "text",
            text: cleanSuffixAfterBlank(text.slice(last).replace(/^\n+/, " ")),
        });
    }
    return normalizeInlineParts(parts);
}

function parseInlineParts(line: string): InlinePart[] {
    const text = line.replace(/^(?:●|•)\s*/, "").trim();
    if (BRACKET_BLANK_IN_TEXT_RE.test(text)) {
        return parseBracketAndEllipsisParts(text);
    }
    const parts: InlinePart[] = [];
    const blankRe = INLINE_BLANK_IN_TEXT_RE;
    let last = 0;
    let found = false;
    for (const match of text.matchAll(blankRe)) {
        found = true;
        const idx = match.index ?? 0;
        if (idx > last) {
            parts.push({ type: "text", text: text.slice(last, idx) });
        }
        parts.push({ type: "blank", qNum: Number(match[1]) });
        last = idx + match[0].length;
    }
    if (!found) {
        const loose = text.match(/^(.*?)(\d+)\s*$/);
        if (loose) {
            const before = loose[1]!.trimEnd();
            if (before) parts.push({ type: "text", text: before + " " });
            parts.push({ type: "blank", qNum: Number(loose[2]) });
            return parts;
        }
        parts.push({ type: "text", text });
        return parts;
    }
    if (last < text.length) {
        parts.push({
            type: "text",
            text: cleanSuffixAfterBlank(text.slice(last).replace(/^\n+/, " ")),
        });
    }
    return normalizeInlineParts(parts);
}

function parseBulletParts(line: string): InlinePart[] {
    return parseInlineParts(line);
}

function isSubsectionTitle(line: string): boolean {
    return /:\s*$/.test(line.trim()) && !hasInlineBlank(line);
}

export function cleanSuffixAfterBlank(text: string): string {
    let t = text;
    if (/^\s*\.+\s*\.\s*$/.test(t)) return ".";
    if (/^\s*\.+\s*$/.test(t) && !/[a-z]/i.test(t)) return ".";
    t = t.replace(/^\s*(?:\.{2,}\s*)*\.(?=\s+[A-Z])/i, ".");
    t = t.replace(/^\s*\.+\s+(?=and\s)/i, " ");
    t = t.replace(/^\s*\.+\s+(?=[a-z(])/, " ");
    if (/^\s*\.+\s*$/.test(t)) return ".";
    return t.startsWith(" ") || t.startsWith(".") ? t : ` ${t}`;
}

/** Cambridge summary/notes with ● bullets and optional subsection titles. */
export function hasStructuredCompletionBullets(body: string): boolean {
    return /(?:^|\n)\s*(?:●|•|-)\s+/m.test(body);
}

/** Parse a single question-section body (notes or summary with bullets). */
export function parseStructuredCompletionFromBody(
    body: string,
): ParsedReadingNotes | null {
    const lines = body
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l.length > 0);

    let i = 0;
    let instruction = "Complete the notes below.";
    let instructionSub =
        "Choose ONE WORD AND/OR A NUMBER from the passage for each answer.";

    if (/complete the (?:notes|table|summary)/i.test(lines[0] ?? "")) {
        instruction = lines[0]!;
        i = 1;
    }
    const subLines: string[] = [];
    while (
        i < lines.length &&
        /^(choose|write your answers?|write the correct)/i.test(lines[i]!)
    ) {
        subLines.push(lines[i]!);
        i++;
    }
    if (subLines.length > 0) {
        instructionSub = subLines.join("\n");
    }

    // If the candidate title contains inline blanks or bullet chars, it's a
    // compact/collapsed table dump (not a heading) — skip it silently.
    let title = "";
    if (i < lines.length) {
        const candidate = lines[i]!;
        if (!hasInlineBlank(candidate) && !/[●•]/.test(candidate)) {
            title = candidate;
        }
        i++;
    }

    const sections: NotesSection[] = [];
    const isBullet = (l: string) => /^(?:●|•|-)/.test(l);
    const bulletNode = (line: string): NotesNode => ({
        type: "bullet",
        level: /^-/.test(line) ? 1 : 0,
        parts: parseBulletParts(
            line.replace(/^-\s+/, "● ").replace(/^•\s+/, "● "),
        ),
    });
    const paragraphNode = (line: string): NotesNode => ({
        type: "paragraph",
        parts: parseInlineParts(line),
    });

    let current: NotesSection | null = null;
    const flushSection = () => {
        if (!current) return;
        if (current.nodes.length > 0 || current.sectionTitle) {
            sections.push({
                ...current,
                nodes: consolidateInlineBlankSuffixes(current.nodes),
            });
        }
        current = null;
    };

    while (i < lines.length) {
        const line = lines[i]!;
        if (isBullet(line)) {
            if (!current) {
                current = { bulletStyle: "hyphen-plus", nodes: [] };
            }
            while (i < lines.length && isBullet(lines[i]!)) {
                current.nodes.push(bulletNode(lines[i]!));
                i++;
            }
            continue;
        }
        if (isSubsectionTitle(line)) {
            flushSection();
            current = {
                sectionTitle: line,
                bulletStyle: "hyphen-plus",
                nodes: [],
            };
            i++;
            continue;
        }
        if (hasInlineBlank(line)) {
            if (!current) {
                current = { bulletStyle: "hyphen-plus", nodes: [] };
            }
            current.nodes.push(paragraphNode(line));
            i++;
            continue;
        }
        flushSection();
        current = {
            sectionTitle: line,
            bulletStyle: "hyphen-plus",
            nodes: [],
        };
        i++;
    }
    flushSection();

    if (sections.length === 0) return null;
    return {
        instruction,
        instructionSub,
        title,
        sections: sections.map((s) => ({
            ...s,
            nodes: consolidateInlineBlankSuffixes(s.nodes),
        })),
    };
}

/** Parse "Complete the notes" section embedded in Cambridge passage HTML/text. */
export function parseNotesFromPassageContent(
    passageContent: string,
): ParsedReadingNotes | null {
    const chunks = [
        ...passageContent.matchAll(
            /Questions\s+(\d+)-(\d+)\s+([\s\S]*?)(?=Questions\s+\d+-\d+|$)/gi,
        ),
    ];
    const notesChunk = chunks.find((c) =>
        /complete the (?:notes|table) belo[wu]/i.test(c[3] ?? ""),
    );
    if (!notesChunk) return null;

    return parseStructuredCompletionFromBody((notesChunk[3] ?? "").trim());
}

export function parseTrueFalseFromPassageContent(
    passageContent: string,
): {
    instruction: string;
    questions: Array<{ qNum: number; text: string }>;
} | null {
    const chunks = [
        ...passageContent.matchAll(
            /Questions\s+(\d+)-(\d+)\s+([\s\S]*?)(?=Questions\s+\d+-\d+|$)/gi,
        ),
    ];
    const tfChunk = chunks.find(
        (c) =>
            /do the following statements agree/i.test(c[3] ?? "") &&
            !/complete the notes/i.test(c[3] ?? ""),
    );
    if (!tfChunk) return null;

    const body = (tfChunk[3] ?? "").trim();
    const lines = body.split("\n").map((l) => l.trim());
    const instructionLines: string[] = [];
    const questions: Array<{ qNum: number; text: string }> = [];
    let inQuestions = false;

    for (const line of lines) {
        if (!line) continue;
        const qMatch = line.match(/^(\d+)\s+(.+)$/);
        if (qMatch) {
            inQuestions = true;
            questions.push({
                qNum: Number(qMatch[1]),
                text: qMatch[2]!.trim(),
            });
            continue;
        }
        if (!inQuestions) {
            instructionLines.push(line);
        }
    }

    if (questions.length === 0) return null;
    return {
        instruction: instructionLines.join("\n\n"),
        questions,
    };
}

/** Fallback when engnovate merged notes into a trueFalseNg instruction string. */
export function parseMangledNotesInstruction(
    instruction: string,
): ParsedReadingNotes | null {
    const idx = instruction.search(/complete the notes below/i);
    if (idx < 0) return null;

    const tail = instruction.slice(idx).trim();
    const chooseIdx = tail.search(
        /choose\s+one\s+word|choose\s+no\s+more\s+than/i,
    );
    let instructionSub =
        "Choose ONE WORD AND/OR A NUMBER from the passage for each answer.";
    if (chooseIdx >= 0) {
        const subMatch = tail
            .slice(chooseIdx)
            .match(/^[^.]+(?:\.[^A-Z]*)?/i);
        if (subMatch) instructionSub = subMatch[0]!.trim();
    }

    const sectionRe =
        /\b(Appearance|Movement|Feeding|Breathing|History|Benefits|Problems|Method|Results|[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s*[–-]\s*/g;
    const hits = [...tail.matchAll(sectionRe)];
    if (hits.length === 0) return null;

    const sections: NotesSection[] = [];
    for (let s = 0; s < hits.length; s++) {
        const hit = hits[s]!;
        const title = hit[1]!.trim();
        const start = (hit.index ?? 0) + hit[0].length;
        const end =
            s + 1 < hits.length ? (hits[s + 1]!.index ?? tail.length) : tail.length;
        let chunk = tail.slice(start, end).trim();
        chunk = chunk.replace(/\s+/g, " ");

        const bullets = chunk.split(/\s+[–-]\s+(?=[a-z])/).filter(Boolean);
        const nodes: NotesNode[] = bullets.map((bulletText) => {
            const t = bulletText.trim();
            const parts: InlinePart[] = [];
            const blankRe = /\b(\d+)\b/g;
            let m: RegExpExecArray | null;
            const matches: Array<{ qNum: number; index: number; len: number }> =
                [];
            while ((m = blankRe.exec(t)) !== null) {
                const n = Number(m[1]);
                if (n >= 1 && n <= 40) {
                    matches.push({
                        qNum: n,
                        index: m.index,
                        len: m[0].length,
                    });
                }
            }
            if (matches.length === 1) {
                const b = matches[0]!;
                if (b.index > 0) {
                    parts.push({ type: "text", text: t.slice(0, b.index) });
                }
                parts.push({ type: "blank", qNum: b.qNum });
                if (b.index + b.len < t.length) {
                    parts.push({ type: "text", text: t.slice(b.index + b.len) });
                }
            } else {
                parts.push({ type: "text", text: t });
            }
            return { type: "bullet" as const, level: 0, parts };
        });

        sections.push({
            sectionTitle: title,
            bulletStyle: "hyphen-plus",
            nodes: consolidateInlineBlankSuffixes(nodes),
        });
    }

    return {
        instruction: "Complete the notes below.",
        instructionSub,
        title: "",
        sections,
    };
}
