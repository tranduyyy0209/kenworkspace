import { normalizeAlignText, canonicalAlignToken, levenshteinDistance } from "./listening-transcript-fuzzy";

export type WordResult = {
    expected: string;
    given: string;
    status: "correct" | "wrong" | "missing";
};

/** Normalize a single token for dictation comparison. */
function normToken(t: string): string {
    return normalizeAlignText(t);
}

/** True if two tokens represent the same value (handles number/word equivalence). */
function tokensMatch(a: string, b: string): boolean {
    if (!a && !b) return true;
    if (!a || !b) return false;
    const na = normToken(a);
    const nb = normToken(b);
    if (na === nb) return true;
    const ca = canonicalAlignToken(na);
    const cb = canonicalAlignToken(nb);
    if (ca && cb && ca === cb) return true;
    // Allow minor typos (≥80% similarity) for longer words
    const maxLen = Math.max(na.length, nb.length);
    if (maxLen >= 4) {
        const dist = levenshteinDistance(na, nb);
        if (dist / maxLen <= 0.2) return true;
    }
    return false;
}

/**
 * Compare user input against expected sentence word by word.
 * Extra words in user input are marked wrong; missing expected words are marked missing.
 */
export function compareDictation(expected: string, given: string): WordResult[] {
    const expectedTokens = expected.split(/\s+/).filter(Boolean);
    const givenTokens = given.trim().split(/\s+/).filter(Boolean);

    if (!expectedTokens.length) return [];

    // DP alignment: match expected tokens against given tokens
    const E = expectedTokens.length;
    const G = givenTokens.length;

    // dp[i][j] = min cost to align expected[0..i-1] with given[0..j-1]
    const dp: number[][] = Array.from({ length: E + 1 }, () => new Array(G + 1).fill(0));
    for (let i = 0; i <= E; i++) dp[i]![0] = i;
    for (let j = 0; j <= G; j++) dp[0]![j] = j;

    for (let i = 1; i <= E; i++) {
        for (let j = 1; j <= G; j++) {
            const match = tokensMatch(expectedTokens[i - 1]!, givenTokens[j - 1]!) ? 0 : 1;
            dp[i]![j] = Math.min(
                dp[i - 1]![j]! + 1,   // delete expected (missing)
                dp[i]![j - 1]! + 1,   // insert given (extra wrong word)
                dp[i - 1]![j - 1]! + match, // replace
            );
        }
    }

    // Traceback
    const results: WordResult[] = [];
    let i = E, j = G;
    const ops: Array<"match" | "replace" | "delete" | "insert"> = [];
    while (i > 0 || j > 0) {
        if (i > 0 && j > 0 && dp[i]![j] === dp[i - 1]![j - 1]! + (tokensMatch(expectedTokens[i - 1]!, givenTokens[j - 1]!) ? 0 : 1)) {
            ops.push(tokensMatch(expectedTokens[i - 1]!, givenTokens[j - 1]!) ? "match" : "replace");
            i--; j--;
        } else if (j > 0 && dp[i]![j] === dp[i]![j - 1]! + 1) {
            ops.push("insert"); // extra word from user, skip it
            j--;
        } else {
            ops.push("delete"); // expected word missing from user
            i--;
        }
    }
    ops.reverse();

    let ei = 0, gi = 0;
    for (const op of ops) {
        if (op === "match") {
            results.push({ expected: expectedTokens[ei]!, given: givenTokens[gi]!, status: "correct" });
            ei++; gi++;
        } else if (op === "replace") {
            results.push({ expected: expectedTokens[ei]!, given: givenTokens[gi]!, status: "wrong" });
            ei++; gi++;
        } else if (op === "insert") {
            // extra user word — treat as wrong typed word attached to next expected or previous
            results.push({ expected: "", given: givenTokens[gi]!, status: "wrong" });
            gi++;
        } else {
            // delete — expected word missing
            results.push({ expected: expectedTokens[ei]!, given: "", status: "missing" });
            ei++;
        }
    }

    return results;
}

/** Score: fraction of expected words that are correct (0–1). */
export function dictationScore(results: WordResult[]): number {
    const total = results.filter((r) => r.expected !== "").length;
    if (!total) return 1;
    const correct = results.filter((r) => r.status === "correct").length;
    return correct / total;
}
