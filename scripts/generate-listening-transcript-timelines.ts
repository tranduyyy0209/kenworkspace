/**
 * Build audio ↔ transcript paragraph timelines for all Cambridge listening tests.
 *
 *   npm run listening:align-timelines              # proportional (no API)
 *   npm run listening:align-timelines -- --whisper   # Whisper forced alignment
 */
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import OpenAI, { toFile } from "openai";
import { loadProjectEnv } from "./load-env";
import { listeningSets, getListeningAudioUrls } from "../lib/listening-data";
import { getListeningTranscriptHtml } from "../lib/listening-transcripts";
import {
    alignAnswerMarksToWhisperWords,
    alignParagraphsToWhisperSegments,
    alignParagraphsToWhisperWords,
    buildMergedAnswerTimeline,
    buildProportionalAnswerTimeline,
    buildProportionalParagraphTimeline,
    extractAnswerMarksFromTranscriptHtml,
    extractParagraphsFromTranscriptHtml,
    isHealthyParagraphTimeline,
    repairParagraphTimeline,
} from "../lib/listening-transcript-align";
import { getAudioDurationSecFromFile } from "./listening-audio-duration";
import type { ListeningTranscriptTimelineMap } from "../lib/listening-transcript-timeline-types";

loadProjectEnv();

const useWhisper = process.argv.includes("--whisper");
const rebuildPlayback = process.argv.includes("--rebuild-playback");
const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const onlyKey = onlyArg?.slice("--only=".length);
const cacheDir = resolve(process.cwd(), ".cache/listening-audio");
const outPath = resolve(
    process.cwd(),
    "lib/listening-transcript-timelines-generated/timelines.ts",
);

type WhisperVerbose = {
    duration?: number;
    segments?: { start: number; end: number; text: string }[];
    words?: { word: string; start: number; end: number }[];
};

async function fetchAudioToCache(url: string): Promise<string | null> {
    const safeName = url.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-180);
    const cacheFile = resolve(cacheDir, safeName);
    if (existsSync(cacheFile)) {
        return cacheFile;
    }
    try {
        const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
        if (!res.ok) return null;
        const buf = Buffer.from(await res.arrayBuffer());
        mkdirSync(cacheDir, { recursive: true });
        writeFileSync(cacheFile, buf);
        return cacheFile;
    } catch {
        return null;
    }
}

async function whisperAlign(
    openai: OpenAI,
    cacheFile: string,
    filename: string,
): Promise<WhisperVerbose | null> {
    try {
        const file = await toFile(readFileSync(cacheFile), filename, {
            type: "audio/mpeg",
        });
        const verbose = await openai.audio.transcriptions.create({
            file,
            model: "whisper-1",
            language: "en",
            response_format: "verbose_json",
            timestamp_granularities: ["word", "segment"],
        });
        return verbose as WhisperVerbose;
    } catch (err) {
        console.warn("  whisper failed:", err instanceof Error ? err.message : err);
        return null;
    }
}

function loadExistingPlayback<T extends Record<string, unknown>>(
    filename: string,
    exportName: string,
): T {
    const path = resolve(
        process.cwd(),
        "lib/listening-playback-generated",
        filename,
    );
    if (!existsSync(path)) return {} as T;
    try {
        const src = readFileSync(path, "utf8");
        const m = src.match(
            new RegExp(
                `export const ${exportName}[^=]*=\\s*(\\{[\\s\\S]*\\})\\s+as`,
            ),
        );
        if (!m?.[1]) {
            const m2 = src.match(
                new RegExp(`export const ${exportName}[^=]*=\\s*(\\{[\\s\\S]*\\});`),
            );
            if (!m2?.[1]) return {} as T;
            return JSON.parse(m2[1]) as T;
        }
        return JSON.parse(m[1]) as T;
    } catch {
        return {} as T;
    }
}

