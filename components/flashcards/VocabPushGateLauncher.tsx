"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { VocabPushGateModal } from "@/components/flashcards/VocabPushGateModal";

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

  function handleClose() {
    setOpen(false);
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
