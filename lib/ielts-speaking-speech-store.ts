import type { SpeechMetrics } from "@/lib/ielts-speaking-fluency";
import { supabaseForUserData } from "@/lib/supabase-server";

const TABLE = "ielts_speaking_speech_metrics";

/** Keeps a recording's filler / pause numbers for when it is scored. Never throws. */
export async function saveSpeechMetrics(audioPath: string, metrics: SpeechMetrics | null): Promise<void> {
  if (!audioPath || !metrics) return;
  try {
    await supabaseForUserData().from(TABLE).upsert({ audio_path: audioPath, metrics }, { onConflict: "audio_path" });
  } catch (e) {
    console.warn("[speech-metrics] save failed", e);
  }
}

export async function loadSpeechMetrics(audioPath: string): Promise<SpeechMetrics | null> {
  if (!audioPath) return null;
  try {
    const { data } = await supabaseForUserData().from(TABLE).select("metrics").eq("audio_path", audioPath).maybeSingle();
    return (data?.metrics as SpeechMetrics | undefined) ?? null;
  } catch {
    return null;
  }
}
