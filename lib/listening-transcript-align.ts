import type {
    ListeningTranscriptAnswerTiming,
    ListeningTranscriptParagraphTiming,
} from "./listening-transcript-timeline-types";
import {
    ALIGN_SCORE_SCRIPT_GAP,
    ALIGN_SCORE_WHISPER_FILLER_GAP,
    ALIGN_SCORE_WHISPER_GAP,
    alignTokenPairScore,
    canonicalAlignCompound,
    canonicalAlignToken,
    fuzzyFindInNormText,
    isFillerAlignToken,
    isMeaningfulAlignToken,
    normalizeAlignText,
    tokenizeAlignText,
} from "./listening-transcript-fuzzy";

export { normalizeAlignText } from "./listening-transcript-fuzzy";

export type TranscriptParagraph = {
    index: number;
    plainText: string;
};

export type WhisperAlignSegment = {
    start: number;
    end: number;
    text: string;
};

export type WhisperAlignWord = {
    word: string;
    start: number;
    end: number;
};

export type ScriptAlignToken = {
    text: string;
    norm: string;
    canonical: string;
    paragraphIndex: number;
    tokenIndex: number;
};

export type WhisperAlignToken = {
    text: string;
    norm: string;
    canonical: string;
    start: number;
    end: number;
    wordIndex: number;
    isFiller: boolean;
};

export type AlignParagraphsToWhisperWordsOptions = {
    minConfidence?: number;
    fallbackSegments?: WhisperAlignSegment[];
    /** e.g. `cambridge-18:test-3|2` — enables debug logs for weak paragraphs. */
    debugKey?: string;
};

type DpDirection = "match" | "script_gap" | "whisper_gap";

type GlobalAlignmentPair = {
    script: ScriptAlignToken | null;
    whisper: WhisperAlignToken | null;
};

export type TranscriptAnswerMark = {
    qNum: number;
    text: string;
    paragraphIndex: number;
    /** Normalized char offset inside paragraph plain text. */
    charStart: number;
    charEnd: number;
};

/** Strip HTML to ordered paragraph plain texts (one per `<p>`). */
export function extractParagraphsFromTranscriptHtml(
    html: string,
): TranscriptParagraph[] {
    const paragraphs: TranscriptParagraph[] = [];
    const re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
    let match: RegExpExecArray | null;
    while ((match = re.exec(html)) !== null) {
        const inner = match[1] ?? "";
        const plain = inner
            .replace(/<[^>]+>/g, " ")
            .replace(/&nbsp;/gi, " ")
            .replace(/&[a-z]+;/gi, " ")
            .replace(/\s+/g, " ")
            .trim();
        paragraphs.push({ index: paragraphs.length, plainText: plain });
    }
    return paragraphs;
}

/** Weighted by character count — fallback when Whisper is unavailable. */
export function buildProportionalParagraphTimeline(
    paragraphs: TranscriptParagraph[],
    durationSec: number,
): ListeningTranscriptParagraphTiming[] {
    if (!paragraphs.length || !Number.isFinite(durationSec) || durationSec <= 0) {
        return [];
    }
    const weights = paragraphs.map((p) =>
        Math.max(normalizeAlignText(p.plainText).length, 8),
    );
    const total = weights.reduce((a, b) => a + b, 0);
    let t = 0;
    return paragraphs.map((p, i) => {
        const dur = (weights[i]! / total) * durationSec;
        const startSec = t;
        t += dur;
        return { index: p.index, startSec, endSec: t };
    });
}

function charOffsetToSec(
    offset: number,
    ranges: { start: number; end: number; startSec: number; endSec: number }[],
): number {
    if (!ranges.length) return 0;
    for (const r of ranges) {
        if (offset <= r.end) {
            const span = Math.max(r.end - r.start, 1);
            const ratio = Math.max(0, Math.min(1, (offset - r.start) / span));
            return r.startSec + ratio * (r.endSec - r.startSec);
        }
    }
    return ranges[ranges.length - 1]!.endSec;
}

function consumeFillerPhrase(words: string[], start: number): number {
    for (const phrase of ["you know", "i mean", "sort of", "kind of"]) {
        const parts = phrase.split(" ");
        if (start + parts.length > words.length) continue;
        const slice = words.slice(start, start + parts.length).join(" ");
        if (slice === phrase) return parts.length;
    }
    return 0;
}

function consumeWordCompound(words: string[], start: number): {
    parts: string[];
    consumed: number;
} | null {
    for (let len = Math.min(4, words.length - start); len >= 2; len--) {
        const slice = words.slice(start, start + len);
        const canon = canonicalAlignCompound(slice);
        if (
            canon &&
            (canon.startsWith("n:") || canon.startsWith("t:")) &&
            canonicalAlignToken(slice[0]!) !== canon
        ) {
            return { parts: slice, consumed: len };
        }
    }
    return null;
}

