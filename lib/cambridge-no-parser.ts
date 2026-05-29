/** Cambridge 11–19: no heuristic notes/summary parsers (hand-structured content only). */
export function isCambridgeNoParserRange(setId: string): boolean {
    const m = /^cambridge-(\d+)$/.exec(setId);
    if (!m) return false;
    const book = Number(m[1]);
    return book >= 11 && book <= 19;
}
