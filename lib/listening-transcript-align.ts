import type {
    ListeningTranscriptAnswerTiming,
    ListeningTranscriptParagraphTiming,
} from "./listening-transcript-timeline-types";
import {
    fuzzyFindInNormText,
    normalizeAlignText,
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

export function findActiveAnswerQNumsAtTime(
    timeline: ListeningTranscriptAnswerTiming[],
    timeSec: number,
    padSec = 0.08,
): number[] {
    if (!timeline.length || !Number.isFinite(timeSec)) return [];
    const active: number[] = [];
    for (const row of timeline) {
        if (
            timeSec >= row.startSec - padSec &&
            timeSec <= row.endSec + padSec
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
    for (const row of timeline) {
        const endPad =
            row.index === timeline[timeline.length - 1]!.index ? 0.12 : 0;
        if (timeSec >= row.startSec && timeSec < row.endSec + endPad) {
            found = row.index;
            break;
        }
    }
    return found;
}