/** Tokenize Cambridge paragraphs into script tokens with paragraph ownership. */
export function tokenizeScriptParagraphs(
    paragraphs: TranscriptParagraph[],
): ScriptAlignToken[] {
    const tokens: ScriptAlignToken[] = [];
    let tokenIndex = 0;

    for (const paragraph of paragraphs) {
        const words = tokenizeAlignText(paragraph.plainText);
        let i = 0;
        while (i < words.length) {
            const fillerLen = consumeFillerPhrase(words, i);
            if (fillerLen > 0) {
                const phrase = words.slice(i, i + fillerLen).join(" ");
                const norm = normalizeAlignText(phrase);
                tokens.push({
                    text: phrase,
                    norm,
                    canonical: norm,
                    paragraphIndex: paragraph.index,
                    tokenIndex: tokenIndex++,
                });
                i += fillerLen;
                continue;
            }

            const compound = consumeWordCompound(words, i);
            if (compound) {
                const text = compound.parts.join(" ");
                const norm = normalizeAlignText(text);
                tokens.push({
                    text,
                    norm,
                    canonical: canonicalAlignCompound(compound.parts) ?? norm,
                    paragraphIndex: paragraph.index,
                    tokenIndex: tokenIndex++,
                });
                i += compound.consumed;
                continue;
            }

            const word = words[i]!;
            const norm = normalizeAlignText(word);
            tokens.push({
                text: word,
                norm,
                canonical: canonicalAlignToken(word),
                paragraphIndex: paragraph.index,
                tokenIndex: tokenIndex++,
            });
            i++;
        }
    }

    return tokens;
}

function tryMergeWhisperTimePair(
    words: WhisperAlignWord[],
    i: number,
): { parts: WhisperAlignWord[]; consumed: number } | null {
    const w0 = words[i];
    const w1 = words[i + 1];
    if (!w0 || !w1) return null;
    const canon = canonicalAlignCompound([w0.word, w1.word]);
    if (canon?.startsWith("t:")) {
        return { parts: [w0, w1], consumed: 2 };
    }
    return null;
}

function tryMergeWhisperNumberPair(
    words: WhisperAlignWord[],
    i: number,
): { parts: WhisperAlignWord[]; consumed: number } | null {
    const w0 = words[i];
    const w1 = words[i + 1];
    if (!w0 || !w1) return null;
    const canon = canonicalAlignCompound([w0.word, w1.word]);
    if (canon?.startsWith("n:") && canonicalAlignToken(w0.word) !== canon) {
        return { parts: [w0, w1], consumed: 2 };
    }
    return null;
}

/** Tokenize Whisper words, merging time/number compounds and fillers. */
export function tokenizeWhisperWords(
    words: WhisperAlignWord[],
): WhisperAlignToken[] {
    const tokens: WhisperAlignToken[] = [];
    let wordIndex = 0;

    while (wordIndex < words.length) {
        const fillerLen = consumeFillerPhrase(
            words.map((w) => normalizeAlignText(w.word)),
            wordIndex,
        );
        if (fillerLen > 0) {
            const slice = words.slice(wordIndex, wordIndex + fillerLen);
            const text = slice.map((w) => w.word).join(" ");
            const norm = normalizeAlignText(text);
            tokens.push({
                text,
                norm,
                canonical: norm,
                start: slice[0]!.start,
                end: slice[slice.length - 1]!.end,
                wordIndex: tokens.length,
                isFiller: true,
            });
            wordIndex += fillerLen;
            continue;
        }

        const time = tryMergeWhisperTimePair(words, wordIndex);
        if (time) {
            const text = time.parts.map((w) => w.word).join(" ");
            const norm = normalizeAlignText(text);
            tokens.push({
                text,
                norm,
                canonical: canonicalAlignCompound(time.parts.map((w) => w.word)) ?? norm,
                start: time.parts[0]!.start,
                end: time.parts[time.parts.length - 1]!.end,
                wordIndex: tokens.length,
                isFiller: false,
            });
            wordIndex += time.consumed;
            continue;
        }

        const num = tryMergeWhisperNumberPair(words, wordIndex);
        if (num) {
            const text = num.parts.map((w) => w.word).join(" ");
            const norm = normalizeAlignText(text);
            tokens.push({
                text,
                norm,
                canonical: canonicalAlignCompound(num.parts.map((w) => w.word)) ?? norm,
                start: num.parts[0]!.start,
                end: num.parts[num.parts.length - 1]!.end,
                wordIndex: tokens.length,
                isFiller: false,
            });
            wordIndex += num.consumed;
            continue;
        }

        const w = words[wordIndex]!;
        const norm = normalizeAlignText(w.word);
        tokens.push({
            text: w.word,
            norm,
            canonical: canonicalAlignToken(w.word),
            start: w.start,
            end: w.end,
            wordIndex: tokens.length,
            isFiller: isFillerAlignToken(norm),
        });
        wordIndex++;
    }

    return tokens;
}

function whisperGapPenalty(token: WhisperAlignToken | undefined): number {
    if (!token) return ALIGN_SCORE_WHISPER_GAP;
    return token.isFiller
        ? ALIGN_SCORE_WHISPER_FILLER_GAP
        : ALIGN_SCORE_WHISPER_GAP;
}

