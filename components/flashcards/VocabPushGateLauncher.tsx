"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { VocabPushGateModal } from "@/components/flashcards/VocabPushGateModal";

function VocabPushGateLauncherInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (searchParams.get("vocabGate") === "1") {
      setOpen(true);
    }
  }, [searchParams]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.serviceWorker) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string };
      if (data?.type === "push-navigate" && typeof data.url === "string") {
        router.push(data.url);
        if (data.url.includes("vocabGate=1")) setOpen(true);
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [router]);

  function handleClose() {
    setOpen(false);
    if (searchParams.get("vocabGate")) {
      router.replace("/flashcards");
    }
  }

  return <VocabPushGateModal open={open} onClose={handleClose} />;
}

export function VocabPushGateLauncher() {
  return (
    <Suspense fallback={null}>
      <VocabPushGateLauncherInner />
    </Suspense>
  );
}
