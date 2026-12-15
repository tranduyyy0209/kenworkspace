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
  /** Content only — parent supplies the card/modal shell (Meet call overlay). */
  embedded?: boolean;
  /**
   * Shown only after mic is allowed (step 3) — e.g. first IELTS question preview.
   * Not shown during allow / test steps.
   */
  readyPanel?: ReactNode;
  /** Label for step 3 tab (default: Ready). */
  readyStepLabel?: string;
  /** Override mic status heading in step 3. */
  micStatusLabel?: string;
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
  embedded = false,
  readyPanel,
  readyStepLabel,
  micStatusLabel,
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
  const step = phase === "live" ? 3 : 1;
  const step3Label = readyStepLabel ?? t("meetsMicPrecheckStepReady");
  const statusHeading = micStatusLabel ?? t("meetsMicPrecheckSpeak");

  const allowButtonClass =
    "inline-flex w-full items-center justify-center gap-2.5 rounded-xl bg-sky-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50 dark:bg-sky-500 dark:hover:bg-sky-400";

  const primaryButtonClass =
    "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200";

  const centered = compact || !embedded;

  const micPanel = (
    <div
      className={`flex w-full flex-col gap-5 ${
        centered ? "mx-auto max-w-md items-center text-center" : "items-stretch text-left"
      }`}
    >
      {compact ? (
        <ol className="grid w-full grid-cols-3 gap-2 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
          <li
            className={`rounded-lg border px-2 py-2 text-center ${
              step >= 1
                ? "border-zinc-300 bg-white text-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
                : "border-zinc-200/80 bg-zinc-50/50 text-zinc-400 dark:border-zinc-800 dark:bg-zinc-900/30"
            }`}
          >
            1. {t("meetsMicPrecheckStepAllow")}
          </li>
          <li
            className={`rounded-lg border px-2 py-2 text-center ${
              step >= 2
                ? "border-emerald-300/80 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100"
                : "border-zinc-200/80 bg-zinc-50/50 text-zinc-400 dark:border-zinc-800 dark:bg-zinc-900/30"
            }`}
          >
            2. {t("meetsMicPrecheckStepTest")}
          </li>
          <li
            className={`rounded-lg border px-2 py-2 text-center ${
              step >= 3
                ? "border-sky-300/80 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100"
                : "border-zinc-200/80 bg-zinc-50/50 text-zinc-400 dark:border-zinc-800 dark:bg-zinc-900/30"
            }`}
          >
            3. {step3Label}
          </li>
        </ol>
      ) : null}

      {phase !== "live" ? (
        <div
          className={`flex w-full flex-col items-center gap-3 ${
            centered ? "text-center" : "sm:flex-row sm:items-start sm:text-left"
          }`}
        >
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
            <Mic className="h-6 w-6" strokeWidth={2} aria-hidden />
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {t("meetsMicPrecheckTitle")}
            </h2>
            <p className="text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
              {t("meetsMicPrecheckHint")}
            </p>
          </div>
        </div>
      ) : null}

      {phase === "error" && errorMessage ? (
        <p className="w-full rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-left text-sm text-red-900 dark:border-red-900/40 dark:bg-red-950/40 dark:text-red-100">
          {errorMessage}
        </p>
      ) : null}

      {phase === "live" ? (
        <div className="flex w-full flex-col items-center gap-4">
          <div className="w-full">
            <p className="text-center text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              {statusHeading}
            </p>
            {micStatusLabel ? (
              <p className="mt-1 text-center text-sm text-zinc-600 dark:text-zinc-400">
                {t("meetsMicPrecheckSpeak")}
              </p>
            ) : null}
            <div className="mt-3 flex items-center justify-center gap-3 rounded-xl border border-zinc-200 bg-zinc-50/80 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900/60">
              <Mic className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <MicLevelBars
                large
                level={level}
                className="text-emerald-600 dark:text-emerald-400"
                barClassName="bg-emerald-500 dark:bg-emerald-400"
              />
            </div>
          </div>
          <button type="button" className={primaryButtonClass} onClick={enterRoom}>
            {enterLabel}
          </button>
        </div>
      ) : (
        <div className="flex w-full flex-col items-center gap-2">
          <button
            type="button"
            className={allowButtonClass}
            onClick={() => void requestMic()}
          >
            <Mic className="h-5 w-5" strokeWidth={2.5} aria-hidden />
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

  if (embedded) {
    return micPanel;
  }

  if (compact) {
    return (
      <div className="flex w-full flex-1 flex-col justify-center py-2">
        <div className="mx-auto flex w-full max-w-lg flex-col gap-6">
          {phase === "live" && readyPanel ? (
            <div className="w-full">{readyPanel}</div>
          ) : null}
          {micPanel}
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