/** Global Needleman–Wunsch alignment of script tokens to Whisper tokens. */
export function alignScriptToWhisperGlobal(
    scriptTokens: ScriptAlignToken[],
    whisperTokens: WhisperAlignToken[],
): GlobalAlignmentPair[] {
    const n = scriptTokens.length;
    const m = whisperTokens.length;
    if (!n && !m) return [];
    if (!n) {
        return whisperTokens.map((whisper) => ({ script: null, whisper }));
    }
    if (!m) {
        return scriptTokens.map((script) => ({ script, whisper: null }));
    }

    const rows = n + 1;
    const cols = m + 1;
    const dp = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
    const dir = Array.from({ length: rows }, () =>
        new Array<DpDirection | null>(cols).fill(null),
    );

    for (let i = 1; i <= n; i++) {
        dp[i]![0] = dp[i - 1]![0]! + ALIGN_SCORE_SCRIPT_GAP;
        dir[i]![0] = "script_gap";
    }
    for (let j = 1; j <= m; j++) {
        dp[0]![j] = dp[0]![j - 1]! + whisperGapPenalty(whisperTokens[j - 1]);
        dir[0]![j] = "whisper_gap";
    }

    for (let i = 1; i <= n; i++) {
        const script = scriptTokens[i - 1]!;
        for (let j = 1; j <= m; j++) {
            const whisper = whisperTokens[j - 1]!;
            const matchScore =
                alignTokenPairScore(
                    script.canonical,
                    script.norm,
                    whisper.canonical,
                    whisper.norm,
                );
            const diag =
                matchScore > Number.NEGATIVE_INFINITY
                    ? dp[i - 1]![j - 1]! + matchScore
                    : Number.NEGATIVE_INFINITY;
            const up = dp[i - 1]![j]! + ALIGN_SCORE_SCRIPT_GAP;
            const left = dp[i]![j - 1]! + whisperGapPenalty(whisper);

            let best = diag;
            let move: DpDirection = "match";
            if (up > best) {
                best = up;
                move = "script_gap";
            }
            if (left > best) {
                best = left;
                move = "whisper_gap";
            }

            dp[i]![j] = best;
            dir[i]![j] = move;
        }
    }

    const pairs: GlobalAlignmentPair[] = [];
    let i = n;
    let j = m;
    while (i > 0 || j > 0) {
        const move = dir[i]![j];
        if (i > 0 && j > 0 && move === "match") {
            pairs.push({
                script: scriptTokens[i - 1]!,
                whisper: whisperTokens[j - 1]!,
            });
            i--;
            j--;
        } else if (i > 0 && (move === "script_gap" || j === 0)) {
            pairs.push({ script: scriptTokens[i - 1]!, whisper: null });
            i--;
        } else {
            pairs.push({ script: null, whisper: whisperTokens[j - 1]! });
            j--;
        }
    }

    pairs.reverse();
    return pairs;
}

function fallbackParagraphFromSegments(
    paragraph: TranscriptParagraph,
    segments: WhisperAlignSegment[],
): ListeningTranscriptParagraphTiming | null {
    if (!segments.length) return null;
    const pNorm = normalizeAlignText(paragraph.plainText);
    if (!pNorm || /^[-—\s]+$/.test(pNorm) || pNorm.length < 4) {
        return {
            index: paragraph.index,
            startSec: 0,
            endSec: 0,
        };
    }

    const normParts = segments.map((s) => normalizeAlignText(s.text));
    const whisperNorm = normParts.join(" ");
    const ranges: {
        start: number;
        end: number;
        startSec: number;
        endSec: number;
    }[] = [];
    let charOffset = 0;
    for (let si = 0; si < segments.length; si++) {
        const t = normParts[si] ?? "";
        const start = charOffset;
        charOffset += t.length + (si < segments.length - 1 ? 1 : 0);
        ranges.push({
            start,
            end: charOffset,
            startSec: segments[si]!.start,
            endSec: segments[si]!.end,
        });
    }

    const fuzzy = fuzzyFindInNormText(whisperNorm, paragraph.plainText, 0, 0.62);
    if (!fuzzy) return null;

    const startSec = charOffsetToSec(fuzzy.pos, ranges);
    const endSec = Math.max(
        charOffsetToSec(fuzzy.endPos, ranges),
        startSec + 0.25,
    );
    return { index: paragraph.index, startSec, endSec };
}

function logParagraphAlignDebug(
    debugKey: string | undefined,
    paragraphIndex: number,
    message: string,
): void {
    if (!debugKey) return;
    console.warn(`  [align ${debugKey} ¶${paragraphIndex}] ${message}`);
}

/**
 * Map transcript paragraphs onto Whisper word timestamps via global DP alignment.
 * Falls back to segment fuzzy match per paragraph when confidence is low.
 */
