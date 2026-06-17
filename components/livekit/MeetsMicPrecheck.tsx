"use client";

import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Mic } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { subscribeMicLevel } from "@/lib/meets-mic-level-analyser";
import { MicLevelBars } from "@/components/livekit/MicLevelBars";

type Props = {
  onReady: () => void;
  /** Override primary button when mic is live (default: Join room). */
  primaryActionLabel?: string;
  /** Tighter layout for embedded panels (e.g. IELTS speaking runner). */
  compact?: boolean;
  /** Optional right column — question preview, tips, etc. */
  aside?: ReactNode;
};

type Phase = "intro" | "live" | "error";

function micErrorKey(err: unknown): "denied" | "notfound" | "generic" {
  if (err && typeof err === "object" && "name" in err) {
    const n = String((err as DOMException).name);
    if (n === "NotAllowedError" || n === "SecurityError") {
      return "denied";
    }
    if (n === "NotFoundError" || n === "DevicesNotFoundError") {
      return "notfound";
    }
  }
  return "generic";
}

export const MeetsMicPrecheck = memo(function MeetsMicPrecheck({
  onReady,
  primaryActionLabel,
  compact = false,
  aside,
}: Props) {
  const { t } = useI18n();
  const [phase, setPhase] = useState<Phase>("intro");
  const [level, setLevel] = useState(0);
  const [errorKey, setErrorKey] = useState<"denied" | "notfound" | "generic" | null>(
    null,
  );
  const streamRef = useRef<MediaStream | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);

  const cleanupStream = useCallback(() => {
    unsubRef.current?.();
    unsubRef.current = null;
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setLevel(0);
  }, []);

  useEffect(() => () => cleanupStream(), [cleanupStream]);

  const requestMic = useCallback(async () => {
    setErrorKey(null);
    cleanupStream();
    setPhase("intro");
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorKey("generic");
      setPhase("error");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      streamRef.current = stream;
      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack) {
        setErrorKey("notfound");
        setPhase("error");
        cleanupStream();
        return;
      }
      unsubRef.current = subscribeMicLevel(audioTrack, (v) => setLevel(v));
      setPhase("live");
    } catch (e) {
      setErrorKey(micErrorKey(e));
      setPhase("error");
      cleanupStream();
    }
  }, [cleanupStream]);

  const enterRoom = useCallback(() => {
    cleanupStream();
    onReady();
  }, [cleanupStream, onReady]);

  const errorMessage =
    errorKey === "denied"
      ? t("meetsMicErrorDenied")
      : errorKey === "notfound"
        ? t("meetsMicErrorNotFound")
        : errorKey === "generic"
          ? t("meetsMicErrorGeneric")
          : null;

  const enterLabel = primaryActionLabel ?? t("meetsMicPrecheckEnterRoom");

  const step = phase === "live" ? 2 : 1;

  const micPanel = (
    <div className="flex flex-col items-center gap-4 text-center sm:items-stretch sm:text-left">
      {compact ? (
        <ol className="flex w-full gap-2 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
          <li
            className={`flex-1 rounded-lg border px-2 py-1.5 ${
              step >= 1
                ? "border-zinc-300 bg-white text-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
                : "border-zinc-200/80 bg-transparent"
            }`}
          >
            1. {t("meetsMicPrecheckStepAllow")}
          </li>
          <li
            className={`flex-1 rounded-lg border px-2 py-1.5 ${
              step >= 2
                ? "border-emerald-300/80 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100"
                : "border-zinc-200/80 bg-transparent"
            }`}
          >
            2. {t("meetsMicPrecheckStepTest")}
          </li>
        </ol>
      ) : null}

      <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
          <Mic className="h-6 w-6" strokeWidth={2} aria-hidden />
        </div>
        <div className="min-w-0 space-y-1 sm:text-left">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {t("meetsMicPrecheckTitle")}
          </h2>
          <p className="text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
            {t("meetsMicPrecheckHint")}
          </p>
        </div>
      </div>

      {phase === "error" && errorMessage ? (
        <p className="w-full rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900 dark:border-red-900/40 dark:bg-red-950/40 dark:text-red-100">
          {errorMessage}
        </p>
      ) : null}

      {phase === "live" ? (
        <div className="flex w-full flex-col items-center gap-3 sm:items-start">
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            {t("meetsMicPrecheckSpeak")}
          </p>
          <div className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white px-5 py-3 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/80">
            <MicLevelBars
              level={level}
              className="text-emerald-600 dark:text-emerald-400"
              barClassName="bg-emerald-500 dark:bg-emerald-400"
            />
          </div>
          <button
            type="button"
            className="rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            onClick={enterRoom}
          >
            {enterLabel}
          </button>
        </div>
      ) : (
        <div className="flex w-full flex-col items-center gap-2 sm:items-start">
          <button
            type="button"
            className="rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            onClick={() => void requestMic()}
          >
            {t("meetsMicPrecheckAllow")}
          </button>
          <button
            type="button"
            className="text-xs text-zinc-500 underline-offset-2 hover:text-zinc-700 hover:underline dark:text-zinc-400 dark:hover:text-zinc-300"
            onClick={enterRoom}
          >
            {t("meetsMicPrecheckSkip")}
          </button>
        </div>
      )}
    </div>
  );

  if (compact) {
    return (
      <div className="flex w-full flex-1 flex-col justify-center py-1">
        <div className="mx-auto w-full max-w-3xl overflow-hidden rounded-2xl border border-zinc-200/90 bg-gradient-to-br from-zinc-50 via-white to-sky-50/50 shadow-sm dark:border-zinc-700 dark:from-zinc-900 dark:via-zinc-900 dark:to-sky-950/20">
          <div
            className={
              aside
                ? "grid gap-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]"
                : ""
            }
          >
            <div className="p-5 sm:p-6">{micPanel}</div>
            {aside ? (
              <div className="border-t border-zinc-200/80 bg-white/70 p-5 dark:border-zinc-700/80 dark:bg-zinc-950/40 lg:border-l lg:border-t-0 lg:p-6">
                {aside}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 py-12 text-center">
      <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
        {micPanel}
      </div>
    </div>
  );
});
