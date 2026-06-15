"use client";

import { HighlightableSegment } from "@/components/ielts";
import { SpeakingCamMockReview } from "@/components/ielts-speaking/speaking-cam-mock-review";
import { SpeakingCamReviewLayer } from "@/components/ielts-speaking/speaking-cam-review-layer";
import { SpeakingFeedbackPanel } from "@/components/ielts-speaking/SpeakingFeedbackPanel";
import { IeltsPracticePageShell } from "@/components/ielts/IeltsPracticePageShell";
import { useI18n } from "@/components/i18n-provider";
import { parseStoredSpeakingFeedback } from "@/lib/ielts-speaking-feedback-parse";
import type { CamMockConversationTurn } from "@/lib/speaking-cam-mock-session";
import { speakingCamSegmentId } from "@/lib/speaking-cam-segment-id";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

type CamShareItem = {
  questionId: string;
  part: string;
  number: number;
  questionText: string;
  shareId: string | null;
  transcript: string;
  audioUrl: string | null;
  feedback: unknown;
  updatedAt: string | null;
};

export default function SpeakingCamSharePage() {
  const params = useParams<{ setId: string; testId: string }>();
  const setId = params.setId ?? "";
  const testId = params.testId ?? "";
  const { t } = useI18n();
  const [data, setData] = useState<{
    title: string;
    items: CamShareItem[];
    mockSession: {
      conversation: CamMockConversationTurn[];
      overallBand: number | null;
      completedAt: string | null;
      audioUrl: string | null;
      backfilled?: boolean;
      audioParts?: { turnId: string; label: string; audioUrl: string | null }[];
    } | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!setId || !testId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/ielts-speaking/cam-share?setId=${encodeURIComponent(setId)}&testId=${encodeURIComponent(testId)}`,
        );
        const json = await res.json();
        if (!cancelled && res.ok) {
          setData({
            title: json.title,
            items: json.items,
            mockSession: json.mockSession ?? null,
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [setId, testId]);

  if (loading) {
    return (
      <IeltsPracticePageShell className="px-4 py-12 text-center text-sm text-zinc-500">
        {t("loading")}
      </IeltsPracticePageShell>
    );
  }

  if (!data) {
    return (
      <IeltsPracticePageShell className="px-4 py-12 text-center">
        <p className="text-sm text-zinc-600">{t("speakingShareNotFound")}</p>
        <Link href="/ielts/speaking" className="mt-4 inline-block text-sm font-medium text-zinc-700 hover:underline dark:text-zinc-300">
          IELTS Speaking
        </Link>
      </IeltsPracticePageShell>
    );
  }

  const recorded = data.items.filter((i) => i.audioUrl || i.transcript);
  const testPagePath = `/ielts-speaking/cam/${encodeURIComponent(setId)}/${encodeURIComponent(testId)}`;
  const hasMock =
    data.mockSession &&
    (data.mockSession.conversation.length > 0 || data.mockSession.audioUrl);

  return (
    <IeltsPracticePageShell className="px-4 py-8 pb-16">
      <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
        {t("speakingCamShareTitle")}
      </p>
      <h1 className="mt-1 text-xl font-semibold text-zinc-900 dark:text-zinc-100">
        {data.title}
      </h1>
      {!hasMock ? (
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          {t("speakingCamShareDesc").replace("{n}", String(recorded.length)).replace(
            "{total}",
            String(data.items.length),
          )}
        </p>
      ) : null}
      <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
        Shared review notes appear on the{" "}
        <Link href={testPagePath} className="font-medium text-violet-700 hover:underline dark:text-violet-300">
          interactive test page
        </Link>
        . Select text there (or below) to view or add notes — no login required.
      </p>

      {hasMock && data.mockSession ? (
        <SpeakingCamMockReview
          title={data.title}
          conversation={data.mockSession.conversation}
          overallBand={data.mockSession.overallBand}
          completedAt={data.mockSession.completedAt}
          audioUrl={data.mockSession.audioUrl}
          backfilled={data.mockSession.backfilled}
          audioParts={data.mockSession.audioParts}
          conversationOnly
        />
      ) : null}

      <SpeakingCamReviewLayer setId={setId} testId={testId}>
        {!hasMock ? (
        <ol className="mt-8 space-y-10">
          {data.items.map((item) => {
            const fb = parseStoredSpeakingFeedback(item.feedback);
            const part =
              item.part === "2" || item.part === "3" ? item.part : "1";
            return (
              <li
                key={item.questionId}
                className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
              >
                <p className="text-xs font-semibold uppercase text-zinc-500">
                  Part {item.part} · {t("speakingQuestionN").replace("{n}", String(item.number))}
                </p>
                <p className="mt-2 whitespace-pre-line text-sm text-zinc-800 dark:text-zinc-200">
                  <HighlightableSegment id={speakingCamSegmentId(part, item.number)}>
                    {item.questionText}
                  </HighlightableSegment>
                </p>

                {!item.audioUrl && !item.transcript ? (
                  <p className="mt-3 text-xs text-zinc-400">{t("speakingCamNotRecordedYet")}</p>
                ) : (
                  <>
                    {item.audioUrl ? (
                      <div className="mt-4">
                        <p className="mb-1 text-xs font-medium text-zinc-600">
                          {t("speakingShareListen")}
                        </p>
                        <audio controls src={item.audioUrl} className="w-full" preload="metadata" />
                      </div>
                    ) : null}
                    {item.transcript ? (
                      <div className="mt-4">
                        <p className="mb-1 text-xs font-medium text-zinc-600">
                          {t("speakingShareTranscript")}
                        </p>
                        <p className="rounded-lg bg-zinc-50 p-3 text-sm text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                          {item.transcript}
                        </p>
                      </div>
                    ) : null}
                    {fb ? (
                      <div className="mt-4">
                        <SpeakingFeedbackPanel part={part} feedback={fb} t={t} />
                      </div>
                    ) : null}
                  </>
                )}
              </li>
            );
          })}
        </ol>
        ) : null}
      </SpeakingCamReviewLayer>
    </IeltsPracticePageShell>
  );
}
