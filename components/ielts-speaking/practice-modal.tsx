"use client";
import { useI18n } from "@/components/i18n-provider";
import { Part2Coach } from "@/components/ielts-speaking/part2-coach";
import { SpeakingFeedbackPanel } from "@/components/ielts-speaking/SpeakingFeedbackPanel";
import { AddFlashcardModal } from "@/components/ielts";
import { IeltsExamLookupStack, type IeltsExamToolbarState } from "@/components/ielts/IeltsExamLookupStack";
import { playBeep } from "@/lib/beep";
import type { SpeakingFeedbackResult } from "@/lib/ielts-speaking-feedback";
import type { SpeakingFluencyMetrics } from "@/lib/ielts-speaking-fluency";
import { tryMarkSpeakingDailyTaskIfPartComplete } from "@/lib/daily-ielts-speaking-part-mark";
import {
    mergeRecordingClips,
    type SpeakingRecordingClip,
} from "@/lib/ielts-speaking-recordings";
import {
    addPracticeAttempt,
    fetchSpeakingClipUrl,
    getPracticeRecord,
    saveDraft,
    saveSpeakingSelection,
    type PracticeAttempt,
    type SpeakingQuestion,
} from "@/lib/ielts-speaking-storage";
import { Check, ChevronDown, ChevronRight, Copy, Link2, Mic, Timer, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
const PART2_PREP_SEC = 60;
const PART2_SPEAK_SEC = 120;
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
function parsePart2Cue(text: string): {
    question: string;
    points: string[];
} {
    const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const lines = normalized
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
    if (lines.length === 0)
        return { question: text, points: [] };
    if (lines.length === 1)
        return { question: lines[0], points: [] };
    return { question: lines[0], points: lines.slice(1) };
}
let micUserMediaGate: Promise<void> = Promise.resolve();
async function withSingleMicAcquisition<T>(fn: () => Promise<T>): Promise<T> {
    await micUserMediaGate;
    let release!: () => void;
    micUserMediaGate = new Promise<void>((r) => {
        release = r;
    });
    try {
        return await fn();
    }
    finally {
        release();
    }
}
async function acquireMicrophoneStream(): Promise<MediaStream> {
    return withSingleMicAcquisition(async () => {
        const gUM = (c: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(c);
        const tries: MediaStreamConstraints[] = [
            { audio: true },
            { audio: {} },
            {
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true,
                },
            },
        ];
        let last: unknown = new Error("getUserMedia");
        const attempt = async () => {
            for (const constraints of tries) {
                try {
                    return await gUM(constraints);
                }
                catch (e) {
                    last = e;
                }
            }
            throw last;
        };
        try {
            return await attempt();
        }
        catch {
            await new Promise((r) => setTimeout(r, 350));
            try {
                return await attempt();
            }
            catch { }
        }
        const devices = await navigator.mediaDevices.enumerateDevices();
        for (const d of devices) {
            if (d.kind !== "audioinput" || !d.deviceId)
                continue;
            try {
                return await gUM({
                    audio: { deviceId: { ideal: d.deviceId } },
                });
            }
            catch (e) {
                last = e;
            }
        }
        throw last;
    });
}
function createAudioMediaRecorder(stream: MediaStream): {
    recorder: MediaRecorder;
    blobMime: string;
    fileExt: string;
} {
    const candidates: {
        mime: string;
        ext: string;
    }[] = [
        { mime: "audio/webm;codecs=opus", ext: "webm" },
        { mime: "audio/webm", ext: "webm" },
        { mime: "audio/mp4", ext: "m4a" },
        { mime: "audio/ogg;codecs=opus", ext: "ogg" },
    ];
    for (const { mime, ext } of candidates) {
        if (!MediaRecorder.isTypeSupported(mime))
            continue;
        try {
            const recorder = new MediaRecorder(stream, { mimeType: mime });
            return {
                recorder,
                blobMime: mime.split(";")[0]!,
                fileExt: ext,
            };
        }
        catch {
        }
    }
    const recorder = new MediaRecorder(stream);
    const mt = recorder.mimeType || "audio/webm";
    const fileExt = mt.includes("mp4")
        ? "m4a"
        : mt.includes("ogg")
            ? "ogg"
            : "webm";
    return { recorder, blobMime: mt, fileExt };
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
    const [interimTranscript, setInterimTranscript] = useState("");
    const [recording, setRecording] = useState(false);
    const [loading, setLoading] = useState(false);
    const [feedback, setFeedback] = useState<SpeakingFeedbackResult | null>(null);
    const [fluency, setFluency] = useState<SpeakingFluencyMetrics | null>(null);
    const [uniformBands, setUniformBands] = useState(false);
    const [shareId, setShareId] = useState<string | null>(null);
    const [linkCopied, setLinkCopied] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [history, setHistory] = useState<PracticeAttempt[]>([]);
    const [expandedHistoryId, setExpandedHistoryId] = useState<number | null>(null);
    const [takes, setTakes] = useState<LocalTake[]>([]);
    const [selectedTakeId, setSelectedTakeId] = useState<string | null>(null);
    const [savingSelection, setSavingSelection] = useState(false);
    const [selectionSaved, setSelectionSaved] = useState(false);
    const modalRootRef = useRef<HTMLDivElement>(null);
    const transcriptTextareaRef = useRef<HTMLTextAreaElement>(null);
    const [transcriptToolbar, setTranscriptToolbar] = useState<IeltsExamToolbarState | null>(null);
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

    /** Clear selection toolbar when a new transcript arrives (new recording). */
    useEffect(() => {
        setTranscriptToolbar(null);
    }, [transcript]);
    const isPart2 = question.part === "2";
    const [part2Phase, setPart2Phase] = useState<"prep" | "speaking" | "done" | null>(() => (question.part === "2" && examMode ? "prep" : null));
    const [countdownSeconds, setCountdownSeconds] = useState(() => question.part === "2" && examMode ? PART2_PREP_SEC : 0);
    const part2PhaseRef = useRef(part2Phase);
    part2PhaseRef.current = part2Phase;
    useEffect(() => {
        let cancelled = false;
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
        });
        return () => {
            cancelled = true;
        };
    }, [question.id]);
    useEffect(() => {
        if (!examMode || (part2Phase !== "prep" && part2Phase !== "speaking"))
            return;
        const id = setInterval(() => {
            setCountdownSeconds((s) => {
                if (s <= 1) {
                    const p = part2PhaseRef.current;
                    if (p === "prep") {
                        setPart2Phase("speaking");
                        setRecording(true);
                        return PART2_SPEAK_SEC;
                    }
                    setPart2Phase("done");
                    setRecording(false);
                    return 0;
                }
                return s - 1;
            });
        }, 1000);
        return () => clearInterval(id);
    }, [part2Phase]);
    const recordingRef = useRef(false);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const mediaStreamRef = useRef<MediaStream | null>(null);
    const audioChunksRef = useRef<Blob[]>([]);
    const micSessionRef = useRef(0);
    const [transcribing, setTranscribing] = useState(false);
    useEffect(() => {
        recordingRef.current = recording;
    }, [recording]);
    useEffect(() => {
        if (!recording)
            return;
        const session = ++micSessionRef.current;
        void playBeep(880, 90, 0.02);
        setError(null);
        setInterimTranscript("");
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
            let stream: MediaStream | null = null;
            try {
                stream = await acquireMicrophoneStream();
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
                stream.getTracks().forEach((track) => track.stop());
                return;
            }
            mediaStreamRef.current = stream;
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
                stream.getTracks().forEach((track) => track.stop());
                mediaStreamRef.current = null;
                if (micSessionRef.current === session) {
                    setError(t("couldNotStartMic"));
                    setRecording(false);
                }
                return;
            }
            if (micSessionRef.current !== session) {
                stream.getTracks().forEach((track) => track.stop());
                mediaStreamRef.current = null;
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
            recorder.onstop = async () => {
                stream!.getTracks().forEach((track) => track.stop());
                mediaStreamRef.current = null;
                if (!recordingRef.current) {
                    void playBeep(660, 90, 0.02);
                }
                const blob = new Blob(audioChunksRef.current, { type: blobMime });
                audioChunksRef.current = [];
                if (blob.size === 0)
                    return;
                setTranscribing(true);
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
                    formData.append("persist", "true");
                    const res = await fetch("/api/ielts-speaking/audio", {
                        method: "POST",
                        body: formData,
                    });
                    const data = await res.json();
                    if (!res.ok || !data?.text) {
                        const msg =
                            data?.code === "storage_config"
                                ? t("speakingAudioStorageError")
                                : data?.code === "transcription_failed"
                                  ? t("transcriptionFailed")
                                  : typeof data?.error === "string"
                                    ? data.error
                                    : t("transcriptionFailed");
                        setError(msg);
                        return;
                    }
                    const clipText: string = data.text;
                    let audioPath =
                        typeof data.audioPath === "string" ? data.audioPath : "";
                    const recordedAt =
                        typeof data.recordedAt === "string"
                            ? data.recordedAt
                            : new Date().toISOString();
                    const durationSec =
                        typeof data.durationSec === "number" ? data.durationSec : undefined;
                    const persistFailed = Boolean(data.persistFailed) || !audioPath;
                    const takeId = audioPath || `local-${Date.now()}`;
                    if (persistFailed) {
                        pendingBlobByTakeRef.current.set(takeId, {
                            blob,
                            blobMime,
                            fileExt,
                        });
                        audioPath = takeId;
                        setError(t("speakingAudioStorageError"));
                    } else {
                        pendingBlobByTakeRef.current.delete(takeId);
                    }
                    const previewUrl = !isLocalAudioPath(audioPath)
                        ? await fetchSpeakingClipUrl(audioPath)
                        : URL.createObjectURL(blob);
                    const clip: LocalTake = {
                        id: takeId,
                        audioPath,
                        clipText,
                        durationSec,
                        recordedAt,
                        previewUrl,
                    };
                    const persistClip: SpeakingRecordingClip = {
                        id: takeId,
                        audioPath,
                        clipText,
                        durationSec,
                        recordedAt,
                    };
                    if (!persistFailed) {
                        if (typeof data.shareId === "string") {
                            setShareId(data.shareId);
                        }
                    }
                    setTakes((prev) => {
                        const merged = [
                            clip,
                            ...prev.filter((x) => x.id !== clip.id),
                        ];
                        if (!persistFailed) {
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
                                persistClip,
                            );
                            void saveDraft(question.id, clipText, {
                                lastAudioPath: audioPath,
                                shareId:
                                    typeof data.shareId === "string"
                                        ? data.shareId
                                        : undefined,
                                selectedRecordingId: takeId,
                                recordings,
                            }).catch(() => {});
                        }
                        return merged;
                    });
                    setSelectedTakeId(clip.id);
                    audioPathRef.current = audioPath;
                    durationSecRef.current = durationSec ?? 0;
                    setTranscript(clipText);
                    setSelectionSaved(false);
                }
                catch {
                    setError(t("networkErrorTryAgain"));
                }
                finally {
                    setTranscribing(false);
                }
            };
            try {
                recorder.start(200);
            }
            catch {
                stream.getTracks().forEach((track) => track.stop());
                mediaStreamRef.current = null;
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
            const s = mediaStreamRef.current;
            if (s) {
                s.getTracks().forEach((track) => track.stop());
                mediaStreamRef.current = null;
            }
        };
    }, [recording, t]);
    function selectTake(take: LocalTake) {
        setSelectedTakeId(take.id);
        audioPathRef.current = take.audioPath;
        durationSecRef.current = take.durationSec ?? 0;
        setTranscript(take.clipText);
        setSelectionSaved(false);
        setFeedback(null);
        setFluency(null);
    }

    const uploadRecordingBlob = useCallback(
        async (
            blob: Blob,
            blobMime: string,
            fileExt: string,
            transcriptHint: string,
        ): Promise<{
            audioPath: string;
            durationSec?: number;
            recordedAt: string;
        }> => {
            const formData = new FormData();
            const audioFile = new File([blob], `answer.${fileExt}`, {
                type: blobMime,
            });
            formData.append("audio", audioFile);
            formData.append("questionId", question.id);
            formData.append("questionText", question.text);
            formData.append("part", question.part);
            if (topicName) formData.append("topicName", topicName);
            formData.append("transcript", transcriptHint);
            formData.append("persist", "true");
            const res = await fetch("/api/ielts-speaking/audio", {
                method: "POST",
                body: formData,
            });
            const data = await res.json();
            if (!res.ok || !data?.text) {
                const msg =
                    data?.code === "storage_config"
                        ? t("speakingAudioStorageError")
                        : typeof data?.error === "string"
                          ? data.error
                          : t("speakingSaveSelectionFailed");
                throw new Error(msg);
            }
            if (
                data.persistFailed ||
                typeof data.audioPath !== "string" ||
                !data.audioPath
            ) {
                throw new Error(
                    data?.code === "storage_config"
                        ? t("speakingAudioStorageError")
                        : t("speakingSaveSelectionFailed"),
                );
            }
            return {
                audioPath: data.audioPath,
                durationSec:
                    typeof data.durationSec === "number"
                        ? data.durationSec
                        : undefined,
                recordedAt:
                    typeof data.recordedAt === "string"
                        ? data.recordedAt
                        : new Date().toISOString(),
            };
        },
        [question.id, question.part, question.text, topicName, t],
    );

    /** Ensure selected take has a Supabase audio path (upload pending blob if needed). */
    const ensureStorageAudioPath = useCallback(async (): Promise<{
        audioPath: string;
        take: LocalTake;
    }> => {
        const selected =
            takes.find((x) => x.id === selectedTakeId) ??
            takes.find((x) => x.audioPath === audioPathRef.current) ??
            takes[0];
        if (!selected) {
            throw new Error(t("speakingFeedbackErrorNoAudio"));
        }
        if (!isLocalAudioPath(selected.audioPath)) {
            audioPathRef.current = selected.audioPath;
            return { audioPath: selected.audioPath, take: selected };
        }
        const pending = pendingBlobByTakeRef.current.get(selected.id);
        if (!pending) {
            throw new Error(t("speakingSelectRecordingFirst"));
        }
        const uploaded = await uploadRecordingBlob(
            pending.blob,
            pending.blobMime,
            pending.fileExt,
            transcriptRef.current.trim() || selected.clipText,
        );
        pendingBlobByTakeRef.current.delete(selected.id);
        const previewUrl = await fetchSpeakingClipUrl(uploaded.audioPath);
        const nextTake: LocalTake = {
            ...selected,
            audioPath: uploaded.audioPath,
            durationSec: uploaded.durationSec ?? selected.durationSec,
            recordedAt: uploaded.recordedAt,
            previewUrl: previewUrl ?? selected.previewUrl,
        };
        setTakes((prev) =>
            prev.map((x) => (x.id === selected.id ? nextTake : x)),
        );
        setSelectedTakeId(nextTake.id);
        audioPathRef.current = uploaded.audioPath;
        durationSecRef.current = uploaded.durationSec ?? durationSecRef.current;
        return { audioPath: uploaded.audioPath, take: nextTake };
    }, [takes, selectedTakeId, uploadRecordingBlob, t]);

    async function handleSaveSelection() {
        const answer = displayTranscript.trim();
        if (!answer) {
            setError(t("recordOrTypeFirst"));
            return;
        }
        if (!selectedTakeId && !audioPathRef.current) {
            setError(t("speakingSelectRecordingFirst"));
            return;
        }
        setSavingSelection(true);
        setError(null);
        try {
            const { audioPath, take } = await ensureStorageAudioPath();
            const { shareId: newShareId } = await saveSpeakingSelection({
                questionId: question.id,
                questionText: question.text,
                part: question.part,
                topicName,
                transcript: answer,
                audioPath,
                durationSec: durationSecRef.current || take.durationSec,
                clipText: take.clipText || answer,
                recordedAt: take.recordedAt,
            });
            setShareId(newShareId);
            setSelectionSaved(true);
            void tryMarkSpeakingDailyTaskIfPartComplete({
                questionId: question.id,
                topicId: question.topicId,
                topicName,
            });
            setTakes((prev) => {
                const merged = [take, ...prev.filter((x) => x.id !== take.id)];
                return merged;
            });
        }
        catch (e) {
            setError(
                e instanceof Error && e.message
                    ? e.message
                    : t("speakingSaveSelectionFailed"),
            );
        }
        finally {
            setSavingSelection(false);
        }
    }

    async function handleGetFeedback() {
        if (loading || transcribing) return;
        if (takes.length === 0) {
            setError(t("speakingFeedbackErrorNoAudio"));
            return;
        }
        const selectedTake =
            takes.find((x) => x.id === selectedTakeId) ?? takes[0];
        const answer =
            displayTranscript.trim() || selectedTake?.clipText?.trim() || "";
        setError(null);
        setFeedback(null);
        setFluency(null);
        setLoading(true);
        try {
            const { audioPath } = await ensureStorageAudioPath();
            const res = await fetch("/api/ielts-speak-feedback", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    audioPath,
                    questionId: question.id,
                    question: question.text,
                    part: question.part,
                    transcript: answer,
                    locale: locale === "vi" ? "vi" : "en",
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.error || t("speakingFeedbackErrorGeneric"));
                return;
            }
            const fb = data.feedback as SpeakingFeedbackResult;
            setFeedback(fb);
            setFluency(data.fluency ?? null);
            setUniformBands(Boolean(data.uniformBands));
            const newShareId =
                typeof data.shareId === "string" ? data.shareId : shareId;
            if (newShareId) setShareId(newShareId);
            try {
                await addPracticeAttempt(question.id, {
                    answer,
                    overall_band: fb.overall_band,
                    score: fb.overall_band,
                    feedbackDetail: fb,
                    shareId: newShareId ?? undefined,
                    audioPath,
                    fluency: data.fluency,
                    practicedAt: new Date().toISOString(),
                });
                const next = await getPracticeRecord(question.id);
                setHistory(next.history);
            } catch {
                /* feedback already shown — history save is best-effort */
            }
        }
        catch (e) {
            setError(
                e instanceof Error && e.message
                    ? e.message
                    : t("speakingFeedbackErrorNetwork"),
            );
        }
        finally {
            setLoading(false);
        }
    }

    function tutorShareUrl(): string | null {
        if (!shareId || typeof window === "undefined") return null;
        return `${window.location.origin}/ielts-speaking/share/${encodeURIComponent(shareId)}`;
    }

    async function copyTutorLink() {
        const url = tutorShareUrl();
        if (!url) return;
        try {
            await navigator.clipboard.writeText(url);
            setLinkCopied(true);
            setTimeout(() => setLinkCopied(false), 2000);
        }
        catch {
            /* ignore */
        }
    }
    const displayTranscript = transcript + (interimTranscript ? ` ${interimTranscript}` : "");
    const closeModal = useCallback(() => {
        const draft = (transcriptRef.current + (interimTranscript ? ` ${interimTranscript}` : "")).trim();
        void saveDraft(question.id, draft, { textOnly: true }).catch(() => {});
        onClose();
    }, [question.id, interimTranscript, onClose]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") closeModal();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [closeModal]);
    const showPart2Prep = isPart2 && examMode && part2Phase === "prep";
    const showPart2Speaking = isPart2 && examMode && part2Phase === "speaking";
    const showPart2Done = isPart2 && examMode && part2Phase === "done";
    const part2AnswerDisabled = isPart2 && examMode && part2Phase === "prep";
    const showAnswerForm = true;
    const part2Cue = isPart2 ? parsePart2Cue(question.text) : null;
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
          {isPart2 ? ((() => {
            const { question: qLine, points } = parsePart2Cue(question.text);
            return points.length > 0 ? (<>
                  <p className="font-medium">{qLine}</p>
                  <ol className="mt-2 list-inside list-decimal space-y-1 break-words pl-0.5 text-zinc-700 dark:text-zinc-300">
                    {points.map((point, i) => (<li key={i} className="break-words">
                        {point}
                      </li>))}
                  </ol>
                </>) : (<p className="break-words">{question.text}</p>);
        })()) : (<p className="break-words">{question.text}</p>)}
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

        {isPart2 && !examMode && part2Cue && part2Cue.points.length > 0 ? (
          <Part2Coach t={t} bulletPoints={part2Cue.points} />
        ) : null}

        {showAnswerForm && (<>
            <p className="mt-4 text-sm font-medium text-zinc-700 dark:text-zinc-300">
              {t("yourAnswerVoice")}
            </p>
            {!examMode && (
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {t("speakingPracticePerQuestionHint")}
              </p>
            )}
            {part2AnswerDisabled && (<p className="mt-0.5 text-xs text-amber-600 dark:text-amber-400">
                {t("availableWhenSpeaking")}
              </p>)}
            <textarea ref={transcriptTextareaRef} placeholder={part2AnswerDisabled
                ? t("prepTimePlaceholder")
                : t("clickMicOrType")} value={displayTranscript} onChange={(e) => {
                setTranscript(e.target.value);
                setInterimTranscript("");
                setSelectionSaved(false);
            }} onKeyUp={handleTranscriptKeyUp} rows={8} disabled={part2AnswerDisabled} className="mt-1 min-h-[10rem] w-full resize-y rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm leading-relaxed text-zinc-900 placeholder:text-zinc-400 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"/>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" disabled={part2AnswerDisabled} onClick={() => {
                if (recording) {
                    recordingRef.current = false;
                    setRecording(false);
                }
                else {
                    setError(null);
                    recordingRef.current = true;
                    setRecording(true);
                }
            }} className={`inline-flex items-center gap-1.5 rounded-lg border-2 px-3 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${recording
                ? "border-red-500 bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400"
                : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"}`} title={recording
                ? t("stopRecordingTitle")
                : t("startVoiceInputTitle")}>
                <Mic className="h-4 w-4"/>
                {recording ? t("stopButton") : t("voiceButton")}
              </button>
              {!examMode && takes.length > 0 ? (
                <button
                  type="button"
                  onClick={() => void handleSaveSelection()}
                  disabled={
                    savingSelection ||
                    transcribing ||
                    part2AnswerDisabled ||
                    !selectedTakeId ||
                    !displayTranscript.trim()
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                >
                  {savingSelection
                    ? t("speakingSavingSelection")
                    : selectionSaved
                      ? t("speakingSelectionSaved")
                      : t("speakingSaveSelection")}
                </button>
              ) : null}
              {!examMode && (
                <button
                  type="button"
                  onClick={() => void handleGetFeedback()}
                  aria-busy={loading || transcribing}
                  className="inline-flex items-center rounded-lg bg-amber-600 px-3 py-2 text-sm font-medium text-white hover:bg-amber-700 dark:bg-amber-700 dark:hover:bg-amber-600"
                >
                  {loading ? t("scoringDots") : t("getScoreAI")}
                </button>
              )}
            </div>
            {transcribing ? (
              <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                {t("speakingTranscribingClip")}
              </p>
            ) : null}
            {!examMode && takes.length > 0 ? (
              <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50/80 p-3 dark:border-zinc-700 dark:bg-zinc-800/50">
                <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  {t("speakingRecordingsList").replace("{n}", String(takes.length))}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  {t("speakingRecordingsListHint")}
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
        {!examMode && shareId ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50/80 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-800/80">
            <Link2 className="h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                {t("speakingTutorLink")}
              </p>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                {t("speakingTutorLinkHint")}
              </p>
              {!selectionSaved ? (
                <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-500">
                  {t("speakingTutorLinkSaveFirst")}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => void copyTutorLink()}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Copy className="h-3.5 w-3.5" />
              {linkCopied ? t("speakingTutorLinkCopied") : t("speakingTutorLink")}
            </button>
          </div>
        ) : null}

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
          onComment={() => setTranscriptToolbar(null)}
          onClose={() => setTranscriptToolbar(null)}
          zIndex={70}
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
