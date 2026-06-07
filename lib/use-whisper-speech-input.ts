"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { useI18n } from "@/components/i18n-provider";
import { authFetch } from "@/lib/auth-context";
import { playBeep } from "@/lib/beep";
import {
  acquireMicrophoneStream,
  createAudioMediaRecorder,
  micErrorMessage,
} from "@/lib/mic-recording";

type Options = {
  disabled?: boolean;
  /** Vocabulary target — improves Whisper prompt + refine. */
  targetWord?: string;
  onAppendFinal: (chunk: string) => void;
  /** Play start/stop beeps (default on). */
  beeps?: boolean;
};

export function useWhisperSpeechInput({
  disabled = false,
  targetWord,
  onAppendFinal,
  beeps = true,
}: Options) {
  const { t } = useI18n();
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const recordingRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const micSessionRef = useRef(0);
  const onAppendFinalRef = useRef(onAppendFinal);
  const targetWordRef = useRef(targetWord);

  useEffect(() => {
    onAppendFinalRef.current = onAppendFinal;
  }, [onAppendFinal]);

  useEffect(() => {
    targetWordRef.current = targetWord;
  }, [targetWord]);

  const supported =
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof MediaRecorder !== "undefined";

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

  const stop = useCallback(
    ({ withEndBeep = false }: { withEndBeep?: boolean } = {}) => {
      if (transcribing) return;
      if (recordingRef.current) {
        recordingRef.current = false;
        const rec = mediaRecorderRef.current;
        if (rec && rec.state === "recording") {
          try {
            rec.stop();
          } catch {
            setRecording(false);
            stopTracks();
          }
          return;
        }
      }
      micSessionRef.current += 1;
      recordingRef.current = false;
      setRecording(false);
      stopTracks();
      if (beeps && withEndBeep) void playBeep(660, 90, 0.02);
    },
    [beeps, stopTracks, transcribing],
  );

  const start = useCallback(async () => {
    if (disabled || !supported || recordingRef.current || transcribing) {
      return false;
    }
    if (typeof window !== "undefined" && !window.isSecureContext) return false;

    const session = ++micSessionRef.current;
    recordingRef.current = true;
    setRecording(true);
    audioChunksRef.current = [];
    if (beeps) void playBeep(880, 90, 0.02);

    try {
      const stream = await acquireMicrophoneStream();
      if (micSessionRef.current !== session) {
        stream.getTracks().forEach((track) => track.stop());
        return false;
      }
      mediaStreamRef.current = stream;

      const { recorder, blobMime, fileExt } = createAudioMediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      recorder.onerror = () => {
        if (micSessionRef.current !== session) return;
        recordingRef.current = false;
        setRecording(false);
        stopTracks();
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        if (beeps) void playBeep(660, 90, 0.02);

        const blob = new Blob(audioChunksRef.current, { type: blobMime });
        audioChunksRef.current = [];

        if (micSessionRef.current !== session) return;
        recordingRef.current = false;
        setRecording(false);

        if (blob.size < 400) return;

        setTranscribing(true);
        try {
          const formData = new FormData();
          formData.append("audio", blob, `sentence.${fileExt}`);
          const word = targetWordRef.current?.trim();
          if (word) formData.append("targetWord", word);

          const res = await authFetch("/api/flashcards/dictate", {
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
          onAppendFinalRef.current(data.text.trim());
        } catch {
          toast.error(t("transcriptionFailed"));
        } finally {
          if (micSessionRef.current === session) setTranscribing(false);
        }
      };

      recorder.start(200);
      return true;
    } catch (err) {
      if (micSessionRef.current !== session) return false;
      toast.error(
        micErrorMessage(err, {
          micNotFound: t("micNotFound"),
          micPermissionDenied: t("micPermissionDenied"),
          couldNotStartMic: t("couldNotStartMic"),
        }),
      );
      recordingRef.current = false;
      setRecording(false);
      stopTracks();
      return false;
    }
  }, [beeps, disabled, stopTracks, supported, t, transcribing]);

  const toggle = useCallback(() => {
    if (transcribing) return;
    if (recording) {
      stop({ withEndBeep: true });
      return;
    }
    void start();
  }, [recording, start, stop, transcribing]);

  useEffect(() => {
    return () => {
      micSessionRef.current += 1;
      recordingRef.current = false;
      stopTracks();
    };
  }, [stopTracks]);

  useEffect(() => {
    if (disabled && recording) stop();
  }, [disabled, recording, stop]);

  return {
    supported,
    listening: recording,
    transcribing,
    busy: recording || transcribing,
    start,
    toggle,
    stop,
    withInterim: (base: string) => base,
    clearInterim: () => {},
    flushInterim: () => {},
  };
}