export function alignParagraphsToWhisperWords(
    paragraphs: TranscriptParagraph[],
    whisperWords: WhisperAlignWord[],
    options?: AlignParagraphsToWhisperWordsOptions,
): ListeningTranscriptParagraphTiming[] {
    if (!paragraphs.length || !whisperWords.length) return [];

    const minConfidence = options?.minConfidence ?? 0.35;
    const scriptTokens = tokenizeScriptParagraphs(paragraphs);
    const whisperTokens = tokenizeWhisperWords(whisperWords);
    const alignment = alignScriptToWhisperGlobal(scriptTokens, whisperTokens);

    const whisperByScript = new Map<number, WhisperAlignToken>();
    for (const pair of alignment) {
        if (pair.script && pair.whisper) {
            whisperByScript.set(pair.script.tokenIndex, pair.whisper);
        }
    }

    const segmentFallbackCache = new Map<number, ListeningTranscriptParagraphTiming>();
    let lastEndSec = 0;
    const out: ListeningTranscriptParagraphTiming[] = [];

    for (const paragraph of paragraphs) {
        const pNorm = normalizeAlignText(paragraph.plainText);
        if (!pNorm || /^[-—\s]+$/.test(pNorm) || pNorm.length < 4) {
            out.push({
                index: paragraph.index,
                startSec: lastEndSec,
                endSec: lastEndSec,
            });
            continue;
        }

        const paraScriptTokens = scriptTokens.filter(
            (t) => t.paragraphIndex === paragraph.index,
        );
        const meaningful = paraScriptTokens.filter((t) =>
            isMeaningfulAlignToken(t.norm, t.canonical),
        );
        const matched = meaningful.filter((t) => whisperByScript.has(t.tokenIndex));
        const confidence =
            meaningful.length > 0 ? matched.length / meaningful.length : 0;

        const mappedWhisper = paraScriptTokens
            .map((t) => whisperByScript.get(t.tokenIndex))
            .filter((w): w is WhisperAlignToken => Boolean(w));

        let startSec: number;
        let endSec: number;
        let usedFallback = false;

        if (mappedWhisper.length && confidence >= minConfidence) {
            startSec = Math.min(...mappedWhisper.map((w) => w.start));
            endSec = Math.max(...mappedWhisper.map((w) => w.end));
        } else if (options?.fallbackSegments?.length) {
            usedFallback = true;
            let fallback =
                segmentFallbackCache.get(paragraph.index) ??
                fallbackParagraphFromSegments(paragraph, options.fallbackSegments);
            if (fallback) {
                segmentFallbackCache.set(paragraph.index, fallback);
            } else {
                fallback = alignParagraphsToWhisperSegments(
                    [paragraph],
                    options.fallbackSegments,
                )[0] ?? null;
            }
            if (fallback) {
                startSec = fallback.startSec;
                endSec = fallback.endSec;
            } else {
                startSec = lastEndSec;
                endSec = lastEndSec + 0.3;
            }
            logParagraphAlignDebug(
                options?.debugKey,
                paragraph.index,
                `fallback segments (confidence=${confidence.toFixed(2)})`,
            );
        } else {
            startSec = lastEndSec;
            endSec = lastEndSec + 0.3;
            logParagraphAlignDebug(
                options?.debugKey,
                paragraph.index,
                `no mapped words and no segment fallback (confidence=${confidence.toFixed(2)})`,
            );
        }

        startSec = Math.max(startSec, lastEndSec);
        endSec = Math.max(endSec, startSec + 0.25);

        if (
            endSec - startSec > 180 ||
            (lastEndSec > 0 && startSec < lastEndSec - 1)
        ) {
            logParagraphAlignDebug(
                options?.debugKey,
                paragraph.index,
                `suspicious window ${startSec.toFixed(2)}–${endSec.toFixed(2)}s`,
            );
        } else if (confidence < minConfidence && !usedFallback) {
            logParagraphAlignDebug(
                options?.debugKey,
                paragraph.index,
                `low confidence ${confidence.toFixed(2)} but kept word mapping`,
            );
        }

        lastEndSec = endSec;
        out.push({ index: paragraph.index, startSec, endSec });
    }

    return out;
}

/** Map Whisper segments onto transcript paragraphs (forced alignment). */
export function alignParagraphsToWhisperSegments(
    paragraphs: TranscriptParagraph[],
    segments: WhisperAlignSegment[],
): ListeningTranscriptParagraphTiming[] {
    if (!paragraphs.length || !segments.length) return [];

    const normParts = segments.map((s) => normalizeAlignText(s.text));
    const whisperNorm = normParts.join(" ");
    const ranges: {
        start: number;
        end: number;
        startSec: number;
        endSec: number;
    }[] = [];
    let charOffset = 0;
    for (let i = 0; i < segments.length; i++) {
        const t = normParts[i] ?? "";
        const start = charOffset;
        charOffset += t.length + (i < segments.length - 1 ? 1 : 0);
        ranges.push({
            start,
            end: charOffset,
            startSec: segments[i]!.start,
            endSec: segments[i]!.end,
        });
    }

    const totalDur = segments[segments.length - 1]!.end;
    let searchFrom = 0;
    let lastEndSec = 0;
    const out: ListeningTranscriptParagraphTiming[] = [];

    for (let i = 0; i < paragraphs.length; i++) {
        const pNorm = normalizeAlignText(paragraphs[i]!.plainText);

        if (!pNorm || /^[-—\s]+$/.test(pNorm) || pNorm.length < 4) {
            out.push({
                index: paragraphs[i]!.index,
                startSec: lastEndSec,
                endSec: lastEndSec,
            });
            continue;
        }

        const fuzzy = fuzzyFindInNormText(
            whisperNorm,
            paragraphs[i]!.plainText,
            searchFrom,
            0.62,
        );

        let startSec: number;
        let endSec: number;

        if (
            !fuzzy ||
            charOffsetToSec(fuzzy.pos, ranges) < lastEndSec - 0.5
        ) {
            const ratio = i / Math.max(paragraphs.length, 1);
            startSec = Math.max(lastEndSec, ratio * totalDur);
            endSec = Math.max(
                startSec + 0.3,
                ((i + 1) / paragraphs.length) * totalDur,
            );
        } else {
            startSec = charOffsetToSec(fuzzy.pos, ranges);
            endSec = Math.max(
                charOffsetToSec(fuzzy.endPos, ranges),
                startSec + 0.25,
            );
            searchFrom = Math.max(searchFrom, fuzzy.endPos);
        }

        startSec = Math.max(startSec, lastEndSec);
        endSec = Math.max(endSec, startSec + 0.25);
        lastEndSec = endSec;
        out.push({ index: paragraphs[i]!.index, startSec, endSec });
    }

    return out;
}

