import { listeningAudioDurations } from "./listening-playback-generated/durations";
import { listeningAnswerTimelines } from "./listening-playback-generated/answers";
import { listeningParagraphTimelines } from "./listening-playback-generated/paragraphs";
import type { ListeningTranscriptAnswerTiming } from "./listening-transcript-timeline-types";
import type { ListeningTranscriptParagraphTiming } from "./listening-transcript-timeline-types";
import {
    buildAnswerAnchoredParagraphTimeline,
    buildMergedAnswerTimeline,
    buildProportionalParagraphTimeline,
    extractAnswerMarksFromTranscriptHtml,
    extractParagraphsFromTranscriptHtml,
    isHealthyParagraphTimeline,
    isMonotonicParagraphTimeline,
    repairParagraphTimeline,
} from "./listening-transcript-align";

function timelineKey(setId: string, testId: string, part: number): string {
    return `${setId}:${testId}|${part}`;
}

export function getListeningAudioDurationSec(
    setId: string,
    testId: string,
    part: number,
): number | undefined {
    return listeningAudioDurations[timelineKey(setId, testId, part)];
}

/** Build sync timelines from the transcript HTML actually shown in the UI. */
export function buildListeningPlaybackTimelines(
    transcriptHtml: string,
    durationSec: number,
    setId: string,
    testId: string,
    part: number,
): {
    paragraphTimeline: ListeningTranscriptParagraphTiming[];
    answerTimeline: ListeningTranscriptAnswerTiming[];
} {
    const paragraphs = extractParagraphsFromTranscriptHtml(transcriptHtml);
    const marks = extractAnswerMarksFromTranscriptHtml(transcriptHtml);

    const key = timelineKey(setId, testId, part);
    const storedAnswers = listeningAnswerTimelines[key];
    const storedParagraphs = listeningParagraphTimelines[key];

    const useWhisperParagraphs =
        Boolean(storedParagraphs?.length) &&
        storedParagraphs.length === paragraphs.length &&
        isMonotonicParagraphTimeline(storedParagraphs);

    let paragraphTimeline: ListeningTranscriptParagraphTiming[];
    if (useWhisperParagraphs && storedParagraphs) {
        paragraphTimeline = isHealthyParagraphTimeline(
            storedParagraphs,
            durationSec,
        )
            ? storedParagraphs
            : repairParagraphTimeline(
                  paragraphs,
                  storedParagraphs,
                  durationSec,
              );
    } else if (storedAnswers?.length) {
        paragraphTimeline = buildAnswerAnchoredParagraphTimeline(
            paragraphs,
            marks,
            storedAnswers,
            durationSec,
        );
    } else {
        paragraphTimeline = buildProportionalParagraphTimeline(
            paragraphs,
            durationSec,
        );
    }

    const answerTimeline = buildMergedAnswerTimeline(
        marks,
        paragraphs,
        paragraphTimeline,
        storedAnswers,
    );

    return { paragraphTimeline, answerTimeline };
}
