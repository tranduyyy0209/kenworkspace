"use client";

import { IeltsPracticePageShell } from "@/components/ielts/IeltsPracticePageShell";
import { SpeakingFeedbackPanel } from "@/components/ielts-speaking/SpeakingFeedbackPanel";
import { useI18n } from "@/components/i18n-provider";
import { parseStoredSpeakingFeedback } from "@/lib/ielts-speaking-feedback-parse";
import type { SpeakingFluencyMetrics } from "@/lib/ielts-speaking-fluency";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

type SharePayload = {
  shareId: string;
  questionText: string;
  part: string;
  topicName: string | null;
  transcript: string;
  feedback: unknown;
  fluency: SpeakingFluencyMetrics | null;
  audioUrl: string | null;
  createdAt: string;
};

export default function SpeakingSharePage() {
  const params = useParams();
  const shareId = typeof params.shareId === "string" ? params.shareId : "";
  const { t } = useI18n();
  const [data, setData] = useState<SharePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!shareId) {
      setLoading(false);
      setError("missing");
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/ielts-speaking/share?shareId=${encodeURIComponent(shareId)}`,
        );
        const json = await res.json();
        if (!res.ok) {
          if (!cancelled) setError(json.error || "not_found");
          return;
        }
        if (!cancelled) {
          setData({
            shareId: json.shareId,
            questionText: json.questionText,
            part: json.part,
            topicName: json.topicName,
            transcript: json.transcript,
            feedback: json.feedback,
            fluency: json.fluency,
            audioUrl: json.audioUrl,
            createdAt: json.createdAt,
          });
        }
      } catch {
        if (!cancelled) setError("network");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [shareId]);

  if (loading) {
    return (
      <IeltsPracticePageShell className="px-4 py-12 text-center text-sm text-zinc-500">
        {t("loading")}
      </IeltsPracticePageShell>
    );
  }

  if (error || !data) {
    return (
      <IeltsPracticePageShell className="px-4 py-12 text-center">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {t("speakingShareNotFound")}
        </p>
        <Link
          href="/ielts-speaking"
          className="mt-4 inline-block text-sm font-medium text-zinc-700 hover:underline dark:text-zinc-300"
        >
          IELTS Speaking
        </Link>
      </IeltsPracticePageShell>
    );
  }

  const part = data.part === "2" || data.part === "3" ? data.part : "1";
  const parsedFeedback = parseStoredSpeakingFeedback(data.feedback);

  return (
    <IeltsPracticePageShell className="px-4 py-8 pb-16">
      <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
        {t("speakingShareTitle")}
      </p>
      <h1 className="mt-1 text-xl font-semibold text-zinc-900 dark:text-zinc-100">
        Part {part}
        {data.topicName ? ` · ${data.topicName}` : ""}
      </h1>
      <p className="mt-1 text-xs text-zinc-500">
        {new Date(data.createdAt).toLocaleString()}
      </p>

      <div className="mt-6 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-700 dark:bg-zinc-800/80">
        <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
          {t("question")}
        </p>
        <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-700 dark:text-zinc-300">
          {data.questionText}
        </p>
      </div>

      {data.audioUrl ? (
        <div className="mt-6">
          <p className="mb-2 text-sm font-medium text-zinc-800 dark:text-zinc-200">
            {t("speakingShareListen")}
          </p>
          <audio
            controls
            src={data.audioUrl}
            className="w-full"
            preload="metadata"
          />
        </div>
      ) : (
        <p className="mt-4 text-sm text-amber-700 dark:text-amber-400">
          {t("speakingShareAudioPending")}
        </p>
      )}

      <div className="mt-6">
        <p className="mb-2 text-sm font-medium text-zinc-800 dark:text-zinc-200">
          {t("speakingShareTranscript")}
        </p>
        <p className="whitespace-pre-wrap rounded-xl border border-zinc-200 bg-white p-4 text-sm text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
          {data.transcript || t("speakingShareNoTranscript")}
        </p>
      </div>

      {parsedFeedback ? (
        <SpeakingFeedbackPanel
          part={part}
          feedback={parsedFeedback}
          fluency={data.fluency ?? undefined}
          t={t}
        />
      ) : (
        <p className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
          {t("speakingShareNoFeedbackYet")}
        </p>
      )}
    </IeltsPracticePageShell>
  );
}
