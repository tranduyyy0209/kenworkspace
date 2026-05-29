import type { Part1CellPart } from "./listening-part-content";
export type InlinePart = {
    type: "text";
    text: string;
    boldLabel?: boolean;
} | {
    type: "blank";
    qNum: number;
};
export type NotesNode = {
    type: "title";
    text: string;
} | {
    type: "paragraph";
    parts: InlinePart[];
} | {
    type: "bullet";
    level: number;
    parts: InlinePart[];
} | {
    type: "row";
    parts: InlinePart[];
};
export type NotesSection = {
    sectionTitle?: string;
    bulletStyle?: NotesBulletStyle;
    nodes: NotesNode[];
};
function trimLine(s: string): string {
    return s.trim();
}
export type NotesBulletStyle = "default" | "hyphen-plus" | "hyphen-circle";

/** Dòng bullet: default (• / –) hoặc Cambridge carers notes (- / +). */
function getBulletLevel(
    line: string,
    keepDashBullet: boolean,
    bulletStyle: NotesBulletStyle,
): number | null {
    const t = line.trimStart();
    if (bulletStyle === "hyphen-plus") {
        if (/^\+/.test(t)) return 1;
        if (/^-\s/.test(t)) return 0;
        return null;
    }
    if (keepDashBullet && /^(?:\u2013|-)\s/.test(t))
        return 1;
    if (/^(●|•)\s/.test(t) || /^\s*(●|•)\s/.test(line))
        return 0;
    return null;
}
function splitLabelAndTail(line: string): [
    string,
    string
] | null {
    const t = line.trim();
    const match = t.match(/^(.+?):\s*(.*)$/);
    if (!match)
        return null;
    const [, beforeColon, afterColon] = match;
    const labelPart = beforeColon.trim();
    if (labelPart.length === 0 || labelPart.length > 50)
        return null;
    if (/[.!?]/.test(labelPart))
        return null;
    return [labelPart + ":", afterColon.trim() ? " " + afterColon.trim() : ""];
}
function tryAppendInlineSuffixAfterBlank(
    parts: InlinePart[],
    stream: Array<
        | { kind: "text"; line: string }
        | { kind: "blank"; qNum: number }
    >,
    i: number,
    keepDashBullet: boolean,
    bulletStyle: NotesBulletStyle,
): number {
    if (!parts.some((p) => p.type === "blank")) return i;
    const next = stream[i];
    if (!next || next.kind !== "text") return i;
    const nextTrimmed = trimLine(next.line);
    if (
        !nextTrimmed ||
        getBulletLevel(next.line, keepDashBullet, bulletStyle) !== null ||
        splitLabelAndTail(nextTrimmed) ||
        !shouldMergeSuffixAfterBlank(
            parts.slice(0, -1),
            next.line,
        )
    ) {
        return i;
    }
    parts.push({ type: "text", text: " " + next.line.trim() });
    return i + 1;
}
/** Strip \\n around blanks so trailing text stays on the same line (Cam 11–19 scrape). */
export function normalizeCellPartsInline(
    content: Part1CellPart[],
): Part1CellPart[] {
    if (!content?.length) return [];
    return content.map((part, idx) => {
        if (!("text" in part)) return part;
        let text = part.text;
        if (idx > 0 && "blank" in content[idx - 1]!) {
            text = text.replace(/^\n+/, " ");
        }
        if (idx + 1 < content.length && "blank" in content[idx + 1]!) {
            text = text.replace(/\n+$/, " ");
        }
        return { text };
    });
}