const MIN_PARAGRAPH_ANCHOR_DUR_SEC = 1;
const MIN_PARAGRAPH_DUR_SEC = 0.25;

function paragraphCharWeight(
    paragraphs: TranscriptParagraph[],
    index: number,
): number {
    return Math.max(
        normalizeAlignText(paragraphs[index]?.plainText ?? "").length,
        1,
    );
}

/** True when Whisper paragraph windows have too many micro-gaps to follow audio. */
export function isHealthyParagraphTimeline(
    timeline: ListeningTranscriptParagraphTiming[],
    durationSec: number,
): boolean {
    if (!timeline.length) return false;
    let tiny = 0;
    let gapSec = 0;
    for (let i = 0; i < timeline.length; i++) {
        if (timeline[i]!.endSec - timeline[i]!.startSec < 0.5) tiny++;
        if (i < timeline.length - 1) {
            const gap = timeline[i + 1]!.startSec - timeline[i]!.endSec;
            if (gap > 0.25) gapSec += gap;
        }
    }
    if (tiny > timeline.length * 0.2) return false;
    if (gapSec > Math.max(durationSec * 0.15, 30)) return false;
    return true;
}

/**
 * Redistribute short/failed Whisper windows between solid anchors so karaoke
 * does not drop out in large gaps.
 */
export function repairParagraphTimeline(
    paragraphs: TranscriptParagraph[],
    timeline: ListeningTranscriptParagraphTiming[],
    durationSec?: number,
): ListeningTranscriptParagraphTiming[] {
    if (!timeline.length) return [];

    const n = timeline.length;
    const out = timeline.map((row) => ({ ...row }));

    const isAnchor = (i: number): boolean => {
        const dur = out[i]!.endSec - out[i]!.startSec;
        return dur >= MIN_PARAGRAPH_ANCHOR_DUR_SEC || i === 0 || i === n - 1;
    };

    const anchors: number[] = [];
    for (let i = 0; i < n; i++) {
        if (isAnchor(i)) anchors.push(i);
    }
    if (!anchors.includes(0)) anchors.unshift(0);
    if (!anchors.includes(n - 1)) anchors.push(n - 1);
    anchors.sort((a, b) => a - b);
    const uniqueAnchors = anchors.filter(
        (v, i, arr) => i === 0 || v !== arr[i - 1],
    );

    for (let ai = 0; ai < uniqueAnchors.length - 1; ai++) {
        const i0 = uniqueAnchors[ai]!;
        const i1 = uniqueAnchors[ai + 1]!;
        if (i1 <= i0 + 1) {
            if (out[i0]!.endSec < out[i1]!.startSec) {
                out[i0]!.endSec = out[i1]!.startSec;
            }
            continue;
        }

        const rangeStart = out[i0]!.endSec;
        const rangeEnd = out[i1]!.startSec;
        const rangeDur = Math.max(rangeEnd - rangeStart, MIN_PARAGRAPH_DUR_SEC);
        const middle: number[] = [];
        let totalChars = 0;
        for (let i = i0 + 1; i < i1; i++) {
            middle.push(i);
            totalChars += paragraphCharWeight(paragraphs, i);
        }
        if (!middle.length) continue;

        let t = rangeStart;
        for (const i of middle) {
            const w = paragraphCharWeight(paragraphs, i);
            const d = rangeDur * (w / totalChars);
            out[i]!.startSec = t;
            out[i]!.endSec = t + Math.max(d, MIN_PARAGRAPH_DUR_SEC);
            t = out[i]!.endSec;
        }

        if (t > rangeEnd + 0.01) {
            const used = Math.max(t - rangeStart, MIN_PARAGRAPH_DUR_SEC);
            const scale = rangeDur / used;
            let tt = rangeStart;
            for (const i of middle) {
                const raw = out[i]!.endSec - out[i]!.startSec;
                const d = Math.max(raw * scale, MIN_PARAGRAPH_DUR_SEC);
                out[i]!.startSec = tt;
                out[i]!.endSec = tt + d;
                tt += d;
            }
            if (tt > rangeEnd && middle.length) {
                const lastMid = middle[middle.length - 1]!;
                out[lastMid]!.endSec = rangeEnd;
            }
        }
    }

    for (let i = 1; i < out.length; i++) {
        if (out[i]!.startSec < out[i - 1]!.endSec) {
            out[i]!.startSec = out[i - 1]!.endSec;
        }
        if (out[i]!.endSec < out[i]!.startSec + MIN_PARAGRAPH_DUR_SEC) {
            out[i]!.endSec = out[i]!.startSec + MIN_PARAGRAPH_DUR_SEC;
        }
    }

    for (let i = 0; i < out.length - 1; i++) {
        if (out[i]!.endSec < out[i + 1]!.startSec - 0.01) {
            out[i]!.endSec = out[i + 1]!.startSec;
        }
    }

    const last = out[out.length - 1];
    if (last && durationSec && durationSec > 0 && last.endSec < durationSec) {
        last.endSec = durationSec;
    }

    return out;
}

