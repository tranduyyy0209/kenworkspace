/**
 * Display formatting for IELTS reading passages (plain text + whitespace-pre-line).
 * Merges lone paragraph labels onto the same line as the paragraph body.
 */
export function formatReadingPassageContent(content: string): string {
    return content
        .replace(/\n\n([A-Z])\n\n+/g, "\n\n$1. ")
        .replace(/\n{3,}/g, "\n\n");
}
