/** YouPass-style: `Questions 1 - 7 :` (spaces around dash, space before colon). */
export function formatIeltsQuestionRange(start: number, end: number): string {
    if (start === end) return `Questions ${start} :`;
    return `Questions ${start} - ${end} :`;
}
