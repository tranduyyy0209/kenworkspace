"use client";

import dynamic from "next/dynamic";
import { useCallback, useMemo } from "react";
import { useI18n } from "@/components/i18n-provider";
import type { SpeakingQuestion } from "@/lib/ielts-speaking-storage";
import {
  buildIeltsSpeakingAiPreamble,
  buildIeltsSpeakingKickoff,
} from "@/lib/ielts-speaking-ai-tutor-context";

const CallKenPage = dynamic(
  () =>
    import("@/features/call-ken/routes/index").then((m) => m.CallKenPage),
  {
    ssr: false,
    loading: () => (
      <div className="py-4 text-center text-xs text-zinc-500">…</div>
    ),
  },
);

/** Live AI examiner — auto-connects; ask & answer by voice (no Start button). */
export function SpeakingAiPracticePanel({
  question,
  topicName,
}: {
  question: SpeakingQuestion;
  topicName?: string;
}) {
  const { t } = useI18n();

  const preamble = useMemo(
    () => buildIeltsSpeakingAiPreamble(question, topicName),
    [question, topicName],
  );

  const kickoff = useMemo(
    () => buildIeltsSpeakingKickoff(question),
    [question],
  );

  const getApiKey = useCallback(async () => {
    const { fetchRealtimeClientSecret } = await import(
      "@/lib/fetch-realtime-client-secret"
    );
    return { apiKey: await fetchRealtimeClientSecret() };
  }, []);

  return (
    <div className="mt-4 rounded-xl border border-violet-200/80 bg-violet-50/40 p-4 dark:border-violet-900/50 dark:bg-violet-950/20">
      <p className="text-sm font-semibold text-violet-950 dark:text-violet-100">
        {t("speakingAiLiveTitle")}
      </p>
      <p className="mt-0.5 text-xs text-violet-800/90 dark:text-violet-200/80">
        {t("speakingAiLiveHint")}
      </p>
      <div className="mt-3">
        <CallKenPage
          getApiKey={getApiKey}
          layout="embedded"
          embeddedVariant="vocab"
          initialModeId="exam"
          realtimeSessionPreset="ielts-speaking"
          instructionPreambleOverride={preamble}
          vocabSessionKickoffText={kickoff}
          embeddedTitle={t("speakingAiLiveTutorTitle")}
          hideVoiceSettings
        />
      </div>
    </div>
  );
}
