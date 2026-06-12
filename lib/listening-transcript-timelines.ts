import { listeningTranscriptTimelines } from "./listening-transcript-timelines-generated/timelines";
import type {
    ListeningTranscriptAnswerTiming,
    ListeningTranscriptParagraphTiming,
    ListeningTranscriptPartTimeline,
} from "./listening-transcript-timeline-types";
import {
    buildProportionalAnswerTimeline,
    extractAnswerMarksFromTranscriptHtml,
    extractParagraphsFromTranscriptHtml,
    findParagraphIndexAtTime,
} from "./listening-transcript-align";

export type {
    ListeningTranscriptAnswerTiming,
    ListeningTranscriptParagraphTiming,
    ListeningTranscriptPartTimeline,
};

function timelineKey(setId: string, testId: string, part: number): string {
    return `${setId}:${testId}|${part}`;
}

export function getListeningTranscriptTimeline(
    setId: string,
    testId: string,
    part: number,
): ListeningTranscriptPartTimeline | undefined {
    return listeningTranscriptTimelines[timelineKey(setId, testId, part)];
}

export function getListeningParagraphTimings(
    setId: string,
    testId: string,
    part: number,
): ListeningTranscriptParagraphTiming[] {
    return getListeningTranscriptTimeline(setId, testId, part)?.paragraphs ?? [];
}

/** Stored Whisper/proportional answer times, or computed from transcript HTML. */
export function getListeningAnswerTimings(
    setId: string,
    testId: string,
    part: number,
    transcriptHtml?: string,
): ListeningTranscriptAnswerTiming[] {
    const stored = getListeningTranscriptTimeline(setId, testId, part)?.answers;
    if (stored?.length) return stored;
    if (!transcriptHtml) return [];
    const paragraphs = extractParagraphsFromTranscriptHtml(transcriptHtml);
    const marks = extractAnswerMarksFromTranscriptHtml(transcriptHtml);
    const paragraphTimeline = getListeningParagraphTimings(setId, testId, part);
    return buildProportionalAnswerTimeline(
        marks,
        paragraphs,
        paragraphTimeline,
    );
}

export function findListeningParagraphAtTime(
    setId: string,
    testId: string,
    part: number,
    timeSec: number,
): number {
    const rows = getListeningParagraphTimings(setId, testId, part);
    return findParagraphIndexAtTime(rows, timeSec);
}