export function isMonotonicParagraphTimeline(
    timeline: ListeningTranscriptParagraphTiming[],
): boolean {
    for (let i = 1; i < timeline.length; i++) {
        if (timeline[i]!.startSec < timeline[i - 1]!.startSec - 0.01) {
            return false;
        }
    }
    return timeline.length > 0;
}

function htmlToPlainOffset(htmlBefore: string): number {
    return normalizeAlignText(
        htmlBefore
            .replace(/<[^>]+>/g, " ")
            .replace(/&nbsp;/gi, " ")
            .replace(/&[a-z]+;/gi, " "),
    ).length;
}

/** Answer `<mark class="explanation-highlight">` spans from Engnovate transcript HTML. */
export function extractAnswerMarksFromTranscriptHtml(
    html: string,
): TranscriptAnswerMark[] {
    const marks: TranscriptAnswerMark[] = [];
    const pRe = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
    let pIdx = 0;
    let pMatch: RegExpExecArray | null;
    while ((pMatch = pRe.exec(html)) !== null) {
        const inner = pMatch[1] ?? "";
        const markRe =
            /<mark\b[^>]*\bexplanation-highlight\b[^>]*>([\s\S]*?)<\/mark>/gi;
        let m: RegExpExecArray | null;
        while ((m = markRe.exec(inner)) !== null) {
            const markInner = m[1] ?? "";
            const badgeMatch = markInner.match(
                /ielts-listening-explanation-number-(\d+)/,
            );
            if (!badgeMatch) continue;
            const qNum = parseInt(badgeMatch[1]!, 10);
            const text = markInner
                .replace(
                    /<span\b[^>]*\bielts-listening-explanation-number\b[^>]*>[\s\S]*?<\/span>/gi,
                    "",
                )
                .replace(/<[^>]+>/g, "")
                .replace(/&nbsp;/gi, " ")
                .replace(/&[a-z]+;/gi, " ")
                .replace(/&pound;/gi, "£")
                .replace(/\s+/g, " ")
                .trim();
            if (!text) continue;
            const charStart = htmlToPlainOffset(inner.slice(0, m.index));
            const charEnd = charStart + normalizeAlignText(text).length;
            marks.push({
                qNum,
                text,
                paragraphIndex: pIdx,
                charStart,
                charEnd: Math.max(charEnd, charStart + 1),
            });
        }
        pIdx++;
    }
    return marks;
}

/** Place answer marks inside paragraph windows (no Whisper). */
export function buildProportionalAnswerTimeline(
    marks: TranscriptAnswerMark[],
    paragraphs: TranscriptParagraph[],
    paragraphTimeline: ListeningTranscriptParagraphTiming[],
): ListeningTranscriptAnswerTiming[] {
    if (!marks.length || !paragraphTimeline.length) return [];
    const out: ListeningTranscriptAnswerTiming[] = [];
    for (const mark of marks) {
        const paraRow = paragraphTimeline.find(
            (r) => r.index === mark.paragraphIndex,
        );
        const paraText = paragraphs[mark.paragraphIndex]?.plainText ?? "";
        const paraLen = Math.max(normalizeAlignText(paraText).length, 1);
        if (!paraRow) continue;
        const span = Math.max(paraRow.endSec - paraRow.startSec, 0.3);
        const startSec =
            paraRow.startSec + (mark.charStart / paraLen) * span;
        const endSec =
            paraRow.startSec + (mark.charEnd / paraLen) * span;
        out.push({
            qNum: mark.qNum,
            startSec,
            endSec: Math.max(endSec, startSec + 0.35),
            answer: mark.text,
            sentence: paraText,
            sentenceStartSec: paraRow.startSec,
            sentenceEndSec: paraRow.endSec,
            alignMethod: "proportional",
        });
    }
    return out.sort((a, b) => a.startSec - b.startSec);
}

/**
 * MVP answer binding: word-level Whisper when available, else sentence (`<p>`) window.
 * Click-to-seek should use `sentenceStartSec`.
 */
