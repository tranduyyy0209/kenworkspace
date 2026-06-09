import type { ReactNode } from "react";
import { createElement, Fragment } from "react";

/** Cambridge / YouPass instruction keywords — longest match first (case-insensitive). */
const HIGHLIGHT_PHRASES = [
    "ONE WORD AND/OR A NUMBER",
    "NO MORE THAN TWO WORDS AND/OR A NUMBER",
    "NO MORE THAN THREE WORDS",
    "NO MORE THAN TWO WORDS",
    "ONE WORD ONLY",
    "NOT GIVEN",
    "Do the following statements agree with the information",
    "agrees with the information",
    "contradicts the information",
    "no information on this",
    "Which section contains the following information",
    "Which section contains",
    "following information",
    "You may use any letter more than once",
    "from the passage for each answer",
    "from the recording for each answer",
    "answer sheet",
    "Choose the correct letter",
    "Choose TWO letters",
    "Choose FOUR statements",
    "Complete the notes below",
    "Complete the summary below",
    "Complete the table below",
    "Complete the sentences below",
    "Look at the following statements",
    "list of people below",
    "list of headings below",
    "Match each statement",
    "In boxes",
    "Write",
    "NB",
].sort((a, b) => b.length - a.length);

const HIGHLIGHT_PATTERNS: RegExp[] = [
    new RegExp(
        `(${HIGHLIGHT_PHRASES.map((p) => p.replace(/\s+/g, "\\s+")).join("|")})`,
        "gi",
    ),
    /\b(TRUE|FALSE|YES|NO)\b/g,
    /\b(Reading Passage \d+|Passage \d+)\b/gi,
    /\(([0-9]+[-–][0-9]+)\)/g,
    /\b([A-Z]\s*[-–]\s*[A-Z])\b/g,
    /\b([A-Z],\s*[A-Z],?\s*or\s*[A-Z])\b/gi,
    /\b([A-Z]\s+or\s+[A-Z])\b/g,
];

export type InstructionHighlightPart = {
    text: string;
    highlight: boolean;
};

function mergeParts(parts: InstructionHighlightPart[]): InstructionHighlightPart[] {
    if (parts.length <= 1) return parts;
    const merged: InstructionHighlightPart[] = [];
    for (const part of parts) {
        const prev = merged[merged.length - 1];
        if (prev && prev.highlight === part.highlight) {
            prev.text += part.text;
        } else {
            merged.push({ ...part });
        }
    }
    return merged;
}

/** Split instruction text into plain vs highlighted spans. */
export function splitInstructionHighlights(text: string): InstructionHighlightPart[] {
    if (!text) return [];

    let parts: InstructionHighlightPart[] = [{ text, highlight: false }];

    for (const re of HIGHLIGHT_PATTERNS) {
        const next: InstructionHighlightPart[] = [];
        for (const part of parts) {
            if (part.highlight) {
                next.push(part);
                continue;
            }
            const source = part.text;
            re.lastIndex = 0;
            let lastIndex = 0;
            let m: RegExpExecArray | null;
            let matched = false;
            while ((m = re.exec(source)) !== null) {
                matched = true;
                if (m.index > lastIndex) {
                    next.push({
                        text: source.slice(lastIndex, m.index),
                        highlight: false,
                    });
                }
                next.push({ text: m[1] ?? m[0], highlight: true });
                lastIndex = re.lastIndex;
            }
            if (!matched) {
                next.push(part);
            } else if (lastIndex < source.length) {
                next.push({ text: source.slice(lastIndex), highlight: false });
            }
        }
        parts = mergeParts(next);
    }

    return parts.filter((p) => p.text.length > 0);
}

/** Render instruction line with bold/highlight spans for Cambridge keywords. */
export function renderInstructionHighlights(text: string): ReactNode {
    const parts = splitInstructionHighlights(text);
    if (parts.length === 0) return text;
    if (parts.length === 1 && !parts[0]!.highlight) return text;

    return createElement(
        Fragment,
        null,
        ...parts.map((p, i) =>
            p.highlight
                ? createElement(
                      "strong",
                      {
                          key: i,
                          className: "ielts-qblock-highlight",
                      },
                      p.text,
                  )
                : p.text,
        ),
    );
}
