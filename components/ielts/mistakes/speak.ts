"use client";

import { speakKokoro } from "@/lib/kokoro-speak";

/** Read English aloud with the app's Kokoro voice; fall back to the browser voice. */
export async function speakEnglish(text: string, rate = 1): Promise<void> {
  const spoken = text.trim();
  if (!spoken) return;
  const ok = await speakKokoro(spoken, { rate }).catch(() => false);
  if (ok) return;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(spoken);
  u.lang = "en-GB";
  u.rate = rate;
  window.speechSynthesis.speak(u);
}