export function buildMergedAnswerTimeline(
    marks: TranscriptAnswerMark[],
    paragraphs: TranscriptParagraph[],
    paragraphTimeline: ListeningTranscriptParagraphTiming[],
    wordTimings?: ListeningTranscriptAnswerTiming[],
): ListeningTranscriptAnswerTiming[] {
    const wordByQ = new Map(
        (wordTimings ?? []).map((row) => [row.qNum, row] as const),
    );
    const paraByIndex = new Map(
        paragraphTimeline.map((row) => [row.index, row] as const),
    );

    const out: ListeningTranscriptAnswerTiming[] = [];
    for (const mark of marks) {
        const sentence = paragraphs[mark.paragraphIndex]?.plainText ?? "";
        const paraRow = paraByIndex.get(mark.paragraphIndex);
        const sentenceStart = paraRow?.startSec ?? 0;
        const sentenceEnd = paraRow?.endSec ?? sentenceStart + 0.3;
        const word = wordByQ.get(mark.qNum);

        if (word) {
            out.push({
                qNum: mark.qNum,
                answer: mark.text,
                sentence,
                startSec: word.startSec,
                endSec: word.endSec,
                sentenceStartSec: sentenceStart,
                sentenceEndSec: sentenceEnd,
                alignMethod: word.alignMethod ?? "word",
            });
            continue;
        }

        const span = Math.max(sentenceEnd - sentenceStart, 0.3);
        const paraLen = Math.max(normalizeAlignText(sentence).length, 1);
        const startSec =
            sentenceStart + (mark.charStart / paraLen) * span;
        const endSec =
            sentenceStart + (mark.charEnd / paraLen) * span;

        out.push({
            qNum: mark.qNum,
            answer: mark.text,
            sentence,
            startSec,
            endSec: Math.max(endSec, startSec + 0.35),
            sentenceStartSec: sentenceStart,
            sentenceEndSec: sentenceEnd,
            alignMethod: "sentence",
        });
    }
    return out.sort((a, b) => a.startSec - b.startSec);
}

/** Seek time for clicking an answer badge — start of parent sentence. */
export function getAnswerSeekSec(row: ListeningTranscriptAnswerTiming): number {
    return row.sentenceStartSec ?? row.startSec;
}

function buildWhisperWordRanges(words: WhisperAlignWord[]) {
    const normParts = words.map((w) => normalizeAlignText(w.word)).filter(Boolean);
    const whisperNorm = normParts.join(" ");
    const ranges: {
        start: number;
        end: number;
        startSec: number;
        endSec: number;
    }[] = [];
    let charOffset = 0;
    for (let i = 0; i < words.length; i++) {
        const t = normParts[i] ?? "";
        if (!t) continue;
        const start = charOffset;
        charOffset += t.length + (i < words.length - 1 ? 1 : 0);
        ranges.push({
            start,
            end: charOffset,
            startSec: words[i]!.start,
            endSec: words[i]!.end,
        });
    }
    return { whisperNorm, ranges };
}

/** Map answer marks onto Whisper word timestamps. */
export function alignAnswerMarksToWhisperWords(
    marks: TranscriptAnswerMark[],
    words: WhisperAlignWord[],
): ListeningTranscriptAnswerTiming[] {
    if (!marks.length || !words.length) return [];
    const { whisperNorm, ranges } = buildWhisperWordRanges(words);
    if (!whisperNorm || !ranges.length) return [];

    const out: ListeningTranscriptAnswerTiming[] = [];
    let searchFrom = 0;

    for (const mark of marks) {
        const needle = normalizeAlignText(mark.text);
        if (!needle) continue;

        const fuzzy = fuzzyFindInNormText(whisperNorm, needle, searchFrom, 0.65);
        if (!fuzzy) continue;

        const startSec = charOffsetToSec(fuzzy.pos, ranges);
        const endSec = Math.max(
            charOffsetToSec(fuzzy.endPos, ranges),
            startSec + 0.2,
        );
        out.push({
            qNum: mark.qNum,
            startSec,
            endSec,
            answer: mark.text,
            alignMethod: "word",
        });
        searchFrom = Math.max(searchFrom, fuzzy.endPos);
    }

    return out.sort((a, b) => a.startSec - b.startSec);
}

/** When transcript speech begins — after IELTS instructions / reading time. */
export function detectSpeechStartSec(
    paragraphs: TranscriptParagraph[],
    segments: WhisperAlignSegment[],
): number {
    if (!paragraphs.length || !segments.length) return 0;

    const first = normalizeAlignText(paragraphs[0]!.plainText);
    const words = first.split(" ").filter(Boolean);
    const head = words.slice(0, Math.min(5, words.length)).join(" ");
    if (!head) return 0;

    for (const seg of segments) {
        const t = normalizeAlignText(seg.text);
        if (t.includes(head)) return Math.max(0, seg.start);
        if (head.length > 8 && t.includes(head.slice(0, 8))) {
            return Math.max(0, seg.start);
        }
        if (words[0] && words[0].length > 3 && t.includes(words[0])) {
            return Math.max(0, seg.start);
        }
    }

    const aligned = alignParagraphsToWhisperSegments(paragraphs, segments);
    const row0 = aligned.find((row) => row.index === 0);
    if (row0 && row0.startSec > 2) return row0.startSec;

    return 0;
}

