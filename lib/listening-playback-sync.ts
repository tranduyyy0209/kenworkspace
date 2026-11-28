import { fetchIeltsTestData, isBrowser } from "./ielts-test-data-client";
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

let durationsCache: Record<string, number> | null = null;
let durationsPromise: Promise<Record<string, number>> | null = null;
function loadDurations(): Promise<Record<string, number>> {
    if (durationsCache) return Promise.resolve(durationsCache);
    if (!durationsPromise) {
        durationsPromise = import("./listening-playback-generated/durations").then((m) => {
            durationsCache = m.listeningAudioDurations as Record<string, number>;
            return durationsCache;
        });
    }
    return durationsPromise;
}

/** One test's slice from /api/ielts-test-data (browser). */
type PlaybackSlice = {
    answers: Record<string, unknown>;
    paragraphs: Record<string, unknown>;
    durations: Record<string, number>;
};

type PlaybackData = {
    answers: Record<string, unknown>;
    paragraphs: Record<string, unknown>;
};
let playbackDataCache: PlaybackData | null = null;
let playbackDataPromise: Promise<PlaybackData> | null = null;
function loadPlaybackData(): Promise<PlaybackData> {
    if (playbackDataCache) return Promise.resolve(playbackDataCache);
    if (!playbackDataPromise) {
        playbackDataPromise = Promise.all([
            import("./listening-playback-generated/answers"),
            import("./listening-playback-generated/paragraphs"),
        ]).then(([a, p]) => {
            playbackDataCache = {
                answers: a.listeningAnswerTimelines as Record<string, unknown>,
                paragraphs: p.listeningParagraphTimelines as Record<string, unknown>,
            };
            return playbackDataCache;
        });
    }
    return playbackDataPromise;
}

export async function getListeningAudioDurationSec(
    setId: string,
    testId: string,
    part: number,
): Promise<number | undefined> {
    const key = timelineKey(setId, testId, part);
    if (isBrowser()) {
        const slice = await fetchIeltsTestData<PlaybackSlice>("listening-playback", setId, testId);
        return slice?.durations[key];
    }
    const durations = await loadDurations();
    return durations[key];
}

export async function buildListeningPlaybackTimelines(
    transcriptHtml: string,
    durationSec: number,
    setId: string,
    testId: string,
    part: number,
): Promise<{
    paragraphTimeline: ListeningTranscriptParagraphTiming[];
    answerTimeline: ListeningTranscriptAnswerTiming[];
}> {
    const paragraphs = extractParagraphsFromTranscriptHtml(transcriptHtml);
    const marks = extractAnswerMarksFromTranscriptHtml(transcriptHtml);

    const key = timelineKey(setId, testId, part);
    const { answers: answerTimelines, paragraphs: paragraphTimelines } = isBrowser()
        ? ((await fetchIeltsTestData<PlaybackSlice>("listening-playback", setId, testId)) ?? {
              answers: {},
              paragraphs: {},
          })
        : await loadPlaybackData();
    const storedAnswers = (answerTimelines as Record<string, ListeningTranscriptAnswerTiming[]>)[key];
    const storedParagraphs = (paragraphTimelines as Record<string, ListeningTranscriptParagraphTiming[]>)[key];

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
