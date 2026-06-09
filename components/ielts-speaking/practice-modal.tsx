"use client";
import { useI18n } from "@/components/i18n-provider";
import { Part2CueCardDisplay } from "@/components/ielts-speaking/part2-cue-card";
import { SpeakingFeedbackPanel } from "@/components/ielts-speaking/SpeakingFeedbackPanel";
import { SPEAKING_EXAM_TIMING } from "@/lib/ielts-speaking-exam-segments";
import { AddFlashcardModal } from "@/components/ielts";
import { IeltsExamLookupStack, type IeltsExamToolbarState } from "@/components/ielts/IeltsExamLookupStack";
import { InlineReviewPopup } from "@/components/ielts/InlineReviewPopup";
import type { SpeakingFeedbackResult } from "@/lib/ielts-speaking-feedback";
import type { SpeakingFluencyMetrics } from "@/lib/ielts-speaking-fluency";
import { tryMarkSpeakingDailyTaskIfPartComplete } from "@/lib/daily-ielts-speaking-part-mark";
import { isWeakBrowserTranscript } from "@/lib/ielts-speaking-browser-transcript";
import { useBrowserSpeechInput } from "@/lib/use-browser-speech-input";
import {
    acquireBoostedMicrophoneStream,
    createAudioMediaRecorder,
    DEFAULT_MIC_GAIN,
    type BoostedMicSession,
} from "@/lib/ielts-speaking-recorder";
import {
    mergeRecordingClips,
    type SpeakingRecordingClip,
} from "@/lib/ielts-speaking-recordings";
import { uploadSpeakingClipToCloud } from "@/lib/ielts-speaking-upload-clip";
import {
    addPracticeAttempt,
    fetchSpeakingClipUrl,
    getPracticeRecord,
    saveDraft,
    saveSpeakingSelection,
    type PracticeAttempt,
    type SpeakingQuestion,
} from "@/lib/ielts-speaking-storage";
import {
    Check,
    ChevronDown,
    ChevronRight,
    Mic,
    Timer,
    Trash2,
    X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
const PART2_PREP_SEC = SPEAKING_EXAM_TIMING.part2PrepSec;
const PART2_SPEAK_SEC = SPEAKING_EXAM_TIMING.part2SpeakSec;
const PART1_SPEAK_SEC = SPEAKING_EXAM_TIMING.part1AnswerSec;
const PART3_SPEAK_SEC = SPEAKING_EXAM_TIMING.part3AnswerSec;

function part13SpeakSec(part: string): number {
    return part === "3" ? PART3_SPEAK_SEC : PART1_SPEAK_SEC;
}
function formatCountdown(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
}
function formatClipDuration(sec?: number): string {
    if (sec == null || !Number.isFinite(sec) || sec <= 0)
        return "—";
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
}
type LocalTake = SpeakingRecordingClip & {
    previewUrl?: string | null;
};
type PendingBlobMeta = {
    blob: Blob;
    blobMime: string;
    fileExt: string;
};
function isLocalAudioPath(path: string | null | undefined): boolean {
    return !path || path.startsWith("local-");
}
async function hydrateTakeUrls(clips: SpeakingRecordingClip[]): Promise<LocalTake[]> {
    return Promise.all(clips.map(async (c) => ({
        ...c,
        previewUrl: await fetchSpeakingClipUrl(c.audioPath),
    })));
}
export function PracticeModal({
    question,
    topicName,
    onClose,
    examMode = false,
}: {
    question: SpeakingQuestion;
    topicName?: string;
    onClose: () => void;
    examMode?: boolean;
}) {
    const { t, locale } = useI18n();
    const [transcript, setTranscript] = useState("");
    const [recording, setRecording] = useState(false);
    const [feedback, setFeedback] = useState<SpeakingFeedbackResult | null>(null);
    const [fluency, setFluency] = useState<SpeakingFluencyMetrics | null>(null);
    const [uniformBands, setUniformBands] = useState(false);
    const [shareId, setShareId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [history, setHistory] = useState<PracticeAttempt[]>([]);
    const [expandedHistoryId, setExpandedHistoryId] = useState<number | null>(null);
    const [takes, setTakes] = useState<LocalTake[]>([]);
    const [selectedTakeId, setSelectedTakeId] = useState<string | null>(null);
    const [submittingReview, setSubmittingReview] = useState(false);
    const [selectionSaved, setSelectionSaved] = useState(false);
    const modalRootRef = useRef<HTMLDivElement>(null);
    const transcriptTextareaRef = useRef<HTMLTextAreaElement>(null);
    const [transcriptToolbar, setTranscriptToolbar] = useState<IeltsExamToolbarState | null>(null);
    const [transcriptAiReview, setTranscriptAiReview] = useState<{
        x: number;
        y: number;
        selectedText: string;
        context?: string;
    } | null>(null);
    const [showFlashcardModal, setShowFlashcardModal] = useState(false);
    const [flashcardInitialWord, setFlashcardInitialWord] = useState("");
    const [flashcardInitialExample, setFlashcardInitialExample] = useState("");
    const audioPathRef = useRef<string | null>(null);
    const durationSecRef = useRef<number>(0);
    /** Blob kept in-browser when upload to Supabase failed or was skipped. */
    const pendingBlobByTakeRef = useRef<Map<string, PendingBlobMeta>>(new Map());
    const transcriptRef = useRef(transcript);
    transcriptRef.current = transcript;

    /** Document-level mouseup: catches selection drag ending outside the textarea. */
    useEffect(() => {
        const handleDocMouseUp = (e: MouseEvent) => {
            const ta = transcriptTextareaRef.current;
            if (!ta) return;
            const start = ta.selectionStart ?? 0;
            const end = ta.selectionEnd ?? 0;
            if (start === end) return;
            const selectedText = ta.value.slice(start, end).trim();
            if (!selectedText) return;
            setTranscriptToolbar({
                anchor: { x: e.clientX, top: e.clientY - 5, bottom: e.clientY + 5 },
                selectedText,
                sentenceContext: ta.value,
                hasHighlightId: false,
            });
        };
        document.addEventListener("mouseup", handleDocMouseUp);
        return () => document.removeEventListener("mouseup", handleDocMouseUp);
    }, []);

    /** Keyboard selection: fires when selection changes via Shift+Arrow / Ctrl+A etc. */
    const handleTranscriptKeyUp = useCallback(() => {
        const ta = transcriptTextareaRef.current;
        if (!ta) return;
        const start = ta.selectionStart ?? 0;
        const end = ta.selectionEnd ?? 0;
        if (start === end) return;
        const selectedText = ta.value.slice(start, end).trim();
        if (!selectedText) return;
        const rect = ta.getBoundingClientRect();
        const cy = rect.top + rect.height / 2;
        setTranscriptToolbar({
            anchor: { x: rect.left + rect.width / 2, top: cy - 5, bottom: cy + 5 },
            selectedText,
            sentenceContext: ta.value,
            hasHighlightId: false,
        });
    }, []);

    const handleTranscriptAiReview = useCallback((text: string) => {
        if (!transcriptToolbar) return;
        setTranscriptAiReview({
            x: transcriptToolbar.anchor.x,
            y: transcriptToolbar.anchor.top,
            selectedText: text,
            context: transcriptToolbar.sentenceContext ?? undefined,
        });
        setTranscriptToolbar(null);
    }, [transcriptToolbar]);

    /** Clear selection toolbar when a new transcript arrives (new recording). */
    useEffect(() => {
        setTranscriptToolbar(null);
        setTranscriptAiReview(null);
    }, [transcript]);
    const isPart1 = question.part === "1";
    const isPart2 = question.part === "2";
    const isPart3 = question.part === "3";
    const isPart13 = isPart1 || isPart3;
    const part2ExamFlow = isPart2;
    const part13ExamFlow = isPart13;
    const [part2Phase, setPart2Phase] = useState<"prep" | "speaking" | "done" | null>(() => (part2ExamFlow ? "prep" : null));
    const [part13Phase, setPart13Phase] = useState<"speaking" | "done" | null>(() => (part13ExamFlow ? "speaking" : null));
    const [countdownSeconds, setCountdownSeconds] = useState(() => {
        if (part2ExamFlow) return PART2_PREP_SEC;
        if (part13ExamFlow) return part13SpeakSec(question.part);
        return 0;
    });
    const part2AnswerDisabled = part2ExamFlow && part2Phase === "prep";
    const part2PhaseRef = useRef(part2Phase);
    part2PhaseRef.current = part2Phase;
    const part13PhaseRef = useRef(part13Phase);
    part13PhaseRef.current = part13Phase;
    const examSessionActive =
        (part2ExamFlow && part2Phase !== "done" && part2Phase !== null) ||
        (part13ExamFlow && part13Phase === "speaking");
    const answerRevealed =
        (!part2ExamFlow && !part13ExamFlow) ||
        (part2ExamFlow && part2Phase === "done") ||
        (part13ExamFlow && part13Phase === "done");
    useEffect(() => {
        let cancelled = false;
        if (examMode) {
            setTranscript("");
            setTakes([]);
            setSelectedTakeId(null);
            setHistory([]);
            setFeedback(null);
            setFluency(null);
            setShareId(null);
            setSelectionSaved(false);
            setError(null);
            setExpandedHistoryId(null);
            audioPathRef.current = null;
            durationSecRef.current = 0;
            if (question.part === "2") {
                setPart2Phase("prep");
                setCountdownSeconds(PART2_PREP_SEC);
            } else if (question.part === "1" || question.part === "3") {
                setPart13Phase("speaking");
                setCountdownSeconds(part13SpeakSec(question.part));
            } else {
                setPart2Phase(null);
                setPart13Phase(null);
                setCountdownSeconds(0);
            }
            return () => {
                cancelled = true;
            };
        }
        getPracticeRecord(question.id).then(async (data) => {
            if (cancelled)
                return;
            let clips = data.meta?.recordings ?? [];
            const lastPath = data.meta?.lastAudioPath;
            if (
                clips.length === 0 &&
                lastPath &&
                !isLocalAudioPath(lastPath)
            ) {
                clips = [
                    {
                        id: lastPath,
                        audioPath: lastPath,
                        clipText:
                            data.draft?.trim() ||
                            data.meta?.lastTranscript?.trim() ||
                            "",
                        recordedAt: new Date().toISOString(),
                    },
                ];
            }
            const hydrated = clips.length > 0 ? await hydrateTakeUrls(clips) : [];
            if (cancelled)
                return;
            const selectedId =
                data.meta?.selectedRecordingId ??
                data.meta?.lastAudioPath ??
                hydrated[0]?.id ??
                null;
            const selected = hydrated.find((t) => t.id === selectedId) ?? hydrated[0];
            setTranscript(data.draft ?? selected?.clipText ?? "");
            setHistory(data.history ?? []);
            setFeedback(null);
            setFluency(null);
            setShareId(data.meta?.shareId ?? null);
            setTakes(hydrated);
            setSelectedTakeId(selected?.id ?? null);
            audioPathRef.current = selected?.audioPath ?? data.meta?.lastAudioPath ?? null;
            durationSecRef.current = selected?.durationSec ?? 0;
            setSelectionSaved(Boolean(selectedId && data.meta?.lastAudioPath));
            setError(null);
            setExpandedHistoryId(null);
            if (isPart2) {
                setPart2Phase("prep");
                setCountdownSeconds(PART2_PREP_SEC);
                setTranscript("");
            } else if (isPart13) {
                setPart13Phase("speaking");
                setCountdownSeconds(part13SpeakSec(question.part));
                setTranscript("");
                setFeedback(null);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [question.id, examMode, isPart2, isPart13, question.part]);
    useEffect(() => {
        if (!part13ExamFlow || part13Phase !== "speaking") return;
        const timer = window.setTimeout(() => {
            setRecording(true);
        }, 500);
        return () => window.clearTimeout(timer);
    }, [part13ExamFlow, part13Phase, question.id]);
    useEffect(() => {
        const part2Active =
            part2ExamFlow &&
            (part2Phase === "prep" || part2Phase === "speaking");
        const part13Active = part13ExamFlow && part13Phase === "speaking";
        if (!part2Active && !part13Active) return;
        const id = setInterval(() => {
            setCountdownSeconds((s) => {
                if (s <= 1) {
                    const p2 = part2PhaseRef.current;
                    if (p2 === "prep") {
                        setPart2Phase("speaking");
                        setRecording(true);
                        return PART2_SPEAK_SEC;
                    }
                    if (p2 === "speaking") {
                        setPart2Phase("done");
                        setRecording(false);
                        return 0;
                    }
                    if (part13PhaseRef.current === "speaking") {
                        setPart13Phase("done");
                        setRecording(false);
                        return 0;
                    }
                    return 0;
                }
                return s - 1;
            });
        }, 1000);
        return () => clearInterval(id);
    }, [part2Phase, part13Phase, part2ExamFlow, part13ExamFlow]);
    const recordingRef = useRef(false);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const micBoostRef = useRef<BoostedMicSession | null>(null);
    const audioChunksRef = useRef<Blob[]>([]);
    const micSessionRef = useRef(0);
    const recordingStartedAtRef = useRef<number | null>(null);
    const recordBaseRef = useRef("");
    const clipSessionRef = useRef("");
    const speechStartedForRecordingRef = useRef(false);
    const appendSpeechForTake = useCallback((chunk: string) => {
        const spoken = chunk.trim();
        if (!spoken) return;
        clipSessionRef.current = clipSessionRef.current
            ? `${clipSessionRef.current} ${spoken}`
            : spoken;
        const base = recordBaseRef.current;
        setTranscript(base ? `${base} ${clipSessionRef.current}` : clipSessionRef.current);
    }, []);

    const speech = useBrowserSpeechInput({
        lang: "en-US",
        disabled: part2AnswerDisabled,
        beeps: false,
        onAppendFinal: appendSpeechForTake,
    });

    useEffect(() => {
        if (!recording) {
            speechStartedForRecordingRef.current = false;
            if (speech.listening) {
                speech.flushInterim();
                speech.stop();
            }
            return;
        }
        if (speechStartedForRecordingRef.current || !speech.supported) {
            return;
        }
        speechStartedForRecordingRef.current = true;
        recordBaseRef.current = transcriptRef.current.trim();
        clipSessionRef.current = "";
        void speech.start().then((ok: boolean) => {
            if (!ok && recordingRef.current) {
                speechStartedForRecordingRef.current = false;
                setError(t("couldNotStartMic"));
                recordingRef.current = false;
                setRecording(false);
            }
        });
    }, [recording, speech.supported, speech.start, speech.stop, speech.flushInterim, speech.listening, t]);
    useEffect(() => {
        recordingRef.current = recording;
    }, [recording]);
    useEffect(() => {
        if (!recording)
            return;
        const session = ++micSessionRef.current;
        setError(null);
        audioChunksRef.current = [];
        if (!navigator.mediaDevices?.getUserMedia) {
            setError(t("voiceNotSupported"));
            setRecording(false);
            return;
        }
        if (typeof MediaRecorder === "undefined") {
            setError(t("voiceNotSupported"));
            setRecording(false);
            return;
        }
        void (async () => {
            let boosted: BoostedMicSession | null = null;
            try {
                boosted = await acquireBoostedMicrophoneStream(DEFAULT_MIC_GAIN);
            }
            catch (err: unknown) {
                if (micSessionRef.current !== session)
                    return;
                const name = err instanceof DOMException
                    ? err.name
                    : err && typeof err === "object" && "name" in err
                        ? String((err as {
                            name: string;
                        }).name)
                        : "";
                if (name === "NotFoundError")
                    setError(t("micNotFound"));
                else if (name === "NotAllowedError" || name === "PermissionDeniedError")
                    setError(t("micPermissionDenied"));
                else
                    setError(t("couldNotStartMic"));
                setRecording(false);
                return;
            }
            if (micSessionRef.current !== session) {
                boosted.dispose();
                return;
            }
            micBoostRef.current = boosted;
            const stream = boosted.stream;
            let recorder: MediaRecorder;
            let blobMime: string;
            let fileExt: string;
            try {
                const r = createAudioMediaRecorder(stream);
                recorder = r.recorder;
                blobMime = r.blobMime;
                fileExt = r.fileExt;
            }
            catch {
                boosted.dispose();
                micBoostRef.current = null;
                if (micSessionRef.current === session) {
                    setError(t("couldNotStartMic"));
                    setRecording(false);
                }
                return;
            }
            if (micSessionRef.current !== session) {
                boosted.dispose();
                micBoostRef.current = null;
                return;
            }
            mediaRecorderRef.current = recorder;
            recorder.ondataavailable = (event) => {
                if (event.data.size > 0) {
                    audioChunksRef.current.push(event.data);
                }
            };
            recorder.onerror = () => {
                if (micSessionRef.current !== session)
                    return;
                setError(t("couldNotStartMic"));
                setRecording(false);
            };
            recorder.onstop = () => {
                micBoostRef.current?.dispose();
                micBoostRef.current = null;
                const blob = new Blob(audioChunksRef.current, { type: blobMime });
                audioChunksRef.current = [];
                if (blob.size === 0)
                    return;
                const recordedMs =
                    recordingStartedAtRef.current != null
                        ? Date.now() - recordingStartedAtRef.current
                        : 0;
                recordingStartedAtRef.current = null;
                void (async () => {
                    await new Promise((r) => setTimeout(r, 450));
                    speech.flushInterim();
                    await new Promise((r) => setTimeout(r, 250));
                    const base = recordBaseRef.current.trim();
                    const full = transcriptRef.current.trim();
                    let clipText =
                        base && full.startsWith(base)
                            ? full.slice(base.length).trim()
                            : clipSessionRef.current.trim() || full;
                    if (isWeakBrowserTranscript(clipText) && blob.size > 800) {
                        try {
                            const formData = new FormData();
                            const audioFile = new File([blob], `answer.${fileExt}`, {
                                type: blobMime,
                            });
                            formData.append("audio", audioFile);
                            formData.append("questionId", question.id);
                            formData.append("questionText", question.text);
                            formData.append("part", question.part);
                            if (topicName) formData.append("topicName", topicName);
                            formData.append("persist", "false");
                            const res = await fetch("/api/ielts-speaking/audio", {
                                method: "POST",
                                body: formData,
                            });
                            const data = await res.json();
                            if (
                                res.ok &&
                                typeof data?.text === "string" &&
                                data.text.trim() &&
                                !isWeakBrowserTranscript(data.text)
                            ) {
                                clipText = data.text.trim();
                            }
                        } catch {
                            /* keep browser text */
                        }
                    }
                    if (recordedMs > 0 && recordedMs < 1_500) {
                        setError(t("speakingRecordingTooShort"));
                        return;
                    }
                    if (!clipText || isWeakBrowserTranscript(clipText)) {
                        setError(t("speakingNoSpeechDetected"));
                        return;
                    }
                    clipSessionRef.current = clipText;
                    const takeId = `local-${Date.now()}`;
                    const recordedAt = new Date().toISOString();
                    const durationSec =
                        recordedMs > 0 ? recordedMs / 1000 : undefined;
                    pendingBlobByTakeRef.current.set(takeId, {
                        blob,
                        blobMime,
                        fileExt,
                    });
                    const previewUrl = URL.createObjectURL(blob);
                    const clip: LocalTake = {
                        id: takeId,
                        audioPath: takeId,
                        clipText,
                        durationSec,
                        recordedAt,
                        previewUrl,
                    };
                    const fullTranscript = base
                        ? `${base} ${clipText}`
                        : clipText;
                    setTakes((prev) => {
                        const merged = [
                            clip,
                            ...prev.filter((x) => x.id !== clip.id),
                        ];
                        const recordings = mergeRecordingClips(
                            prev.map(
                                ({
                                    id,
                                    audioPath: ap,
                                    clipText: ct,
                                    durationSec: ds,
                                    recordedAt: ra,
                                }) => ({
                                    id,
                                    audioPath: ap,
                                    clipText: ct,
                                    durationSec: ds,
                                    recordedAt: ra,
                                }),
                            ),
                            {
                                id: takeId,
                                audioPath: takeId,
                                clipText,
                                durationSec,
                                recordedAt,
                            },
                        );
                        void saveDraft(question.id, fullTranscript, {
                            selectedRecordingId: takeId,
                            recordings,
                        }).catch(() => {});
                        return merged;
                    });
                    setSelectedTakeId(clip.id);
                    audioPathRef.current = takeId;
                    durationSecRef.current = durationSec ?? 0;
                    setTranscript(fullTranscript);
                    setSelectionSaved(false);
                    void tryUploadTakeToCloud(takeId, clipText, fullTranscript);
                })();
            };
            try {
                recordingStartedAtRef.current = Date.now();
                recorder.start(200);
            }
            catch {
                micBoostRef.current?.dispose();
                micBoostRef.current = null;
                mediaRecorderRef.current = null;
                if (micSessionRef.current === session) {
                    setError(t("couldNotStartMic"));
                    setRecording(false);
                }
            }
        })();
        return () => {
            micSessionRef.current += 1;
            const rec = mediaRecorderRef.current;
            mediaRecorderRef.current = null;
            if (rec && rec.state !== "inactive") {
                try {
                    rec.stop();
                }
                catch {
                }
            }
            micBoostRef.current?.dispose();
            micBoostRef.current = null;
        };
    }, [recording, t]);
    function takesToPersistClips(list: LocalTake[]): SpeakingRecordingClip[] {
        return list.map((t) => ({
            id: t.id,
            audioPath: t.audioPath,
            clipText: t.clipText,
            durationSec: t.durationSec,
            recordedAt: t.recordedAt,
        }));
    }

    async function persistTakesMeta(
        list: LocalTake[],
        selectedId: string | null,
        draftText: string,
    ) {
        await saveDraft(question.id, draftText, {
            recordings: takesToPersistClips(list),
            selectedRecordingId: selectedId ?? undefined,
            ...(selectedId
                ? {
                      lastAudioPath:
                          list.find((t) => t.id === selectedId)?.audioPath ??
                          undefined,
                  }
                : {}),
        });
    }

    function selectTake(take: LocalTake) {
        setSelectedTakeId(take.id);
        audioPathRef.current = take.audioPath;
        durationSecRef.current = take.durationSec ?? 0;
        setTranscript(take.clipText);
        setSelectionSaved(false);
        setFeedback(null);
        setFluency(null);
    }

    async function handleDeleteTake(takeId: string) {
        if (submittingReview) return;
        const removed = takes.find((t) => t.id === takeId);
        if (!removed) return;
        if (removed.previewUrl?.startsWith("blob:")) {
            URL.revokeObjectURL(removed.previewUrl);
        }
        pendingBlobByTakeRef.current.delete(takeId);
        const next = takes.filter((t) => t.id !== takeId);
        setTakes(next);
        let nextSelectedId = selectedTakeId;
        if (selectedTakeId === takeId) {
            const nextSel = next[0] ?? null;
            nextSelectedId = nextSel?.id ?? null;
            setSelectedTakeId(nextSelectedId);
            if (nextSel) {
                audioPathRef.current = nextSel.audioPath;
                durationSecRef.current = nextSel.durationSec ?? 0;
                setTranscript(nextSel.clipText);
            } else {
                audioPathRef.current = null;
                durationSecRef.current = 0;
                setTranscript("");
            }
            setSelectionSaved(false);
            setShareId(null);
            setFeedback(null);
            setFluency(null);
        }
        if (
            removed.audioPath &&
            audioPathRef.current === removed.audioPath &&
            !next.some((t) => t.audioPath === removed.audioPath)
        ) {
            audioPathRef.current = next.find((t) => t.id === nextSelectedId)?.audioPath ?? null;
        }
        try {
            await persistTakesMeta(
                next,
                nextSelectedId,
                transcriptRef.current.trim(),
            );
        } catch {
            setError(t("speakingDeleteTakeFailed"));
        }
    }

    const tryUploadTakeToCloud = useCallback(
        async (
            localTakeId: string,
            clipText: string,
            fullTranscript: string,
        ): Promise<string | null> => {
            const pending = pendingBlobByTakeRef.current.get(localTakeId);
            if (!pending) return null;
            const result = await uploadSpeakingClipToCloud({
                blob: pending.blob,
                blobMime: pending.blobMime,
                fileExt: pending.fileExt,
                questionId: question.id,
                questionText: question.text,
                part: question.part,
                topicName,
                clipText,
                priorTranscript: fullTranscript,
            });
            if (result.persistFailed || !result.audioPath) return null;
            pendingBlobByTakeRef.current.delete(localTakeId);
            const previewUrl =
                (await fetchSpeakingClipUrl(result.audioPath)) ?? null;
            setTakes((prev) => {
                const next = prev.map((t) => {
                    if (t.id !== localTakeId) return t;
                    if (t.previewUrl?.startsWith("blob:")) {
                        URL.revokeObjectURL(t.previewUrl);
                    }
                    return {
                        ...t,
                        id: result.audioPath!,
                        audioPath: result.audioPath!,
                        previewUrl: previewUrl ?? t.previewUrl,
                    };
                });
                void saveDraft(question.id, fullTranscript, {
                    selectedRecordingId: result.audioPath,
                    lastAudioPath: result.audioPath,
                    shareId: result.shareId,
                    recordings: takesToPersistClips(next),
                }).catch(() => {});
                return next;
            });
            if (selectedTakeId === localTakeId) {
                setSelectedTakeId(result.audioPath);
            }
            if (audioPathRef.current === localTakeId) {
                audioPathRef.current = result.audioPath;
            }
            if (result.shareId) setShareId(result.shareId);
            return result.audioPath;
        },
        [question.id, question.part, question.text, topicName, selectedTakeId],
    );

    function isStorageRelatedMessage(msg: string): boolean {
        return /missing_env:|missing_service_role|bucket not found/i.test(msg);
    }

    async function runAiFeedbackOnTake(
        audioPath: string | null,
        answer: string,
        shareIdForHistory?: string | null,
        durationSec?: number,
    ) {
        setFeedback(null);
        setFluency(null);
        const res = await fetch("/api/ielts-speak-feedback", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                ...(audioPath ? { audioPath } : {}),
                questionId: question.id,
                question: question.text,
                part: question.part,
                transcript: answer,
                locale: locale === "vi" ? "vi" : "en",
                durationSec: durationSec ?? durationSecRef.current,
            }),
        });
        const data = await res.json();
        if (!res.ok) {
            const errMsg =
                typeof data.error === "string" ? data.error : "";
            if (errMsg && isStorageRelatedMessage(errMsg) && answer.trim()) {
                const retry = await fetch("/api/ielts-speak-feedback", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        questionId: question.id,
                        question: question.text,
                        part: question.part,
                        transcript: answer,
                        locale: locale === "vi" ? "vi" : "en",
                        durationSec: durationSec ?? durationSecRef.current,
                    }),
                });
                const retryData = await retry.json();
                if (retry.ok && retryData.feedback) {
                    const fb = retryData.feedback as SpeakingFeedbackResult;
                    setFeedback(fb);
                    setFluency(retryData.fluency ?? null);
                    setUniformBands(Boolean(retryData.uniformBands));
                    return;
                }
            }
            throw new Error(
                errMsg || t("speakingFeedbackErrorGeneric"),
            );
        }
        const fb = data.feedback as SpeakingFeedbackResult;
        setFeedback(fb);
        setFluency(data.fluency ?? null);
        setUniformBands(Boolean(data.uniformBands));
        const newShareId =
            typeof data.shareId === "string" ? data.shareId : shareIdForHistory;
        if (newShareId) setShareId(newShareId);
        try {
            await addPracticeAttempt(question.id, {
                answer,
                overall_band: fb.overall_band,
                score: fb.overall_band,
                feedbackDetail: fb,
                shareId: newShareId ?? undefined,
                audioPath: audioPath ?? undefined,
                fluency: data.fluency,
                practicedAt: new Date().toISOString(),
            });
            const next = await getPracticeRecord(question.id);
            setHistory(next.history);
        } catch {
            /* feedback already shown — history save is best-effort */
        }
    }

    /** Save chosen take for tutor share, then run AI band feedback on that audio. */
    async function handleSubmitForReview() {
        if (submittingReview) return;
        if (takes.length === 0) {
            setError(t("speakingFeedbackErrorNoAudio"));
            return;
        }
        const answer = displayTranscript.trim();
        if (!answer) {
            setError(t("recordOrTypeFirst"));
            return;
        }
        if (!selectedTakeId) {
            setError(t("speakingSelectRecordingFirst"));
            return;
        }
        setSubmittingReview(true);
        setError(null);
        try {
            const take =
                takes.find((x) => x.id === selectedTakeId) ??
                takes.find((x) => x.audioPath === audioPathRef.current) ??
                takes[0];
            if (!take) {
                throw new Error(t("speakingFeedbackErrorNoAudio"));
            }
            let cloudAudioPath = isLocalAudioPath(take.audioPath)
                ? null
                : take.audioPath;
            if (!cloudAudioPath && isLocalAudioPath(take.audioPath)) {
                cloudAudioPath = await tryUploadTakeToCloud(
                    take.id,
                    take.clipText || answer,
                    answer,
                );
            }
            let newShareId: string | undefined;
            if (cloudAudioPath) {
                try {
                    const saved = await saveSpeakingSelection({
                        questionId: question.id,
                        questionText: question.text,
                        part: question.part,
                        topicName,
                        transcript: answer,
                        audioPath: cloudAudioPath,
                        durationSec: durationSecRef.current || take.durationSec,
                        clipText: take.clipText || answer,
                        recordedAt: take.recordedAt,
                    });
                    newShareId = saved.shareId;
                    setShareId(newShareId);
                } catch {
                    /* tutor link optional — feedback still runs on transcript */
                }
            }
            setSelectionSaved(true);
            void tryMarkSpeakingDailyTaskIfPartComplete({
                questionId: question.id,
                topicId: question.topicId,
                topicName,
            });
            const mergedTakes = [
                take,
                ...takes.filter((x) => x.id !== take.id),
            ];
            setTakes(mergedTakes);
            setSelectedTakeId(take.id);
            try {
                await persistTakesMeta(mergedTakes, take.id, answer);
            } catch (persistErr) {
                console.warn("persistTakesMeta", persistErr);
                /* AI score + save-selection can still persist via service-role routes */
            }
            await runAiFeedbackOnTake(
                cloudAudioPath,
                answer,
                newShareId,
                durationSecRef.current || take.durationSec,
            );
        } catch (e) {
            const msg =
                e instanceof Error && e.message ? e.message : "";
            if (!msg || isStorageRelatedMessage(msg)) {
                setError(t("speakingSubmitReviewFailed"));
            } else {
                setError(msg || t("speakingSubmitReviewFailed"));
            }
        } finally {
            setSubmittingReview(false);
        }
    }

    const displayTranscript = speech.withInterim(transcript);
    const closeModal = useCallback(() => {
        const draft = speech.withInterim(transcriptRef.current).trim();
        void saveDraft(question.id, draft, { textOnly: true }).catch(() => {});
        onClose();
    }, [question.id, onClose, speech]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") closeModal();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [closeModal]);
    const showPart2Prep = part2ExamFlow && part2Phase === "prep";
    const showPart2Speaking = part2ExamFlow && part2Phase === "speaking";
    const showPart2Done = part2ExamFlow && part2Phase === "done";
    const showPart13Speaking = part13ExamFlow && part13Phase === "speaking";
    const showPart13Done = part13ExamFlow && part13Phase === "done";
    const showAnswerForm = answerRevealed;
    return (<div
      ref={modalRootRef}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
      onClick={closeModal}
    >
      <div
        className="relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl sm:max-w-4xl lg:max-w-5xl dark:border-zinc-700 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-start justify-between gap-4">
          <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {examMode ? t("answerModeTitle") : t("practiceModeTitle")}{" "}
            {isPart2 ? t("part2CueCard") : ""}
          </h3>
          <button type="button" onClick={closeModal} className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-300" aria-label={t("ariaClose")}>
            <X className="h-5 w-5"/>
          </button>
        </div>

        <p className="mt-2 text-sm font-medium text-zinc-700 dark:text-zinc-300">
          {t("question")}
        </p>
        <div className="mt-1 min-w-0 overflow-visible rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
          {isPart2 ? (
            <Part2CueCardDisplay text={question.text} t={t} />
          ) : (
            <p className="break-words">{question.text}</p>
          )}
        </div>

        {showPart2Prep && (<div className="mt-6 rounded-xl border-2 border-amber-200 bg-amber-50/80 p-6 text-center dark:border-amber-800 dark:bg-amber-950/50">
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">
              {t("preparationTime")}
            </p>
            <p className="mt-2 flex items-center justify-center gap-2 text-3xl font-mono font-bold text-amber-900 dark:text-amber-100">
              <Timer className="h-8 w-8"/>
              {formatCountdown(countdownSeconds)}
            </p>
            <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
              {t("prepTime1MinDesc")}
            </p>
          </div>)}

        {showPart2Speaking && (<div className="mt-4 rounded-xl border-2 border-red-200 bg-red-50/80 p-4 text-center dark:border-red-800 dark:bg-red-950/50">
            <p className="text-sm font-semibold text-red-800 dark:text-red-200">
              {t("speakingTime")}
            </p>
            <p className="mt-1 flex items-center justify-center gap-2 text-2xl font-mono font-bold text-red-900 dark:text-red-100">
              <Timer className="h-6 w-6"/>
              {formatCountdown(countdownSeconds)}
            </p>
            <p className="mt-1 text-xs text-red-700 dark:text-red-300">
              {t("speakNowRecording")}
            </p>
          </div>)}

        {showPart2Done && (<p className="mt-3 text-sm font-medium text-zinc-600 dark:text-zinc-400">
            {t("timesUpReview")}
          </p>)}

        {showPart13Speaking && (<div className="mt-4 rounded-xl border-2 border-red-200 bg-red-50/80 p-4 text-center dark:border-red-800 dark:bg-red-950/50">
            <p className="text-sm font-semibold text-red-800 dark:text-red-200">
              {t("speakingTime")}
            </p>
            <p className="mt-1 flex items-center justify-center gap-2 text-2xl font-mono font-bold text-red-900 dark:text-red-100">
              <Timer className="h-6 w-6"/>
              {formatCountdown(countdownSeconds)}
            </p>
            <p className="mt-1 text-xs text-red-700 dark:text-red-300">
              {t("speakNowRecording")}
            </p>
          </div>)}

        {showPart13Done && (<p className="mt-3 text-sm font-medium text-zinc-600 dark:text-zinc-400">
            {t("timesUpReview")}
          </p>)}

        {showAnswerForm && (<>
            <p className="mt-4 text-sm font-medium text-zinc-700 dark:text-zinc-300">
              {examMode ? t("yourAnswerVoice") : t("speakingRecordForScoreTitle")}
            </p>
            {!examMode ? (
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {t("speakingRecordForScoreHint")}
              </p>
            ) : null}
            {part2AnswerDisabled && (<p className="mt-0.5 text-xs text-amber-600 dark:text-amber-400">
                {t("availableWhenSpeaking")}
              </p>)}
            <textarea ref={transcriptTextareaRef} placeholder={part2AnswerDisabled
                ? t("prepTimePlaceholder")
                : t("clickMicOrType")} value={displayTranscript} onChange={(e) => {
                setTranscript(e.target.value);
                speech.clearInterim();
                setSelectionSaved(false);
            }} onKeyUp={handleTranscriptKeyUp} rows={8} disabled={part2AnswerDisabled} className="mt-1 min-h-[10rem] w-full resize-y rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm leading-relaxed text-zinc-900 placeholder:text-zinc-400 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"/>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {!examSessionActive ? (
              <button type="button" disabled={part2AnswerDisabled || recording || speech.listening} onClick={() => {
                if (recording) {
                    recordingRef.current = false;
                    setRecording(false);
                }
                else {
                    if (!speech.supported) {
                        setError(t("voiceNotSupported"));
                        return;
                    }
                    if (typeof window !== "undefined" && !window.isSecureContext) {
                        setError(t("calendarPushUnavailableLoopback"));
                        return;
                    }
                    setError(null);
                    recordingRef.current = true;
                    setRecording(true);
                }
            }} className={`inline-flex items-center gap-1.5 rounded-lg border-2 px-3 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${recording || speech.listening
                ? "border-red-500 bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400"
                : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"}`} title={recording
                ? t("stopRecordingTitle")
                : t("startVoiceInputTitle")}>
                <Mic className="h-4 w-4"/>
                {recording || speech.listening ? t("stopButton") : t("voiceButton")}
              </button>
              ) : null}
              {!examMode && takes.length > 0 ? (
                <button
                  type="button"
                  onClick={() => void handleSubmitForReview()}
                  disabled={
                    submittingReview ||
                    part2AnswerDisabled ||
                    !selectedTakeId ||
                    !displayTranscript.trim()
                  }
                  className="inline-flex items-center rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-40 dark:bg-amber-700 dark:hover:bg-amber-600"
                  aria-busy={submittingReview}
                >
                  {submittingReview
                    ? t("speakingSubmittingReview")
                    : selectionSaved && feedback
                      ? t("speakingSubmitReviewAgain")
                      : t("speakingSubmitForReview")}
                </button>
              ) : null}
            </div>
            {!examMode && takes.length > 0 ? (
              <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50/80 p-3 dark:border-zinc-700 dark:bg-zinc-800/50">
                <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  {t("speakingRecordingsList").replace("{n}", String(takes.length))}
                </p>
                <ul className="mt-2 space-y-2">
                  {takes.map((take, idx) => {
                    const selected = selectedTakeId === take.id;
                    return (
                      <li
                        key={take.id}
                        className={`rounded-lg border px-3 py-2 ${
                          selected
                            ? "border-zinc-400 bg-white dark:border-zinc-500 dark:bg-zinc-900"
                            : "border-zinc-200 bg-white/80 dark:border-zinc-700 dark:bg-zinc-900/60"
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => selectTake(take)}
                            className="inline-flex min-w-0 flex-1 items-center gap-2 text-left text-sm"
                          >
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                                selected
                                  ? "border-zinc-900 bg-zinc-900 dark:border-zinc-100 dark:bg-zinc-100"
                                  : "border-zinc-300 dark:border-zinc-600"
                              }`}
                            >
                              {selected ? (
                                <Check className="h-2.5 w-2.5 text-white dark:text-zinc-900" />
                              ) : null}
                            </span>
                            <span className="font-medium text-zinc-800 dark:text-zinc-200">
                              {t("speakingRecordingTake").replace(
                                "{n}",
                                String(takes.length - idx),
                              )}
                            </span>
                            <span className="text-xs text-zinc-500 dark:text-zinc-400">
                              {formatClipDuration(take.durationSec)} ·{" "}
                              {new Date(take.recordedAt).toLocaleString()}
                            </span>
                          </button>
                          {take.previewUrl ? (
                            <audio
                              controls
                              src={take.previewUrl}
                              className="h-8 max-w-[min(100%,14rem)]"
                              preload="none"
                            />
                          ) : null}
                          <button
                            type="button"
                            onClick={() => void handleDeleteTake(take.id)}
                            disabled={submittingReview}
                            className="inline-flex shrink-0 items-center justify-center rounded-lg border border-zinc-200 p-2 text-zinc-500 hover:border-red-300 hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:border-zinc-600 dark:hover:border-red-800 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                            title={t("speakingDeleteTake")}
                            aria-label={t("speakingDeleteTake")}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                        {selected ? (
                          <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                            {take.clipText}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </>)}
        {!examMode && error && (<p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>)}

        {!examMode && feedback ? (
          <SpeakingFeedbackPanel
            part={question.part}
            feedback={feedback}
            fluency={fluency ?? undefined}
            uniformBands={uniformBands}
            onDismiss={() => {
              setFeedback(null);
              setFluency(null);
            }}
            t={t}
          />
        ) : null}

        {!examMode && history.length > 0 && (<div className="mt-6 border-t border-zinc-200 pt-4 dark:border-zinc-700">
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {t("historyLabel")}
            </p>
            <ul className="mt-2 space-y-2">
              {history.map((attempt, idx) => (<li key={attempt.practicedAt + idx} className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-800">
                  <button type="button" onClick={() => setExpandedHistoryId(expandedHistoryId === idx ? null : idx)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm">
                    <span className="text-zinc-600 dark:text-zinc-400">
                      {new Date(attempt.practicedAt).toLocaleString()}
                    </span>
                    {(attempt.overall_band ?? attempt.score) != null && (<span className="font-medium text-zinc-900 dark:text-zinc-100">
                        {t("bandN").replace("{n}", String(attempt.overall_band ?? attempt.score))}
                      </span>)}
                    {expandedHistoryId === idx ? (<ChevronDown className="h-4 w-4 shrink-0 text-zinc-500"/>) : (<ChevronRight className="h-4 w-4 shrink-0 text-zinc-500"/>)}
                  </button>
                  {expandedHistoryId === idx && (<div className="border-t border-zinc-200 px-3 py-2 text-sm dark:border-zinc-700">
                      <p className="font-medium text-zinc-700 dark:text-zinc-300">
                        {t("yourAnswerLabel")}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-zinc-600 dark:text-zinc-400">
                        {attempt.answer}
                      </p>
                      {attempt.feedbackDetail &&
                      typeof attempt.feedbackDetail === "object" ? (
                        <div className="mt-3">
                          <SpeakingFeedbackPanel
                            part={question.part}
                            feedback={
                              attempt.feedbackDetail as SpeakingFeedbackResult
                            }
                            fluency={attempt.fluency}
                            t={t}
                          />
                        </div>
                      ) : (
                        <p className="mt-2 text-zinc-500 dark:text-zinc-400">
                          {attempt.feedback || t("speakingHistoryStructured")}
                        </p>
                      )}
                      {attempt.shareId ? (
                        <a
                          href={`/ielts-speaking/share/${encodeURIComponent(attempt.shareId)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 inline-flex text-xs font-medium text-zinc-700 hover:underline dark:text-zinc-300"
                        >
                          {t("speakingTutorLink")}
                        </a>
                      ) : null}
                    </div>)}
                </li>))}
            </ul>
          </div>)}
      </div>
      {transcriptToolbar && (
        <IeltsExamLookupStack
          toolbar={transcriptToolbar}
          dismissRootRef={modalRootRef}
          showHighlightButtons={false}
          onHighlight={() => {}}
          onUnhighlight={() => {}}
          onFlashcard={(word) => {
            setFlashcardInitialWord(word);
            setFlashcardInitialExample(transcriptToolbar.sentenceContext?.trim() ?? "");
            setShowFlashcardModal(true);
            setTranscriptToolbar(null);
          }}
          onAiReview={handleTranscriptAiReview}
          onClose={() => setTranscriptToolbar(null)}
          zIndex={70}
        />
      )}
      {transcriptAiReview && (
        <InlineReviewPopup
          x={transcriptAiReview.x}
          y={transcriptAiReview.y}
          selectedText={transcriptAiReview.selectedText}
          context={transcriptAiReview.context}
          contextType="speaking"
          onClose={() => setTranscriptAiReview(null)}
        />
      )}
      {showFlashcardModal && (
        <AddFlashcardModal
          initialWord={flashcardInitialWord}
          initialExample={flashcardInitialExample}
          onClose={() => { setShowFlashcardModal(false); setFlashcardInitialWord(""); setFlashcardInitialExample(""); }}
        />
      )}
    </div>);
}
