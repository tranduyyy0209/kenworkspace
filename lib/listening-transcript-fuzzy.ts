/** Fuzzy text helpers for transcript ↔ Whisper alignment (no extra deps). */

const CONTRACTIONS: Record<string, string> = {
    "it's": "it is",
    "that's": "that is",
    "there's": "there is",
    "what's": "what is",
    "who's": "who is",
    "he's": "he is",
    "she's": "she is",
    "we're": "we are",
    "they're": "they are",
    "you're": "you are",
    "i'm": "i am",
    "don't": "do not",
    "doesn't": "does not",
    "didn't": "did not",
    "won't": "will not",
    "can't": "cannot",
    "isn't": "is not",
    "aren't": "are not",
    "wasn't": "was not",
    "weren't": "were not",
    "haven't": "have not",
    "hasn't": "has not",
    "hadn't": "had not",
    "wouldn't": "would not",
    "couldn't": "could not",
    "shouldn't": "should not",
    "i've": "i have",
    "we've": "we have",
    "they've": "they have",
    "you've": "you have",
};

const DIGIT_WORDS: Record<string, number> = {
    zero: 0,
    oh: 0,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
    thirteen: 13,
    fourteen: 14,
    fifteen: 15,
    sixteen: 16,
    seventeen: 17,
    eighteen: 18,
    nineteen: 19,
    twenty: 20,
    thirty: 30,
    forty: 40,
    fifty: 50,
    sixty: 60,
    seventy: 70,
    eighty: 80,
    ninety: 90,
};

const FILLER_SINGLE = new Set([
    "well",
    "uh",
    "um",
    "erm",
    "er",
    "ah",
    "oh",
    "hmm",
    "hm",
    "yeah",
    "yea",
    "right",
    "okay",
    "ok",
]);

const FILLER_PHRASES = ["you know", "i mean", "sort of", "kind of"] as const;

export const ALIGN_SCORE_EXACT = 3;
export const ALIGN_SCORE_NUMBER = 3;
export const ALIGN_SCORE_FUZZY = 1.5;
export const ALIGN_SCORE_SCRIPT_GAP = -1.2;
export const ALIGN_SCORE_WHISPER_GAP = -0.8;
export const ALIGN_SCORE_WHISPER_FILLER_GAP = -0.1;
const FUZZY_MIN_SIMILARITY = 0.78;

