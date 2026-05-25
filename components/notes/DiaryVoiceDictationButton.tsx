"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { toast } from "react-toastify";
import { DIARY_TOOLBAR_ICON_BTN } from "@/lib/diary-toolbar";
import { useI18n } from "@/components/i18n-provider";
import { authFetch } from "@/lib/auth-context";
import { playBeep } from "@/lib/beep";
import {
  acquireMicrophoneStream,
  createAudioMediaRecorder,
  micErrorMessage,
} from "@/lib/mic-recording";

type Phase = "idle" | "recording" | "transcribing";

export function DiaryVoiceDictationButton({
  disabled,
  onDictated,
  onBeforeRecord,
  compact = false,
}: {
  disabled?: boolean;
  onDictated: (text: string) => void;
  /** Focus editor / restore caret before recording. */
  onBeforeRecord?: () => void;
  /** Toolbar row with prompt actions — no hint line below. */
  compact?: boolean;
}) {
  const { t } = useI18n();
  const [phase, setPhase] = useState<Phase>("idle");
  const recordingRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const micSessionRef = useRef(0);

  const stopTracks = useCallback(() => {
    const rec = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        /* ignore */
      }
    }
    const stream = mediaStreamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const startRecording = useCallback(async () => {
    if (disabled || phase !== "idle") return;
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error(t("voiceNotSupported"));
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      toast.error(t("voiceNotSupported"));
      return;
    }

    onBeforeRecord?.();
    const session = ++micSessionRef.current;
    recordingRef.current = true;
    setPhase("recording");
    void playBeep(880, 90, 0.02);
    audioChunksRef.current = [];

    try {
      const stream = await acquireMicrophoneStream();
      if (micSessionRef.current !== session) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      mediaStreamRef.current = stream;

      const { recorder, blobMime, fileExt } = createAudioMediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      recorder.onerror = () => {
        if (micSessionRef.current !== session) return;
        toast.error(t("couldNotStartMic"));
        recordingRef.current = false;
        setPhase("idle");
        stopTracks();
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        void playBeep(660, 90, 0.02);

        const blob = new Blob(audioChunksRef.current, { type: blobMime });
        audioChunksRef.current = [];

        if (micSessionRef.current !== session) return;
        recordingRef.current = false;

        if (blob.size < 400) {
          setPhase("idle");
          toast.info(t("notesDiaryDictateTooShort"));
          return;
        }

        setPhase("transcribing");
        try {
          const formData = new FormData();
          formData.append("audio", blob, `diary.${fileExt}`);
          const res = await authFetch("/api/diary/dictate", {
            method: "POST",
            body: formData,
          });
          const data = (await res.json()) as { text?: string; error?: string };
          if (!res.ok || !data.text?.trim()) {
            toast.error(
              typeof data.error === "string"
                ? data.error
                : t("transcriptionFailed"),
            );
            return;
          }
          onDictated(data.text.trim());
          toast.success(t("notesDiaryDictateAdded"));
        } catch {
          toast.error(t("transcriptionFailed"));
        } finally {
          if (micSessionRef.current === session) setPhase("idle");
        }
      };

      recorder.start(200);
    } catch (err) {
      if (micSessionRef.current !== session) return;
      toast.error(
        micErrorMessage(err, {
          micNotFound: t("micNotFound"),
          micPermissionDenied: t("micPermissionDenied"),
          couldNotStartMic: t("couldNotStartMic"),
        }),
      );
      recordingRef.current = false;
      setPhase("idle");
      stopTracks();
    }
  }, [disabled, onBeforeRecord, onDictated, phase, stopTracks, t]);

  const stopRecording = useCallback(() => {
    if (phase !== "recording") return;
    recordingRef.current = false;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state === "recording") {
      try {
        rec.stop();
      } catch {
        setPhase("idle");
        stopTracks();
      }
    } else {
      setPhase("idle");
      stopTracks();
    }
  }, [phase, stopTracks]);

  useEffect(() => {
    return () => {
      micSessionRef.current += 1;
      recordingRef.current = false;
      stopTracks();
    };
  }, [stopTracks]);

  const isRecording = phase === "recording";
  const isTranscribing = phase === "transcribing";

  const label = isTranscribing
    ? t("notesDiaryDictateWorking")
    : isRecording
      ? t("notesDiaryDictateStop")
      : t("notesDiaryDictateStart");

  const title = isRecording
    ? t("notesDiaryDictateRecordingHint")
    : t("notesDiaryDictateStart");

  const icon = isTranscribing ? (
    <Loader2 className="h-3 w-3 shrink-0 animate-spin" aria-hidden />
  ) : isRecording ? (
    <Square className="h-3 w-3 shrink-0 fill-current" aria-hidden />
  ) : (
    <Mic className="h-3 w-3 shrink-0 text-rose-500" strokeWidth={2} aria-hidden />
  );

  if (compact) {
    return (
      <button
        type="button"
        disabled={disabled || isTranscribing}
        onClick={() => {
          if (isRecording) stopRecording();
          else void startRecording();
        }}
        className={`${DIARY_TOOLBAR_ICON_BTN} transition disabled:cursor-not-allowed disabled:opacity-50 ${
          isRecording
            ? "bg-red-600 text-white hover:bg-red-700"
            : "border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200"
        }`}
        aria-pressed={isRecording}
        aria-label={label}
        title={title}
      >
        {icon}
        <span className="sr-only">{label}</span>
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
      <button
        type="button"
        disabled={disabled || isTranscribing}
        onClick={() => {
          if (isRecording) stopRecording();
          else void startRecording();
        }}
        className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
          isRecording
            ? "bg-red-600 text-white shadow-sm hover:bg-red-700"
            : "border border-zinc-300 bg-white text-zinc-800 shadow-sm hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
        }`}
        aria-pressed={isRecording}
        title={title}
      >
        {isTranscribing ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
        ) : isRecording ? (
          <Square className="h-4 w-4 shrink-0 fill-current" aria-hidden />
        ) : (
          <Mic className="h-4 w-4 shrink-0 text-rose-500" strokeWidth={2} aria-hidden />
        )}
        {label}
      </button>
      {isRecording ? (
        <p className="text-xs leading-snug text-zinc-500 dark:text-zinc-400">
          {t("notesDiaryDictateRecordingHint")}
        </p>
      ) : null}
    </div>
  );
}
