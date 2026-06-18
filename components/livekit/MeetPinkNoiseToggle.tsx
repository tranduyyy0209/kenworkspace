"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { AudioWaveform } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { Tooltip } from "@/components/ui/Tooltip";
import { isLocalMacAudioClientHost } from "@/lib/local-mac-audio-access";

type Props = {
  /** Dark dock toolbar on the call stage. */
  surface?: "default" | "darkDock";
};

export function MeetPinkNoiseToggle({ surface = "default" }: Props) {
  const { t } = useI18n();
  const [available, setAvailable] = useState(false);
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isLocalMacAudioClientHost()) return;
    setAvailable(true);
    void fetch("/api/blackhole-feed")
      .then((res) => res.json())
      .then((data: { running?: boolean; devOnly?: boolean }) => {
        if (data.devOnly) {
          setAvailable(false);
          return;
        }
        setRunning(Boolean(data.running));
      })
      .catch(() => setAvailable(false));
  }, []);

  const toggle = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (running) {
        const res = await fetch("/api/blackhole-feed", { method: "DELETE" });
        const data = (await res.json()) as { running?: boolean; error?: string };
        if (!res.ok) {
          toast.error(data.error ?? t("meetsPinkNoiseFailed"));
          return;
        }
        setRunning(Boolean(data.running));
        toast.info(t("meetsPinkNoiseStopped"));
        return;
      }
      const res = await fetch("/api/blackhole-feed", { method: "POST" });
      const data = (await res.json()) as {
        running?: boolean;
        error?: string;
        device?: string;
      };
      if (!res.ok) {
        toast.error(data.error ?? t("meetsPinkNoiseFailed"));
        return;
      }
      setRunning(true);
      toast.success(
        data.device
          ? t("meetsPinkNoiseStarted").replace("{device}", data.device)
          : t("meetsPinkNoiseStartedShort"),
      );
    } catch {
      toast.error(t("meetsPinkNoiseFailed"));
    } finally {
      setBusy(false);
    }
  }, [busy, running, t]);

  if (!available) return null;

  const active = running;
  const label = active ? t("meetsPinkNoiseStop") : t("meetsPinkNoiseStart");
  const btnClass =
    surface === "darkDock"
      ? `inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-0 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 ${
          active
            ? "bg-violet-500/30 text-white hover:bg-violet-500/40"
            : "bg-white/10 text-white hover:bg-white/20"
        }`
      : `inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-0 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/20 dark:focus-visible:ring-white/20 ${
          active
            ? "bg-violet-100 text-violet-700 hover:bg-violet-200 dark:bg-violet-900/40 dark:text-violet-200"
            : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-100"
        }`;

  return (
    <Tooltip content={label}>
      <button
        type="button"
        className={btnClass}
        aria-label={label}
        aria-pressed={active}
        disabled={busy}
        onClick={() => void toggle()}
      >
        <AudioWaveform className="h-4 w-4" aria-hidden />
      </button>
    </Tooltip>
  );
}
