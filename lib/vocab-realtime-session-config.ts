/** Realtime session audio — must include output or SDK shallow-merge drops assistant voice. */
export function realtimeSessionAudioConfig(
  speakingSpeed: "slow" | "normal" | "fast",
  transcriptionPrompt = "User speaks English.",
  options?: { patientTurnTaking?: boolean },
) {
  const patient = options?.patientTurnTaking === true;
  const silenceDurationMs = patient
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
          threshold: patient ? 0.76 : 0.68,
          prefixPaddingMs: patient ? 500 : 400,
          interruptResponse: false,
        },
        transcription: {
          model: "whisper-1" as const,
          language: "en" as const,
          prompt: transcriptionPrompt,
        },
      },
      output: {
        format: { type: "audio/pcm" as const, rate: 24000 },
        voice: "cedar" as const,
      },
    },
  };
}

export function vocabRealtimeSessionConfig(speakingSpeed: "slow" | "normal" | "fast") {
  return realtimeSessionAudioConfig(
    speakingSpeed,
    "User speaks English; vocabulary practice.",
  );
}

export const VOCAB_REALTIME_KICKOFF_FALLBACK =
  "I'm ready to practice vocabulary. Please start now — greet me briefly in English and ask your first question about the word in your instructions.";