export function normalizeAlignText(text: string): string {
    let t = text
        .toLowerCase()
        .replace(/&nbsp;/gi, " ")
        .replace(/&[a-z]+;/gi, " ")
        .replace(/[''`]/g, "")
        .replace(/[^a-z0-9\s£]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    for (const [from, to] of Object.entries(CONTRACTIONS)) {
        t = t.replace(new RegExp(`\\b${from}\\b`, "g"), to);
    }

    return t.replace(/\s+/g, " ").trim();
}

export function isFillerAlignToken(norm: string, phrase?: string): boolean {
    const p = phrase ?? norm;
    if (FILLER_SINGLE.has(norm)) return true;
    return (FILLER_PHRASES as readonly string[]).includes(p);
}

export function isMeaningfulAlignToken(norm: string, canonical: string): boolean {
    if (!norm || norm.length < 2) return false;
    if (isFillerAlignToken(norm)) return false;
    if (/^[-—\s]+$/.test(norm)) return false;
    if (canonical.startsWith("n:") || canonical.startsWith("t:")) return true;
    return true;
}

function parseMinuteWord(word: string): number | null {
    if (word in DIGIT_WORDS) return DIGIT_WORDS[word]!;
    if (word === "thirty") return 30;
    if (word === "forty") return 40;
    if (word === "fifty") return 50;
    return null;
}

function parseWordNumberSequence(words: string[]): number | null {
    if (!words.length) return null;
    let total = 0;
    let current = 0;
    let used = 0;

    for (const word of words) {
        if (!(word in DIGIT_WORDS)) return null;
        const val = DIGIT_WORDS[word]!;
        if (val === 100) {
            current = Math.max(1, current) * 100;
        } else if (val >= 20) {
            current += val;
        } else {
            current += val;
        }
        used++;
    }

    total += current;
    return used > 0 ? total : null;
}

export function canonicalAlignToken(text: string): string {
    const norm = normalizeAlignText(text);
    if (!norm) return "";

    if (/^\d+$/.test(norm)) {
        return `n:${parseInt(norm, 10)}`;
    }

    const timeDigits = norm.match(/^(\d{1,2}) (\d{2})$/);
    if (timeDigits) {
        const h = parseInt(timeDigits[1]!, 10);
        const m = parseInt(timeDigits[2]!, 10);
        if (h <= 23 && m <= 59) return `t:${h}:${m}`;
    }

    const asNumber = parseWordNumberSequence(norm.split(" ").filter(Boolean));
    if (asNumber != null && norm.split(" ").length <= 4) {
        return `n:${asNumber}`;
    }

    return norm;
}

const MINUTE_CUE_WORDS = new Set([
    "five",
    "ten",
    "fifteen",
    "twenty",
    "twentyfive",
    "thirty",
    "forty",
    "fortyfive",
    "fifty",
    "five",
    "oh",
    "zero",
]);

export function canonicalAlignCompound(parts: string[]): string | null {
    if (!parts.length) return null;
    const norms = parts.map((p) => normalizeAlignText(p)).filter(Boolean);
    if (!norms.length) return null;

    if (norms.length === 1) {
        return canonicalAlignToken(norms[0]!);
    }

    if (norms.length === 2) {
        const timeHour = DIGIT_WORDS[norms[0]!];
        const timeMin = parseMinuteWord(norms[1]!);
        if (
            timeHour != null &&
            timeHour >= 1 &&
            timeHour <= 12 &&
            timeMin != null &&
            timeMin <= 59 &&
            MINUTE_CUE_WORDS.has(norms[1]!.replace(/\s+/g, ""))
        ) {
            return `t:${timeHour}:${timeMin}`;
        }
    }

    const num = parseWordNumberSequence(norms);
    if (num != null) return `n:${num}`;

    return canonicalAlignToken(norms.join(" "));
}

/** Split normalized text into alignment tokens (times stay as one token). */
export function tokenizeAlignText(text: string): string[] {
    let t = normalizeAlignText(text);
    if (!t) return [];

    const protectedTokens: string[] = [];
    t = t.replace(/(\d{1,2}) (\d{2})\b/g, (_m, h, min) => {
        const slot = `§TIME${protectedTokens.length}§`;
        protectedTokens.push(`${h} ${min}`);
        return slot;
    });

    const raw = t.split(/\s+/).filter(Boolean);
    return raw.map((tok) => {
        const slotMatch = tok.match(/^§TIME(\d+)§$/);
        if (slotMatch) {
            return protectedTokens[Number(slotMatch[1])] ?? tok;
        }
        return tok;
    });
}

export function alignTokenPairScore(
    scriptCanon: string,
    scriptNorm: string,
    whisperCanon: string,
    whisperNorm: string,
): number {
    if (!scriptNorm || !whisperNorm) return Number.NEGATIVE_INFINITY;

    if (scriptCanon && whisperCanon && scriptCanon === whisperCanon) {
        if (scriptCanon.startsWith("n:") || scriptCanon.startsWith("t:")) {
            return ALIGN_SCORE_NUMBER;
        }
        return ALIGN_SCORE_EXACT;
    }

    if (scriptNorm === whisperNorm) return ALIGN_SCORE_EXACT;

    const sim = similarityRatio(scriptNorm, whisperNorm);
    if (sim >= FUZZY_MIN_SIMILARITY) return ALIGN_SCORE_FUZZY;

    return Number.NEGATIVE_INFINITY;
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
