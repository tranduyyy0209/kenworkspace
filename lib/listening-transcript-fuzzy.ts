/** Fuzzy text helpers for transcript ↔ Whisper alignment (no extra deps). */

export function normalizeAlignText(text: string): string {
    return text
        .toLowerCase()
        .replace(/&nbsp;/gi, " ")
        .replace(/&[a-z]+;/gi, " ")
        .replace(/[^a-z0-9\s£]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

export function levenshteinDistance(a: string, b: string): number {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;

    const rows = a.length + 1;
    const cols = b.length + 1;
    const dp = new Array<number>(cols);
    for (let j = 0; j < cols; j++) dp[j] = j;

    for (let i = 1; i < rows; i++) {
        let prev = dp[0]!;
        dp[0] = i;
        for (let j = 1; j < cols; j++) {
            const tmp = dp[j]!;
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            dp[j] = Math.min(
                dp[j]! + 1,
                dp[j - 1]! + 1,
                prev + cost,
            );
            prev = tmp;
        }
    }
    return dp[cols - 1]!;
}

export function similarityRatio(a: string, b: string): number {
    const na = normalizeAlignText(a);
    const nb = normalizeAlignText(b);
    if (!na || !nb) return 0;
    if (na === nb) return 1;
    if (na.includes(nb) || nb.includes(na)) {
        return Math.min(na.length, nb.length) / Math.max(na.length, nb.length);
    }
    const dist = levenshteinDistance(na, nb);
    return 1 - dist / Math.max(na.length, nb.length);
}

export type FuzzyMatch = {
    pos: number;
    endPos: number;
    score: number;
};

/**
 * Find `needle` in normalized `haystack` at/after `searchFrom`.
 * Uses exact match, prefix shrink, then word-window Levenshtein.
 */
export function fuzzyFindInNormText(
    haystack: string,
    needle: string,
    searchFrom = 0,
    minSimilarity = 0.68,
): FuzzyMatch | null {
    const n = normalizeAlignText(needle);
    const h = haystack;
    if (!n || n.length < 2) return null;

    let pos = h.indexOf(n, searchFrom);
    if (pos >= 0) {
        return { pos, endPos: pos + n.length, score: 1 };
    }

    for (let len = Math.min(n.length, 28); len >= 4; len -= 2) {
        const sub = n.slice(0, len);
        pos = h.indexOf(sub, searchFrom);
        if (pos >= 0) {
            const endPos = Math.min(h.length, pos + n.length);
            const score = similarityRatio(n, h.slice(pos, endPos));
            if (score >= minSimilarity) {
                return { pos, endPos, score };
            }
        }
    }

    const nWords = n.split(" ").filter(Boolean);
    if (nWords.length >= 1) {
        const head = nWords.slice(0, Math.min(4, nWords.length)).join(" ");
        if (head.length >= 3) {
            pos = h.indexOf(head, searchFrom);
            if (pos >= 0) {
                const endPos = Math.min(h.length, pos + n.length);
                const score = similarityRatio(n, h.slice(pos, endPos));
                if (score >= minSimilarity) {
                    return { pos, endPos, score };
                }
            }
        }

        const hTail = h.slice(searchFrom);
        const hWords = hTail.split(" ").filter(Boolean);
        for (let win = Math.min(nWords.length + 1, 8); win >= 2; win--) {
            for (let i = 0; i <= hWords.length - win; i++) {
                const window = hWords.slice(i, i + win).join(" ");
                const score = similarityRatio(n, window);
                if (score < minSimilarity) continue;
                const windowPos = h.indexOf(window, searchFrom);
                if (windowPos >= 0) {
                    return {
                        pos: windowPos,
                        endPos: windowPos + window.length,
                        score,
                    };
                }
            }
        }
    }

    return null;
}
