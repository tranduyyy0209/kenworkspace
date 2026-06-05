"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { VocabPushGateModal } from "@/components/flashcards/VocabPushGateModal";
import { useVocabGateInAppSchedule } from "@/components/flashcards/use-vocab-gate-in-app-schedule";
import { snoozeVocabGatePopup } from "@/lib/vocab-gate-in-app-schedule";

function VocabPushGateLauncherInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const urlCardId = searchParams.get("cardId");
  const urlWordKey = searchParams.get("wordKey");

  useEffect(() => {
    if (searchParams.get("vocabGate") === "1") {
      setOpen(true);
    }
  }, [searchParams]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.serviceWorker) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string };
      if (data?.type !== "push-navigate" || typeof data.url !== "string") return;
      router.push(data.url);
      if (data.url.includes("vocabGate=1")) {
        setOpen(true);
        setReloadKey((k) => k + 1);
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [router]);

  const handleScheduleOpen = useCallback(() => {
    setOpen(true);
    setReloadKey((k) => k + 1);
  }, []);

  useVocabGateInAppSchedule({
    open: true,
    modalOpen: open,
    onShouldOpen: handleScheduleOpen,
  });

  function handleClose() {
    setOpen(false);
    snoozeVocabGatePopup();
    if (searchParams.get("vocabGate")) {
      const next = new URLSearchParams(searchParams.toString());
      next.delete("vocabGate");
      next.delete("cardId");
      next.delete("wordKey");
      const qs = next.toString();
      router.replace(qs ? `/flashcards?${qs}` : "/flashcards");
    }
  }

  return (
    <VocabPushGateModal
      open={open}
      onClose={handleClose}
      urlCardId={urlCardId}
      urlWordKey={urlWordKey}
      reloadKey={reloadKey}
    />
  );
}

export function VocabPushGateLauncher() {
  return (
    <Suspense fallback={null}>
      <VocabPushGateLauncherInner />
    </Suspense>
  );
}
