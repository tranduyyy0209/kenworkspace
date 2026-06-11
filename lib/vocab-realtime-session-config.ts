import type { OpenAiTtsVoiceId } from "@/lib/tts-voice-preference";
import { preferredRealtimeVoice } from "@/lib/tts-voice-preference";

/** Realtime session audio — must include output or SDK shallow-merge drops assistant voice. */
export function realtimeSessionAudioConfig(
  speakingSpeed: "slow" | "normal" | "fast",
  transcriptionPrompt = "User speaks English.",
  options?: { patientTurnTaking?: boolean; ieltsSpeaking?: boolean },
) {
  const ielts = options?.ieltsSpeaking === true;
  const patient = !ielts && options?.patientTurnTaking === true;
  const silenceDurationMs = ielts
    ? speakingSpeed === "slow"
      ? 4800
      : speakingSpeed === "normal"
        ? 4000
        : 3200
    : patient
      ? speakingSpeed === "slow"
        ? 4500
        : speakingSpeed === "normal"
          ? 3800
          : 3000
      : speakingSpeed === "slow"
        ? 2600
        : speakingSpeed === "normal"
          ? 2100
          : 1500;

  return {
    outputModalities: ["audio"] as ("text" | "audio")[],
    audio: {
      input: {
        turnDetection: {
          type: "server_vad" as const,
          createResponse: true,
          silenceDurationMs,
          threshold: ielts ? 0.76 : patient ? 0.76 : 0.68,
          prefixPaddingMs: ielts ? 500 : patient ? 500 : 400,
          interruptResponse: ielts,
        },
        transcription: {
          model: "whisper-1" as const,
          language: "en" as const,
          prompt: transcriptionPrompt,
        },
      },
      output: {
        format: { type: "audio/pcm" as const, rate: 24000 },
        voice: (typeof window !== "undefined"
          ? preferredRealtimeVoice()
          : "shimmer") as OpenAiTtsVoiceId,
      },
    },
  };
}

export function vocabRealtimeSessionConfig(speakingSpeed: "slow" | "normal" | "fast") {
  return realtimeSessionAudioConfig(
    speakingSpeed,
    "User speaks English; vocabulary practice.",
    { patientTurnTaking: true },
  );
}

export function ieltsSpeakingRealtimeSessionConfig(
  speakingSpeed: "slow" | "normal" | "fast",
) {
  return realtimeSessionAudioConfig(
    speakingSpeed,
    "IELTS Speaking practice in English. User may ask to repeat or rephrase the question.",
    { ieltsSpeaking: true },
  );
}

export const VOCAB_REALTIME_KICKOFF_FALLBACK =
  "Explain the word's definition and brief context first, then ask for an example sentence. Do not read synonyms or saved examples.";
