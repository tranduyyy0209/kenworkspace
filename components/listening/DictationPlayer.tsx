"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, Square } from "lucide-react";
import { compareDictation, dictationScore, type WordResult } from "@/lib/dictation-compare";
import type { ListeningTranscriptPartTimeline } from "@/lib/listening-transcript-timeline-types";

const AUDIO_BASE = "https://pub-07cb27fc21e14030b9a45e98dc04b6ee.r2.dev";

export function audioUrl(setId: string, testId: string, part: number): string {
    const book = setId.replace("cambridge-", "");
    const testNum = testId.replace("test-", "");
    return `${AUDIO_BASE}/cambridge-${book}/test-${testNum}/part-${part}.mp3`;
}

function stripHtml(html: string): string {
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
function cleanSentenceText(text: string): string {
    return text
        .replace(/^[A-Z][A-Z0-9\s/'-]+:\s*/, "")
        .replace(/([a-zA-Z])(\d{1,2})(?=[^a-zA-Z0-9]|$)/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
}

export type Sentence = {
    text: string;
    /** Audio segment start — all sub-sentences of the same paragraph share this. */
    startSec: number;
    /** Audio segment end — all sub-sentences of the same paragraph share this. */
    endSec: number;
};

/**
 * Split each paragraph into individual sentences at . ! ? boundaries.
 * All sub-sentences of the same paragraph share the paragraph audio window —
 * timing is paragraph-accurate (Whisper), not sub-sentence-accurate.
 * Paragraphs with broken duration (≤0.5s) or examiner-instruction spans (>25s) are excluded.
 */
export function parseTranscriptSentences(
    html: string,
    part: number,
    paragraphTimings: Array<{ index: number; startSec: number; endSec: number }>,
): Sentence[] {
    if (!html) return [];

    const partRe = new RegExp(
        `id="ielts-listening-transcript-${part}"[^>]*>([\\s\\S]*?)<\\/div>`,
    );
    const partMatch = html.match(partRe);
    if (!partMatch?.[1]) return [];

    const pRe = /<p>([\s\S]*?)<\/p>/g;
    const result: Sentence[] = [];
    let pIdx = 0;
    let m: RegExpExecArray | null;

    while ((m = pRe.exec(partMatch[1])) !== null) {
        const rawText = stripHtml(m[1] ?? "");

        // Skip separator lines (—————)
        if (!rawText || /^[-—\s]+$/.test(rawText)) {
            pIdx++;
            continue;
        }

        const timing = paragraphTimings.find((p) => p.index === pIdx);
        if (timing) {
            const dur = timing.endSec - timing.startSec;
            // Exclude broken alignments and long blocks that include examiner instructions
            if (dur > 0.5 && dur <= 25) {
                const cleaned = cleanSentenceText(rawText);
                // Split strictly at sentence-ending punctuation followed by whitespace
                const subs = cleaned
                    .split(/(?<=[.!?])\s+/)
                    .map((s) => s.trim())
                    .filter((s) => s.length > 3);

                for (const sub of subs.length ? subs : [cleaned]) {
                    result.push({
                        text: sub,
                        startSec: timing.startSec,
                        endSec: timing.endSec,
                    });
                }
            }
        }
        pIdx++;
    }

    return result;
}

type SentencePhase = "ready" | "playing" | "paused" | "checked";
type CheckResult = { results: WordResult[]; score: number };

type Props = {
    setId: string;
    testId: string;
    part: number;
};

export function fmt(s: number): string {
    if (!isFinite(s) || s < 0) return "0:00";
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, "0")}`;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5] as const;
type Speed = (typeof SPEEDS)[number];

export function DictationPlayer({ setId, testId, part }: Props) {
    // Only this test's transcript and timings, fetched on demand (they used
    // to be bundled for every test: ~1.8 MB of JS on this page).
    const [testData, setTestData] = useState<{
        key: string;
        html: string;
        timelines: Record<string, ListeningTranscriptPartTimeline>;
    } | null>(null);
    const dataKey = `${setId}:${testId}`;
    useEffect(() => {
        let alive = true;
        const q = (kind: string) =>
            fetch(`/api/ielts-test-data?kind=${kind}&setId=${encodeURIComponent(setId)}&testId=${encodeURIComponent(testId)}`)
                .then((r) => (r.ok ? r.json() : { data: null }))
                .then((d: { data?: unknown }) => d.data ?? null)
                .catch(() => null);
        void Promise.all([q("listening-transcript"), q("listening-timeline")]).then(([html, timelines]) => {
            if (!alive) return;
            setTestData({
                key: dataKey,
                html: typeof html === "string" ? html : "",
                timelines: (timelines ?? {}) as Record<string, ListeningTranscriptPartTimeline>,
            });
        });
        return () => {
            alive = false;
        };
    }, [setId, testId, dataKey]);
    const loaded = testData?.key === dataKey ? testData : null;
    const timeline = loaded?.timelines[String(part)];

    const sentences = useMemo(() => {
        if (!loaded || !timeline?.paragraphs) return [];
        return parseTranscriptSentences(loaded.html, part, timeline.paragraphs);
    }, [loaded, part, timeline]);

    const [idx, setIdx] = useState(0);
    const [input, setInput] = useState("");
    const [phase, setPhase] = useState<SentencePhase>("ready");
    const [checked, setChecked] = useState<CheckResult | null>(null);
    const [speed, setSpeed] = useState<Speed>(1);
    const [currentSec, setCurrentSec] = useState(0);
    const [playCount, setPlayCount] = useState(0);

    const audioRef = useRef<HTMLAudioElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const rafRef = useRef<number>(0);
    const seekBarRef = useRef<HTMLDivElement>(null);
    const transcriptListRef = useRef<HTMLDivElement>(null);
    const sentenceItemRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const hasAutoPlayed = useRef(false);

    const current = sentences[idx];
    const src = audioUrl(setId, testId, part);

    const clearStop = () => {
        if (stopTimerRef.current) clearTimeout(stopTimerRef.current);
        stopTimerRef.current = null;
        cancelAnimationFrame(rafRef.current);
    };

    const startProgressRaf = useCallback(() => {
        const audio = audioRef.current;
        if (!audio) return;
        const tick = () => {
            setCurrentSec(audio.currentTime);
            rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
    }, []);

    const playCurrent = useCallback(
        (sentence: Sentence) => {
            const audio = audioRef.current;
            if (!audio) return;
            clearStop();
            audio.playbackRate = speed;
            audio.currentTime = sentence.startSec;
            void audio.play();
            setPhase("playing");
            setPlayCount((c) => c + 1);
            startProgressRaf();
            const dur = (sentence.endSec - sentence.startSec) / speed;
            stopTimerRef.current = setTimeout(() => {
                audio.pause();
                setPhase("paused");
                cancelAnimationFrame(rafRef.current);
                setCurrentSec(sentence.endSec);
                setTimeout(() => inputRef.current?.focus(), 60);
            }, (dur + 0.4) * 1000);
        },
        [speed, startProgressRaf],
    );

    // Reset on sentence change
    useEffect(() => {
        clearStop();
        setInput("");
        setPhase("ready");
        setChecked(null);
        setPlayCount(0);
        if (current) setCurrentSec(current.startSec);
    }, [idx, current]);

    useEffect(() => () => clearStop(), []);

    // Auto-play when navigating after the first interaction
    useEffect(() => {
        if (!current) return;
        if (!hasAutoPlayed.current) {
            hasAutoPlayed.current = true;
            return;
        }
        playCurrent(current);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [idx]);

    // Auto-scroll transcript list to current sentence
    useEffect(() => {
        const el = sentenceItemRefs.current[idx];
        if (el) {
            el.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
    }, [idx]);

    const scheduleStop = useCallback(
        (fromSec: number) => {
            const audio = audioRef.current;
            if (!audio || !current) return;
            if (stopTimerRef.current) clearTimeout(stopTimerRef.current);
            const remaining = (current.endSec - fromSec) / speed;
            stopTimerRef.current = setTimeout(() => {
                audio.pause();
                setPhase("paused");
                cancelAnimationFrame(rafRef.current);
                setCurrentSec(current.endSec);
                setTimeout(() => inputRef.current?.focus(), 60);
            }, (remaining + 0.4) * 1000);
        },
        [current, speed],
    );

    const handlePlayPause = useCallback(() => {
        const audio = audioRef.current;
        if (!audio || !current) return;
        if (phase === "playing") {
            clearStop();
            audio.pause();
            setPhase("paused");
            cancelAnimationFrame(rafRef.current);
        } else {
            const resumeFrom = phase === "paused" ? currentSec : current.startSec;
            clearStop();
            audio.playbackRate = speed;
            audio.currentTime = resumeFrom;
            void audio.play();
            setPhase("playing");
            setPlayCount((c) => c + 1);
            startProgressRaf();
            scheduleStop(resumeFrom);
        }
    }, [phase, current, currentSec, speed, startProgressRaf, scheduleStop]);

    const handleStop = useCallback(() => {
        const audio = audioRef.current;
        if (!audio || !current) return;
        clearStop();
        audio.pause();
        audio.currentTime = current.startSec;
        setCurrentSec(current.startSec);
        setPhase("ready");
        cancelAnimationFrame(rafRef.current);
    }, [current]);

    const handleRewind = useCallback(() => {
        const audio = audioRef.current;
        if (!audio || !current) return;
        const newTime = Math.max(current.startSec, currentSec - 5);
        audio.currentTime = newTime;
        setCurrentSec(newTime);
        if (phase === "playing") scheduleStop(newTime);
    }, [current, currentSec, phase, scheduleStop]);

    const handleCheck = useCallback(() => {
        if (!current || !input.trim()) return;
        const results = compareDictation(current.text, input);
        const score = dictationScore(results);
        setChecked({ results, score });
        setPhase("checked");
    }, [current, input]);

    const handleSkip = () => {
        if (idx < sentences.length - 1) {
            hasAutoPlayed.current = true;
            setIdx((i) => i + 1);
        }
    };

    const goNext = useCallback(() => {
        if (idx < sentences.length - 1) {
            hasAutoPlayed.current = true;
            setIdx((i) => i + 1);
        }
    }, [idx, sentences.length]);

    const goPrev = () => {
        if (idx > 0) {
            hasAutoPlayed.current = true;
            setIdx((i) => i - 1);
        }
    };

    const jumpTo = (i: number) => {
        hasAutoPlayed.current = true;
        setIdx(i);
    };

    const handleRetry = () => {
        setInput("");
        setChecked(null);
        setPhase("paused");
        setTimeout(() => inputRef.current?.focus(), 60);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (phase !== "checked") handleCheck();
            else goNext();
        }
    };

    // Seek bar click
    const handleSeekClick = (e: React.MouseEvent<HTMLDivElement>) => {
        const bar = seekBarRef.current;
        const audio = audioRef.current;
        if (!bar || !audio || !current) return;
        const rect = bar.getBoundingClientRect();
        const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const newTime = current.startSec + pct * (current.endSec - current.startSec);
        audio.currentTime = newTime;
        setCurrentSec(newTime);
        if (phase === "playing") scheduleStop(newTime);
    };

    if (!loaded) {
        return (
            <div className="rounded-xl border border-zinc-200 bg-white p-6 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                Loading the transcript…
            </div>
        );
    }

    if (!timeline || sentences.length === 0) {
        return (
            <div className="rounded-xl border border-zinc-200 bg-white p-6 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                No dictation data available for this test part.
            </div>
        );
    }

    const segStart = current?.startSec ?? 0;
    const segEnd = current?.endSec ?? 1;
    const segDur = Math.max(0.1, segEnd - segStart);
    const pct = Math.min(1, Math.max(0, (currentSec - segStart) / segDur));

    return (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
            {/* Hidden audio */}
            <audio ref={audioRef} src={src} preload="metadata" />

            {/* Left: Dictation */}
            <div className="flex flex-col gap-3">
                {/* Nav */}
                <div className="flex items-center justify-between">
                    <button
                        type="button"
                        onClick={goPrev}
                        disabled={idx === 0}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm text-zinc-600 transition hover:bg-zinc-100 disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-zinc-800"
                    >
                        <ChevronLeft className="h-4 w-4" />
                        Prev
                    </button>
                    <span className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                        {idx + 1} / {sentences.length}
                    </span>
                    <button
                        type="button"
                        onClick={goNext}
                        disabled={idx === sentences.length - 1}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm text-zinc-600 transition hover:bg-zinc-100 disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-zinc-800"
                    >
                        Next
                        <ChevronRight className="h-4 w-4" />
                    </button>
                </div>

                {/* Main card */}
                <div className="rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                    {/* Audio controls */}
                    <div className="flex items-center gap-2 border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
                        {/* Rewind 5s */}
                        <button
                            type="button"
                            onClick={handleRewind}
                            disabled={playCount === 0}
                            title="Rewind 5s"
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-zinc-500 transition hover:bg-zinc-100 disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-zinc-800"
                        >
                            <RotateCcw className="h-3.5 w-3.5" />
                        </button>

                        {/* Play/Pause */}
                        <button
                            type="button"
                            onClick={handlePlayPause}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white transition hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400"
                            aria-label={phase === "playing" ? "Pause" : "Play"}
                        >
                            {phase === "playing" ? (
                                <Pause className="h-3.5 w-3.5 fill-white" />
                            ) : (
                                <Play className="h-3.5 w-3.5 fill-white" />
                            )}
                        </button>

                        {/* Stop */}
                        <button
                            type="button"
                            onClick={handleStop}
                            disabled={playCount === 0}
                            title="Stop"
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-zinc-500 transition hover:bg-zinc-100 disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-zinc-800"
                        >
                            <Square className="h-3 w-3 fill-current" />
                        </button>

                        {/* Seekable progress bar */}
                        <div className="flex flex-1 flex-col gap-0.5">
                            <div
                                ref={seekBarRef}
                                onClick={handleSeekClick}
                                className="h-2 w-full cursor-pointer overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700"
                            >
                                <div
                                    className="pointer-events-none h-full rounded-full bg-blue-500"
                                    style={{ width: `${pct * 100}%` }}
                                />
                            </div>
                            <div className="flex justify-between text-[10px] text-zinc-400 dark:text-zinc-500">
                                <span>{fmt(Math.max(0, currentSec - segStart))}</span>
                                <span>{fmt(segDur)}</span>
                            </div>
                        </div>

                        {/* Speed */}
                        <select
                            value={speed}
                            onChange={(e) => setSpeed(Number(e.target.value) as Speed)}
                            className="h-7 rounded-md border border-zinc-200 bg-white px-1.5 text-xs text-zinc-700 outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                            aria-label="Playback speed"
                        >
                            {SPEEDS.map((s) => (
                                <option key={s} value={s}>{s}x</option>
                            ))}
                        </select>

                        {playCount > 0 && (
                            <span className="text-[10px] text-zinc-400 dark:text-zinc-500">×{playCount}</span>
                        )}
                    </div>

                    {/* Input / result */}
                    <div className="p-4">
                        {phase !== "checked" ? (
                            <>
                                <textarea
                                    ref={inputRef}
                                    value={input}
                                    onChange={(e) => setInput(e.target.value)}
                                    onKeyDown={handleKeyDown}
                                    rows={3}
                                    placeholder="Type what you hear…"
                                    className="w-full resize-none rounded-xl border border-zinc-200 bg-zinc-50/60 px-4 py-3 text-sm leading-relaxed text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100 dark:border-zinc-700 dark:bg-zinc-950/50 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-blue-500 dark:focus:bg-zinc-900/60"
                                />
                                <div className="mt-3 flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={handleCheck}
                                        disabled={!input.trim()}
                                        className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50 dark:bg-blue-500 dark:hover:bg-blue-400"
                                    >
                                        Check
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleSkip}
                                        disabled={idx === sentences.length - 1}
                                        className="rounded-lg border border-zinc-200 bg-white px-5 py-2 text-sm font-medium text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                                    >
                                        Skip
                                    </button>
                                </div>
                            </>
                        ) : (
                            checked && (
                                <div className="space-y-3">
                                    <div className="flex items-center gap-2">
                                        <span
                                            className={`text-base font-bold ${
                                                checked.score === 1
                                                    ? "text-green-600 dark:text-green-400"
                                                    : checked.score >= 0.7
                                                      ? "text-yellow-600 dark:text-yellow-400"
                                                      : "text-red-600 dark:text-red-400"
                                            }`}
                                        >
                                            {Math.round(checked.score * 100)}%
                                        </span>
                                        <span className="text-sm text-zinc-500 dark:text-zinc-400">
                                            {checked.score === 1
                                                ? "Perfect!"
                                                : checked.score >= 0.9
                                                  ? "Almost perfect!"
                                                  : checked.score >= 0.7
                                                    ? "Good effort"
                                                    : "Keep practicing"}
                                        </span>
                                    </div>

                                    {/* Word diff */}
                                    <div className="rounded-xl border border-zinc-100 bg-zinc-50/60 p-4 text-sm leading-8 dark:border-zinc-800 dark:bg-zinc-950/40">
                                        {checked.results.map((r, i) => {
                                            if (r.status === "correct") {
                                                return (
                                                    <span key={i} className="text-green-700 dark:text-green-400">
                                                        {r.given}{" "}
                                                    </span>
                                                );
                                            }
                                            if (r.status === "wrong" && r.expected && r.given) {
                                                return (
                                                    <span key={i}>
                                                        <span className="rounded bg-red-100 px-0.5 text-red-700 line-through dark:bg-red-900/30 dark:text-red-400">
                                                            {r.given}
                                                        </span>
                                                        <span className="ml-0.5 rounded bg-green-100 px-0.5 text-green-700 dark:bg-green-900/30 dark:text-green-400">
                                                            {r.expected}
                                                        </span>{" "}
                                                    </span>
                                                );
                                            }
                                            if (r.status === "wrong" && !r.expected) {
                                                return (
                                                    <span key={i} className="rounded bg-red-100 px-0.5 text-red-700 line-through dark:bg-red-900/30 dark:text-red-400">
                                                        {r.given}{" "}
                                                    </span>
                                                );
                                            }
                                            return (
                                                <span key={i} className="rounded bg-yellow-100 px-0.5 text-yellow-700 underline decoration-dashed dark:bg-yellow-900/20 dark:text-yellow-400">
                                                    {r.expected}{" "}
                                                </span>
                                            );
                                        })}
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={handleRetry}
                                            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                                        >
                                            <RotateCcw className="h-3.5 w-3.5" />
                                            Retry
                                        </button>
                                        <button
                                            type="button"
                                            onClick={goNext}
                                            disabled={idx === sentences.length - 1}
                                            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                                        >
                                            Next
                                            <ChevronRight className="h-3.5 w-3.5" />
                                        </button>
                                    </div>
                                </div>
                            )
                        )}
                    </div>
                </div>
            </div>

            {/* Right: Full transcript list */}
            <div
                ref={transcriptListRef}
                className="hidden max-h-[480px] overflow-y-auto rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900 lg:block"
            >
                <div className="sticky top-0 border-b border-zinc-100 bg-white px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-900">
                    <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                        Full Transcript
                    </p>
                </div>
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {sentences.map((s, i) => (
                        <button
                            key={i}
                            ref={(el) => { sentenceItemRefs.current[i] = el; }}
                            type="button"
                            onClick={() => jumpTo(i)}
                            className={`flex w-full items-start gap-2.5 px-3 py-2.5 text-left text-sm transition ${
                                i === idx
                                    ? "bg-blue-50 text-blue-900 dark:bg-blue-900/20 dark:text-blue-200"
                                    : "text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800/60"
                            }`}
                        >
                            <span className={`mt-0.5 shrink-0 text-[10px] font-mono ${i === idx ? "text-blue-500" : "text-zinc-400"}`}>
                                {i + 1}
                            </span>
                            <span className="leading-snug">{s.text}</span>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}