/** Suffix text on the next row that should stay inline after a blank (not a new field/bullet). */
function isLikelyOrphanSuffix(text: string): boolean {
    const t = text.trim();
    if (!t) return false;
    if (/^(●|•|–|-)\s/.test(t)) return false;
    if (/^[A-Z][A-Z0-9\s'-]{2,}$/.test(t)) return false;
    if (/^[A-Z][a-zA-Z0-9\s()-]+:\s*$/.test(t) && t.length <= 45) return false;
    if (/^Trip\s+(One|Two|Three)\b/i.test(t)) return false;
    if (
        /^[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}\s*$/.test(t) &&
        !/[.!?]/.test(t) &&
        t.split(/\s+/).length <= 3
    ) {
        return false;
    }
    if (/^[a-z("'/(]/.test(t)) return true;
    if (/^[.,;:]\s*[a-z]/i.test(t)) return true;
    if (
        /^(or|and|to|of|in|at|for|with|where|when|while|that|which|who|was|were|is|are|a|an|the)\s/i.test(
            t,
        )
    ) {
        return true;
    }
    return false;
}

function shouldMergeSuffixAfterBlank(
    partsBeforeBlank: InlinePart[],
    suffixText: string,
): boolean {
    if (!isLikelyOrphanSuffix(suffixText)) return false;
    const suffix = suffixText.trim();
    if (
        /^(or|and|to|of|in|at|for|with|where|when|a|an|the)\s/i.test(suffix)
    ) {
        return true;
    }
    const beforeBlank = partsBeforeBlank
        .filter((p): p is { type: "text"; text: string } => p.type === "text")
        .map((p) => p.text)
        .join("");
    const trimmedBefore = beforeBlank.trimEnd();
    if (/,\s*$/.test(beforeBlank)) return true;
    if (
        /\b(the|a|an|as|in|to|for|with|of|at|from|by|such|into|onto|upon|like)\s*$/i.test(
            trimmedBefore,
        )
    ) {
        return true;
    }
    if (/^[a-z("'/(]/.test(suffix) && suffix.length <= 30) return true;
    return false;
}

export function normalizeInlineParts(parts: InlinePart[]): InlinePart[] {
    return parts.map((p, idx) => {
        if (p.type !== "text") return p;
        let text = p.text;
        if (idx > 0 && parts[idx - 1]?.type === "blank") {
            text = text.replace(/^\n+/, " ");
        }
        if (idx + 1 < parts.length && parts[idx + 1]?.type === "blank") {
            text = text.replace(/\n+$/, " ");
        }
        return { ...p, text };
    });
}

/** Merge suffix rows that belong on the same line as the blank above. */
export function consolidateInlineBlankSuffixes(nodes: NotesNode[]): NotesNode[] {
    const out: NotesNode[] = [];
    let i = 0;
    while (i < nodes.length) {
        const node = nodes[i]!;
        if (node.type !== "bullet" && node.type !== "row") {
            out.push(node);
            i++;
            continue;
        }
        const parts = normalizeInlineParts([...node.parts]);
        const last = parts[parts.length - 1];
        if (last?.type === "blank" && i + 1 < nodes.length) {
            const next = nodes[i + 1]!;
            if (next.type === "bullet" || next.type === "row") {
            if (next.parts.some((p) => p.type === "blank")) {
                out.push({ ...node, parts });
                i++;
                continue;
            }
            const first = next.parts[0];
                if (
                    first?.type === "text" &&
                    shouldMergeSuffixAfterBlank(parts, first.text)
                ) {
                    const suffix = first.text.startsWith(" ")
                        ? first.text
                        : ` ${first.text.trimStart()}`;
                    parts.push({ type: "text", text: suffix });
                    const remaining = normalizeInlineParts(next.parts.slice(1));
                    out.push({ ...node, parts });
                    if (remaining.length > 0) {
                        out.push({ ...next, parts: remaining });
                    }
                    i += 2;
                    continue;
                }
            }
        }
        out.push({ ...node, parts });
        i++;
    }
    return out;
}

function toStream(
    content: Part1CellPart[],
    keepDashBullet: boolean,
    bulletChar: "•" | "●",
    bulletStyle: NotesBulletStyle,
): Array<{
    kind: "text";
    line: string;
} | {
    kind: "blank";
    qNum: number;
}> {
    const stream: Array<{
        kind: "text";
        line: string;
    } | {
        kind: "blank";
        qNum: number;
    }> = [];
    for (const part of normalizeCellPartsInline(content)) {
        if ("blank" in part) {
            stream.push({ kind: "blank", qNum: part.blank });
            continue;
        }
        let text = part.text;
        if (!keepDashBullet && bulletStyle !== "hyphen-plus") {
            text = text.replace(/(^|\n)–\s*/g, `$1${bulletChar} `);
        }
        const lines = text.split("\n");
        for (const line of lines) {
            stream.push({ kind: "text", line });
        }
    }
    return stream;
}
export function parseNotesSection(content: Part1CellPart[], options?: {
    sectionTitle?: string;
    bulletChar?: "•" | "●";
    keepDashBullet?: boolean;
    bulletStyle?: NotesBulletStyle;
}): NotesSection {
    const keepDashBullet = options?.keepDashBullet ?? false;
    const bulletChar = options?.bulletChar ?? "•";
    const bulletStyle = options?.bulletStyle ?? "default";
    const sectionTitle = options?.sectionTitle?.trim();
    const stream = toStream(content, keepDashBullet, bulletChar, bulletStyle);
    const nodes: NotesNode[] = [];
    let i = 0;
    while (i < stream.length) {
        const item = stream[i];
        if (item.kind === "blank") {
            const qNum = item.qNum;
            i++;
            const parts: InlinePart[] = [{ type: "blank", qNum }];
            while (i < stream.length) {
                const next = stream[i];
                if (next.kind === "blank") {
                    break;
                }
                if (next.kind !== "text") break;
                const trimmed = trimLine(next.line);
                if (!trimmed) {
                    i++;
                    continue;
                }
                if (getBulletLevel(next.line, keepDashBullet, bulletStyle) !== null) {
                    break;
                }
                const labelTail = splitLabelAndTail(trimmed);
                if (labelTail) {
                    if (parts.length === 1) {
                        const [labelText, sameLineTail] = labelTail;
                        parts.unshift({
                            type: "text",
                            text: labelText,
                            boldLabel: true,
                        });
                        if (sameLineTail) {
                            parts.push({ type: "text", text: sameLineTail });
                        }
                        i++;
                    }
                    break;
                }
                parts.push({
                    type: "text",
                    text: ` ${next.line.trimStart()}`,
                });
                i++;
                break;
            }
            const startsBullet =
                parts[0]?.type === "text" &&
                /^(?:●|•|\u2022)\s*$/.test(parts[0].text.trim());
            if (startsBullet || parts.some((p) => p.type === "blank")) {
                const bulletParts = startsBullet
                    ? parts
                    : [{ type: "text" as const, text: "• " }, ...parts];
                nodes.push({ type: "bullet", level: 0, parts: bulletParts });
            } else {
                nodes.push({ type: "row", parts });
            }
            continue;
        }
        const line = item.line;
        const trimmed = trimLine(line);
        if (!trimmed) {
            i++;
            continue;
        }
        const bulletLevel = getBulletLevel(line, keepDashBullet, bulletStyle);
        if (bulletLevel !== null) {
            const parts: InlinePart[] = [{ type: "text", text: line }];
            i++;
            const next1 = stream[i];
            if (i < stream.length && next1.kind === "blank") {
                parts.push({ type: "blank", qNum: next1.qNum });
                i++;
            }
            i = tryAppendInlineSuffixAfterBlank(
                parts,
                stream,
                i,
                keepDashBullet,
                bulletStyle,
            );
            nodes.push({ type: "bullet", level: bulletLevel, parts });
            continue;
        }
        const labelTail = splitLabelAndTail(trimmed);
        if (labelTail) {
            const [labelText, sameLineTail] = labelTail;
            const parts: InlinePart[] = [
                { type: "text", text: labelText, boldLabel: true },
            ];
            if (sameLineTail)
                parts.push({ type: "text", text: sameLineTail });
            i++;
            const next1 = stream[i];
            if (i < stream.length && next1.kind === "blank") {
                parts.push({ type: "blank", qNum: next1.qNum });
                i++;
            }
            i = tryAppendInlineSuffixAfterBlank(
                parts,
                stream,
                i,
                keepDashBullet,
                bulletStyle,
            );
            nodes.push({ type: "row", parts });
            continue;
        }
        const parts: InlinePart[] = [{ type: "text", text: line }];
        i++;
        const next1 = stream[i];
        if (i < stream.length && next1.kind === "blank") {
            parts.push({ type: "blank", qNum: next1.qNum });
            i++;
        }
        i = tryAppendInlineSuffixAfterBlank(
            parts,
            stream,
            i,
            keepDashBullet,
            bulletStyle,
        );
        const startsBullet = parts.some((p) => p.type === "blank");
        if (startsBullet) {
            nodes.push({
                type: "bullet",
                level: 0,
                parts: [{ type: "text", text: "• " }, ...parts],
            });
        } else {
            nodes.push({ type: "row", parts });
        }
    }
    return {
        sectionTitle: sectionTitle || undefined,
        bulletStyle: bulletStyle === "default" ? undefined : bulletStyle,
        nodes: consolidateInlineBlankSuffixes(nodes),
    };
}

/** Cam 11–19: same blank-attachment rules as parseNotesSection (linear was missing suffix merge). */
export function parseNotesSectionLinear(
    content: Part1CellPart[],
    options?: Parameters<typeof parseNotesSection>[1],
): NotesSection {
    return parseNotesSection(content, options);
}
