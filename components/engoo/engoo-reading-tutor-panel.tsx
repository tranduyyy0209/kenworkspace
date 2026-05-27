"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo } from "react";
import { X } from "lucide-react";
import type { EngooArticlePayload } from "@/lib/engoo-types";

const CallKenPage = dynamic(
  () =>
    import("@/features/call-ken/routes/index").then((m) => m.CallKenPage),
  {
    ssr: false,
    loading: () => (
      <div className="h-8 w-8 animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-700" />
    ),
  },
);

export function EngooReadingTutorPanel({
  open,
  onClose,
  masterId,
  payload,
}: {
  open: boolean;
  onClose: () => void;
  masterId: string;
  payload: EngooArticlePayload | null;
}) {
  const getApiKey = useMemo(
    () => async () => {
      const res = await fetch("/api/realtime-client-secret");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to get session");
      return { apiKey: data.apiKey };
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    void import("@/features/call-ken/lib/audio").then((audio) => {
      if (audio.isAudioSupported()) {
        audio.preloadAudio(audio.sounds.dialing);
        audio.preloadAudio(audio.sounds.connected);
      }
    });
  }, [open]);

  if (!open) return null;

  return (
    <>
      <button
        type="button"
        aria-label="Close tutor"
        className="fixed inset-0 z-[84] bg-black/20 md:hidden"
        onClick={onClose}
      />
      <aside
        className="fixed bottom-5 right-5 z-[90] flex items-center gap-1 rounded-full border border-zinc-200/90 bg-white/95 py-1 pl-1 pr-0.5 shadow-lg ring-1 ring-black/[0.04] backdrop-blur-sm dark:border-zinc-600 dark:bg-zinc-900/95 dark:ring-white/[0.06]"
        aria-label="AI reading tutor"
      >
        <CallKenPage
          getApiKey={getApiKey}
          initialEngooMasterId={masterId}
          engooPayloadOverride={payload}
          layout="embedded"
          embeddedVariant="compact"
          embeddedIdleHint="Discuss this article"
        />
        <button
          type="button"
          onClick={onClose}
          className="mr-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          aria-label="Close tutor"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2.25} />
        </button>
      </aside>
    </>
  );
}