function enrichTimelineAnswers(
    map: ListeningTranscriptTimelineMap,
): ListeningTranscriptTimelineMap {
    const out: ListeningTranscriptTimelineMap = {};
    for (const [key, val] of Object.entries(map)) {
        const sep = key.lastIndexOf("|");
        if (sep < 0) {
            out[key] = val;
            continue;
        }
        const setTest = key.slice(0, sep);
        const part = Number(key.slice(sep + 1));
        const colon = setTest.indexOf(":");
        if (colon < 0 || !Number.isFinite(part)) {
            out[key] = val;
            continue;
        }
        const setId = setTest.slice(0, colon);
        const testId = setTest.slice(colon + 1);
        const html = getListeningTranscriptHtml(setId, testId, part);
        if (!html || !val.paragraphs?.length) {
            out[key] = val;
            continue;
        }
        const marks = extractAnswerMarksFromTranscriptHtml(html);
        const paragraphs = extractParagraphsFromTranscriptHtml(html);
        const enriched = buildMergedAnswerTimeline(
            marks,
            paragraphs,
            val.paragraphs,
            val.answers,
        );
        out[key] = {
            ...val,
            ...(enriched.length
                ? {
                      answers: enriched.map((row) => ({
                          qNum: row.qNum,
                          startSec: Math.round(row.startSec * 100) / 100,
                          endSec: Math.round(row.endSec * 100) / 100,
                          ...(row.answer ? { answer: row.answer } : {}),
                          ...(row.sentence ? { sentence: row.sentence } : {}),
                          ...(row.sentenceStartSec != null
                              ? {
                                    sentenceStartSec:
                                        Math.round(row.sentenceStartSec * 100) /
                                        100,
                                }
                              : {}),
                          ...(row.sentenceEndSec != null
                              ? {
                                    sentenceEndSec:
                                        Math.round(row.sentenceEndSec * 100) /
                                        100,
                                }
                              : {}),
                          ...(row.alignMethod
                              ? { alignMethod: row.alignMethod }
                              : {}),
                      })),
                  }
                : {}),
        };
    }
    return out;
}

function writeTimelinesFile(map: ListeningTranscriptTimelineMap): void {
    const existingDurations = loadExistingPlayback<Record<string, number>>(
        "durations.ts",
        "listeningAudioDurations",
    );
    const existingAnswers = loadExistingPlayback<
        Record<string, unknown[]>
    >("answers.ts", "listeningAnswerTimelines");
    const existingParagraphs = loadExistingPlayback<
        Record<string, unknown[]>
    >("paragraphs.ts", "listeningParagraphTimelines");

    const json = JSON.stringify(map, null, 2);
    const ts = `import type { ListeningTranscriptTimelineMap } from "../listening-transcript-timeline-types";

/** Generated by \`npm run listening:align-timelines${useWhisper ? " -- --whisper" : ""}\`. */
export const listeningTranscriptTimelines: ListeningTranscriptTimelineMap = ${json} as ListeningTranscriptTimelineMap;
`;
    writeFileSync(outPath, ts, "utf8");

    const playbackDir = resolve(
        process.cwd(),
        "lib/listening-playback-generated",
    );
    mkdirSync(playbackDir, { recursive: true });
    const durations: Record<string, number> = { ...existingDurations };
    const answers: Record<string, unknown[]> = { ...existingAnswers };
    const paragraphs: Record<string, unknown[]> = { ...existingParagraphs };
    for (const [key, val] of Object.entries(map)) {
        durations[key] = val.durationSec;
        if (val.paragraphs?.length) paragraphs[key] = val.paragraphs;
        if (val.answers?.length) answers[key] = val.answers;
    }
    writeFileSync(
        resolve(playbackDir, "durations.ts"),
        `/** Generated alongside listening transcript timelines. */\nexport const listeningAudioDurations: Record<string, number> = ${JSON.stringify(durations, null, 2)};\n`,
        "utf8",
    );
    writeFileSync(
        resolve(playbackDir, "answers.ts"),
        `import type { ListeningTranscriptAnswerTiming } from "../listening-transcript-timeline-types";\n\n/** Whisper answer word timings — generated alongside timelines. */\nexport const listeningAnswerTimelines: Record<string, ListeningTranscriptAnswerTiming[]> = ${JSON.stringify(answers, null, 2)} as Record<string, ListeningTranscriptAnswerTiming[]>;\n`,
        "utf8",
    );
    writeFileSync(
        resolve(playbackDir, "paragraphs.ts"),
        `import type { ListeningTranscriptParagraphTiming } from "../listening-transcript-timeline-types";\n\n/** Paragraph timings — generated alongside timelines. */\nexport const listeningParagraphTimelines: Record<string, ListeningTranscriptParagraphTiming[]> = ${JSON.stringify(paragraphs, null, 2)} as Record<string, ListeningTranscriptParagraphTiming[]>;\n`,
        "utf8",
    );
}

