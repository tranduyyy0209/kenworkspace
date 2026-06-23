"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { VocabPushGateModal } from "@/components/flashcards/VocabPushGateModal";
import { useVocabGateInAppSchedule } from "@/components/flashcards/use-vocab-gate-in-app-schedule";
import { useDailyTasks } from "@/components/daily-tasks/daily-tasks-context";
import { VOCAB_GATE_OPEN_EVENT } from "@/lib/vocab-gate-open";
import { snoozeVocabGatePopup } from "@/lib/vocab-gate-in-app-schedule";
import {
  VOCAB_AI_COUNTER_KEY,
  isVocabAiDailyComplete,
} from "@/lib/vocab-ai-daily";

function VocabPushGateLauncherInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { counters } = useDailyTasks();
  const [open, setOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const urlCardId = searchParams.get("cardId");
  const urlWordKey = searchParams.get("wordKey");

  const vocabCount = counters[VOCAB_AI_COUNTER_KEY] ?? 0;

  const vocabDailyComplete = isVocabAiDailyComplete(vocabCount);

  const stripVocabGateFromUrl = useCallback(() => {
    if (!searchParams.get("vocabGate")) return;
    const next = new URLSearchParams(searchParams.toString());
    next.delete("vocabGate");
    next.delete("cardId");
    next.delete("wordKey");
    const qs = next.toString();
    router.replace(qs ? `/flashcards?${qs}` : "/flashcards");
  }, [router, searchParams]);

  const openPopup = useCallback(() => {
    if (isVocabAiDailyComplete(vocabCount)) {
      stripVocabGateFromUrl();
      return;
    }
    setOpen(true);
    setReloadKey((k) => k + 1);
  }, [vocabCount, stripVocabGateFromUrl]);

  const handleClose = useCallback(() => {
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
  }, [router, searchParams]);

  useEffect(() => {
    if (searchParams.get("vocabGate") === "1") {
      if (vocabDailyComplete) {
        stripVocabGateFromUrl();
        return;
      }
      openPopup();
    }
  }, [searchParams, openPopup, vocabDailyComplete, stripVocabGateFromUrl]);

  useEffect(() => {
    const onOpen = () => openPopup();
    window.addEventListener(VOCAB_GATE_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(VOCAB_GATE_OPEN_EVENT, onOpen);
  }, [openPopup]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.serviceWorker) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string };
      if (data?.type !== "push-navigate" || typeof data.url !== "string") return;
      router.push(data.url);
      if (data.url.includes("vocabGate=1")) {
        openPopup();
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [router, openPopup]);

  useEffect(() => {
    if (open && vocabDailyComplete) {
      setOpen(false);
      stripVocabGateFromUrl();
    }
  }, [open, vocabDailyComplete, stripVocabGateFromUrl]);

  const handleScheduleOpen = useCallback(() => {
    openPopup();
  }, [openPopup]);

  useVocabGateInAppSchedule({
    open: true,
    modalOpen: open,
    onShouldOpen: handleScheduleOpen,
  });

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
