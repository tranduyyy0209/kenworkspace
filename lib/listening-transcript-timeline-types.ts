/** Timeline entry for one transcript paragraph (`<p>`). */
export type ListeningTranscriptParagraphTiming = {
    index: number;
    startSec: number;
    endSec: number;
};

/** When an answer word/phrase is spoken in the audio (question number). */
export type ListeningTranscriptAnswerTiming = {
    qNum: number;
    startSec: number;
    endSec: number;
    /** Answer text from transcript mark. */
    answer?: string;
    /** Full sentence (`<p>`) containing the answer. */
    sentence?: string;
    /** Sentence window — used for click-to-seek. */
    sentenceStartSec?: number;
    sentenceEndSec?: number;
    /** word | sentence | proportional */
    alignMethod?: "word" | "sentence" | "proportional";
};

export type ListeningTranscriptPartTimeline = {
    /** `proportional` | `whisper` */
    method: "proportional" | "whisper";
    durationSec: number;
    /** Seconds of examiner instructions before transcript speech begins. */
    speechStartSec?: number;
    paragraphs: ListeningTranscriptParagraphTiming[];
    /** Word-level answer marks — from Whisper or proportional fallback. */
    answers?: ListeningTranscriptAnswerTiming[];
    /**
     * Each transcript sentence's [start, end] from the Mac's Whisper word timings,
     * in splitTranscriptSentences order (added by /api/ielts-test-data).
     */
    sentences?: ([number, number] | null)[];
};

/** Key: `cambridge-18:test-3|2` (setId:testId|part). */
export type ListeningTranscriptTimelineMap = Record<
    string,
    ListeningTranscriptPartTimeline
>;
