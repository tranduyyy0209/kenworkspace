"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { VocabPushGateModal } from "@/components/flashcards/VocabPushGateModal";
import { VOCAB_GATE_OPEN_EVENT } from "@/lib/vocab-gate-open";
import { snoozeVocabGatePopup } from "@/lib/vocab-gate-in-app-schedule";

function VocabPushGateLauncherInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const urlCardId = searchParams.get("cardId");
  const urlWordKey = searchParams.get("wordKey");

  const stripVocabGateFromUrl = useCallback(() => {
    if (!searchParams.get("vocabGate")) return;
    const next = new URLSearchParams(searchParams.toString());
    next.delete("vocabGate");
    next.delete("cardId");
    next.delete("wordKey");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  }, [router, searchParams, pathname]);

  const openPopup = useCallback(() => {
    setOpen(true);
    setReloadKey((k) => k + 1);
  }, []);

  const handleClose = useCallback(() => {
    setOpen(false);
    snoozeVocabGatePopup();
    if (searchParams.get("vocabGate")) {
      const next = new URLSearchParams(searchParams.toString());
      next.delete("vocabGate");
      next.delete("cardId");
      next.delete("wordKey");
      const qs = next.toString();
      // Same page, only without the popup params (never jump to /flashcards).
      router.replace(qs ? `${pathname}?${qs}` : pathname);
    }
  }, [router, searchParams, pathname]);

  useEffect(() => {
    if (searchParams.get("vocabGate") === "1") {
      openPopup();
    }
  }, [searchParams, openPopup]);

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

  // No timed auto-popup: the modal opens only from the button/event, a ?vocabGate=1 link or a push notification tap.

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