function loadExistingTimelines(): ListeningTranscriptTimelineMap {
    if (!existsSync(outPath)) return {};
    try {
        const src = readFileSync(outPath, "utf8");
        const m = src.match(
            /export const listeningTranscriptTimelines[^=]*=\s*(\{[\s\S]*\})\s+as/,
        );
        if (!m?.[1]) return {};
        return JSON.parse(m[1]) as ListeningTranscriptTimelineMap;
    } catch {
        return {};
    }
}

async function main(): Promise<void> {
    if (rebuildPlayback) {
        const map = enrichTimelineAnswers(loadExistingTimelines());
        writeTimelinesFile(map);
        console.log(
            `\nRebuilt playback from ${outPath} (${Object.keys(map).length} parts)`,
        );
        return;
    }

    const openai = useWhisper
        ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
        : null;
    if (useWhisper && !process.env.OPENAI_API_KEY) {
        console.error("OPENAI_API_KEY required for --whisper");
        process.exit(1);
    }

    const map: ListeningTranscriptTimelineMap = onlyKey
        ? loadExistingTimelines()
        : {};
    let ok = 0;
    let skipped = 0;
    let failed = 0;

    for (const set of listeningSets) {
        for (const test of set.tests) {
            for (let part = 1; part <= 4; part++) {
                const key = `${set.id}:${test.id}|${part}`;
                if (onlyKey) {
                    const testPrefix = `${set.id}:${test.id}`;
                    if (!onlyKey.startsWith(testPrefix)) continue;
                    if (onlyKey.includes("|")) {
                        const wantPart = Number(onlyKey.split("|")[1]);
                        if (wantPart !== part) continue;
                    }
                }
                const html = getListeningTranscriptHtml(set.id, test.id, part);
                if (!html) {
                    skipped++;
                    continue;
                }
                const paragraphs = extractParagraphsFromTranscriptHtml(html);
                const answerMarks = extractAnswerMarksFromTranscriptHtml(html);
                if (!paragraphs.length) {
                    skipped++;
                    continue;
                }

                const urls = getListeningAudioUrls(set, test, part);
                if (!urls.length) {
                    skipped++;
                    continue;
                }

                let cacheFile: string | null = null;
                for (const url of urls) {
                    cacheFile = await fetchAudioToCache(url);
                    if (cacheFile) break;
                }
                if (!cacheFile) {
                    console.warn(`skip ${key}: no audio`);
                    failed++;
                    continue;
                }

                let durationSec =
                    (await getAudioDurationSecFromFile(cacheFile)) ?? 0;
                let method: "proportional" | "whisper" = "proportional";
                const proportionalParagraphs = buildProportionalParagraphTimeline(
                    paragraphs,
                    durationSec,
                );
                let timings = proportionalParagraphs;
                let answerTimings = buildProportionalAnswerTimeline(
                    answerMarks,
                    paragraphs,
                    proportionalParagraphs,
                );

                if (useWhisper && openai) {
                    const verbose = await whisperAlign(
                        openai,
                        cacheFile,
                        `${set.id}-${test.id}-p${part}.mp3`,
                    );
                    if (
                        typeof verbose?.duration === "number" &&
                        verbose.duration > 0
                    ) {
                        durationSec = verbose.duration;
                    }
                    if (verbose?.words?.length) {
                        const whisperParagraphs = alignParagraphsToWhisperWords(
                            paragraphs,
                            verbose.words,
                            {
                                fallbackSegments: verbose.segments,
                                minConfidence: 0.35,
                                debugKey: key,
                            },
                        );
                        if (whisperParagraphs.length) {
                            timings = whisperParagraphs;
                            method = "whisper";
                        }
                    } else if (verbose?.segments?.length) {
                        const whisperParagraphs = alignParagraphsToWhisperSegments(
                            paragraphs,
                            verbose.segments,
                        );
                        if (whisperParagraphs.length) {
                            timings = whisperParagraphs;
                            method = "whisper";
                        }
                    } else if (durationSec > 0) {
                        timings = buildProportionalParagraphTimeline(
                            paragraphs,
                            durationSec,
                        );
                    }
                    let wordTimings: ReturnType<typeof alignAnswerMarksToWhisperWords> =
                        [];
                    if (verbose?.words?.length) {
                        wordTimings = alignAnswerMarksToWhisperWords(
                            answerMarks,
                            verbose.words,
                        );
                    }
                    answerTimings = buildMergedAnswerTimeline(
                        answerMarks,
                        paragraphs,
                        timings,
                        wordTimings.length ? wordTimings : undefined,
                    );
                    if (wordTimings.length) {
                        method = "whisper";
                    }
                }

                if (!timings.length || durationSec <= 0) {
                    failed++;
                    continue;
                }

                if (
                    method === "whisper" &&
                    !isHealthyParagraphTimeline(timings, durationSec)
                ) {
                    timings = repairParagraphTimeline(
                        paragraphs,
                        timings,
                        durationSec,
                    );
                }

                map[key] = {
                    method,
                    durationSec: Math.round(durationSec * 100) / 100,
                    paragraphs: timings.map((row) => ({
                        index: row.index,
                        startSec: Math.round(row.startSec * 100) / 100,
                        endSec: Math.round(row.endSec * 100) / 100,
                    })),
                    ...(answerTimings.length
                        ? {
                              answers: answerTimings.map((row) => ({
                                  qNum: row.qNum,
                                  startSec:
                                      Math.round(row.startSec * 100) / 100,
                                  endSec: Math.round(row.endSec * 100) / 100,
                                  ...(row.answer
                                      ? { answer: row.answer }
                                      : {}),
                                  ...(row.sentence
                                      ? { sentence: row.sentence }
                                      : {}),
                                  ...(row.sentenceStartSec != null
                                      ? {
                                            sentenceStartSec:
                                                Math.round(
                                                    row.sentenceStartSec * 100,
                                                ) / 100,
                                        }
                                      : {}),
                                  ...(row.sentenceEndSec != null
                                      ? {
                                            sentenceEndSec:
                                                Math.round(
                                                    row.sentenceEndSec * 100,
                                                ) / 100,
                                        }
                                      : {}),
                                  ...(row.alignMethod
                                      ? { alignMethod: row.alignMethod }
                                      : {}),
                              })),
                          }
                        : {}),
                };
                ok++;
                console.log(
                    `ok ${key} (${method}, ${paragraphs.length} ¶, ${answerTimings.length} ans, ${durationSec.toFixed(1)}s)`,
                );
            }
        }
    }

    writeTimelinesFile(map);
    console.log(
        `\nWrote ${outPath}\n  ok=${ok} skipped=${skipped} failed=${failed} method=${useWhisper ? "whisper" : "proportional"}`,
    );
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
