"use client";

import type { ReactNode } from "react";
import { useEffect } from "react";
import { DolphinProvider } from "@/components/dolphin/dolphin-provider";
import { isLocalMacAudioClientHost } from "@/lib/local-mac-audio-access";

function PinkNoiseLifecycle() {
  useEffect(() => {
    if (!isLocalMacAudioClientHost()) return;
    void fetch("/api/blackhole-feed", { method: "POST" });
    return () => {
      void fetch("/api/blackhole-feed", { method: "DELETE" });
    };
  }, []);
  return null;
}

export default function PreplyChatsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <DolphinProvider>
      <PinkNoiseLifecycle />
      {children}
    </DolphinProvider>
  );
}