/** Scale paragraph timings into the content window after instructions. */
export function buildIntroAdjustedParagraphTimeline(
    paragraphs: TranscriptParagraph[],
    durationSec: number,
    speechStartSec: number,
): ListeningTranscriptParagraphTiming[] {
    if (!paragraphs.length || !Number.isFinite(durationSec) || durationSec <= 0) {
        return [];
    }
    const offset = Math.max(
        0,
        Math.min(speechStartSec, durationSec * 0.45),
    );
    const contentDur = Math.max(durationSec - offset, 1);
    const inner = buildProportionalParagraphTimeline(paragraphs, contentDur);
    return inner.map((row) => ({
        index: row.index,
        startSec: row.startSec + offset,
        endSec: row.endSec + offset,
    }));
}

/**
 * Rebuild paragraph windows using Whisper answer times as anchors.
 * Fixes drift from pure character-proportional timing.
 */
export function buildAnswerAnchoredParagraphTimeline(
    paragraphs: TranscriptParagraph[],
    marks: TranscriptAnswerMark[],
    answerTimeline: ListeningTranscriptAnswerTiming[],
    durationSec: number,
): ListeningTranscriptParagraphTiming[] {
    if (!paragraphs.length || !Number.isFinite(durationSec) || durationSec <= 0) {
        return [];
    }

    const paraStarts: number[] = [];
    let totalChars = 0;
    for (const p of paragraphs) {
        paraStarts.push(totalChars);
        totalChars += Math.max(normalizeAlignText(p.plainText).length, 1);
    }

    const answerByQ = new Map(answerTimeline.map((row) => [row.qNum, row]));
    const anchors: { char: number; time: number }[] = [{ char: 0, time: 0 }];

    for (const mark of marks) {
        const answer = answerByQ.get(mark.qNum);
        if (!answer) continue;
        const globalChar = (paraStarts[mark.paragraphIndex] ?? 0) + mark.charStart;
        anchors.push({ char: globalChar, time: answer.startSec });
    }

    anchors.push({ char: totalChars, time: durationSec });
    anchors.sort((a, b) => a.char - b.char || a.time - b.time);

    const merged: { char: number; time: number }[] = [];
    for (const anchor of anchors) {
        const last = merged[merged.length - 1];
        if (!last) {
            merged.push({ ...anchor });
            continue;
        }
        if (anchor.char === last.char) {
            last.time = anchor.time;
            continue;
        }
        if (anchor.time < last.time) continue;
        merged.push({ ...anchor });
    }

    const charToSec = (char: number): number => {
        if (!merged.length) return 0;
        if (char <= merged[0]!.char) return merged[0]!.time;
        for (let i = 1; i < merged.length; i++) {
            const lo = merged[i - 1]!;
            const hi = merged[i]!;
            if (char <= hi.char) {
                const span = Math.max(hi.char - lo.char, 1);
                const ratio = (char - lo.char) / span;
                return lo.time + ratio * (hi.time - lo.time);
            }
        }
        return merged[merged.length - 1]!.time;
    };

    const out: ListeningTranscriptParagraphTiming[] = [];
    for (let i = 0; i < paragraphs.length; i++) {
        const startChar = paraStarts[i]!;
        const endChar =
            i < paragraphs.length - 1 ? paraStarts[i + 1]! : totalChars;
        const startSec = charToSec(startChar);
        let endSec = charToSec(endChar);
        endSec = Math.max(endSec, startSec + 0.25);
        out.push({ index: paragraphs[i]!.index, startSec, endSec });
    }

    for (let i = 1; i < out.length; i++) {
        const prev = out[i - 1]!;
        const row = out[i]!;
        if (row.startSec < prev.endSec) {
            row.startSec = prev.endSec;
        }
        if (row.endSec < row.startSec + 0.25) {
            row.endSec = row.startSec + 0.25;
        }
    }

    const last = out[out.length - 1];
    if (last && last.endSec > durationSec) {
        last.endSec = durationSec;
    }

    return out;
}

/** Active playback window — sentence when available, else word. */
export function getAnswerActiveWindow(
    row: ListeningTranscriptAnswerTiming,
): { startSec: number; endSec: number } {
    return {
        startSec: row.sentenceStartSec ?? row.startSec,
        endSec: row.sentenceEndSec ?? row.endSec,
    };
}

export function findActiveAnswerQNumsAtTime(
    timeline: ListeningTranscriptAnswerTiming[],
    timeSec: number,
    padSec = 0.08,
): number[] {
    if (!timeline.length || !Number.isFinite(timeSec)) return [];
    const active: number[] = [];
    for (const row of timeline) {
        const { startSec, endSec } = getAnswerActiveWindow(row);
        if (
            timeSec >= startSec - padSec &&
            timeSec <= endSec + padSec
        ) {
            active.push(row.qNum);
        }
    }
    return active;
}

export function findParagraphIndexAtTime(
    timeline: ListeningTranscriptParagraphTiming[],
    timeSec: number,
): number {
    if (!timeline.length || !Number.isFinite(timeSec)) return -1;
    let found = -1;
    let lastStarted = -1;
    for (const row of timeline) {
        if (row.startSec <= timeSec + 0.05) {
            lastStarted = row.index;
        }
        const endPad =
            row.index === timeline[timeline.length - 1]!.index ? 0.12 : 0;
        if (timeSec >= row.startSec && timeSec < row.endSec + endPad) {
            found = row.index;
            break;
        }
    }
    return found >= 0 ? found : lastStarted;
}
