import { preferredRealtimeVoice } from "@/lib/tts-voice-preference";

export async function fetchRealtimeClientSecret(): Promise<string> {
  const voice = preferredRealtimeVoice();
  const res = await fetch(
    `/api/realtime-client-secret?voice=${encodeURIComponent(voice)}`,
  );
  const data = (await res.json()) as { apiKey?: string; error?: string };
  if (!res.ok || !data.apiKey) {
    throw new Error(data.error ?? "Could not start realtime session");
  }
  return data.apiKey;
}
