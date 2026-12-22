/**
 * Transcript → sentences for Dictation and Shadowing. Shared with
 * scripts/listening-words/build.ts, which times each sentence from Whisper's
 * word timings: the two must split sentences the same way, since the times are
 * matched to sentences by position.
 */

export function stripHtml(html: string): string {
    return html
        .replace(/<[^>]+>/g, "")
        .replace(/&mdash;/g, "—")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&pound;/g, "£")
        .replace(/&[a-z]+;/gi, " ")
        .replace(/\s+/g, " ")
        .trim();
}

/** Strip "SPEAKER NAME: " label and embedded IELTS question-number markers (e.g. fish1 → fish). */
export function cleanSentenceText(text: string): string {
    return text
        .replace(/^[A-Z][A-Z0-9\s/'-]+:\s*/, "")
        .replace(/([a-zA-Z])(\d{1,2})(?=[^a-zA-Z0-9]|$)/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
}

export type Sentence = {
    text: string;
    /** Audio window start: the sentence's own, or its paragraph's when not timed alone. */
    startSec: number;
    /** Audio window end. */
    endSec: number;
};

/** Every sentence of one part, in order, with the index of its paragraph. */
export function splitTranscriptSentences(html: string, part: number): { text: string; pIdx: number }[] {
    if (!html) return [];
    const partMatch = html.match(
        new RegExp(`id="ielts-listening-transcript-${part}"[^>]*>([\\s\\S]*?)<\\/div>`),
    );
    if (!partMatch?.[1]) return [];
    const pRe = /<p>([\s\S]*?)<\/p>/g;
    const out: { text: string; pIdx: number }[] = [];
    let pIdx = 0;
    let m: RegExpExecArray | null;
    while ((m = pRe.exec(partMatch[1])) !== null) {
        const rawText = stripHtml(m[1] ?? "");
        // Separator lines (—————) keep their paragraph index.
        if (rawText && !/^[-—\s]+$/.test(rawText)) {
            const cleaned = cleanSentenceText(rawText);
            const subs = cleaned
                .split(/(?<=[.!?])\s+/)
                .map((s) => s.trim())
                .filter((s) => s.length > 3);
            for (const text of subs.length ? subs : cleaned ? [cleaned] : []) out.push({ text, pIdx });
        }
        pIdx++;
    }
    return out;
}

/** One sentence's audio window from Whisper words ([start, end]), or null when not found. */
export type SentenceTime = [number, number] | null;

/**
 * Sentences with their audio window. With per-sentence times (generated from
 * Whisper words, same order as {@link splitTranscriptSentences}) each sentence
 * gets its own window; otherwise all sentences of a paragraph share the
 * paragraph's, and paragraphs with a broken (≤0.5 s) or very long (>25 s,
 * examiner instructions) window are left out.
 */
export function parseTranscriptSentences(
    html: string,
    part: number,
    paragraphTimings: Array<{ index: number; startSec: number; endSec: number }>,
    sentenceTimes?: SentenceTime[] | null,
): Sentence[] {
    const all = splitTranscriptSentences(html, part);
    if (sentenceTimes && sentenceTimes.length === all.length) {
        const out: Sentence[] = [];
        all.forEach((s, i) => {
            const t = sentenceTimes[i];
            if (t && t[1] - t[0] > 0.3) out.push({ text: s.text, startSec: t[0], endSec: t[1] });
        });
        if (out.length >= all.length * 0.6) return out;
    }
    const result: Sentence[] = [];
    for (const s of all) {
        const timing = paragraphTimings.find((p) => p.index === s.pIdx);
        if (!timing) continue;
        const dur = timing.endSec - timing.startSec;
        if (dur > 0.5 && dur <= 25) result.push({ text: s.text, startSec: timing.startSec, endSec: timing.endSec });
    }
    return result;
}
