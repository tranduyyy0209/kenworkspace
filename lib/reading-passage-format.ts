/**
 * Display formatting for IELTS reading passages (plain text + whitespace-pre-line).
 * Merges lone paragraph labels onto the same line as the paragraph body.
 */
export function formatReadingPassageContent(content: string): string {
    return content
        .replace(/^([A-Z])\n\n+/g, "$1. ")
        .replace(/\n\n([A-Z])\n\n+/g, "\n\n$1. ")
        .replace(/\n\n([A-Z])\n(?!\n)/g, "\n\n$1. ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

/** Split formatted passage into paragraph blocks for layout. */
export function splitReadingPassageParagraphs(content: string): string[] {
    return content
        .split(/\n\n+/)
        .map((p) => p.trim())
        .filter((p) => p.length > 0);
}

export type SummaryBlankItem = {
    qNum: number;
    prefix: string;
    suffix?: string;
};

/** Group summary blanks into paragraphs (empty prefix continues previous paragraph). */
export function groupSummaryBlankParagraphs(
    items: SummaryBlankItem[],
): SummaryBlankItem[][] {
    const groups: SummaryBlankItem[][] = [];
    let current: SummaryBlankItem[] = [];
    for (const item of items) {
        const isContinuation = !item.prefix.trim();
        if (isContinuation && current.length > 0) {
            current.push(item);
        } else {
            if (current.length > 0) groups.push(current);
            current = [item];
        }
    }
    if (current.length > 0) groups.push(current);
    return groups;
}
