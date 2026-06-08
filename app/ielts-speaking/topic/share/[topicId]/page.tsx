"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { SpeakingFeedbackPanel } from "@/components/ielts-speaking/SpeakingFeedbackPanel";
import { IeltsPracticePageShell } from "@/components/ielts/IeltsPracticePageShell";
import { useI18n } from "@/components/i18n-provider";
import { parseStoredSpeakingFeedback } from "@/lib/ielts-speaking-feedback-parse";
import { topicPracticePath } from "@/lib/custom-speaking-topic";

type ShareItem = {
  questionId: string;
  part: string;
  number: number;
  questionText: string;
  shareId: string | null;
  transcript: string;
  audioUrl: string | null;
  feedback: unknown;
};

export default function SpeakingTopicSharePage() {
  const { t } = useI18n();
  const params = useParams<{ topicId: string }>();
  const topicId = params.topicId ?? "";
  const [title, setTitle] = useState("");
  const [items, setItems] = useState<ShareItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);

  useEffect(() => {
    if (!topicId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/ielts-speaking/topic-share?topicId=${encodeURIComponent(topicId)}`,
        );
        if (res.status === 403) {
          if (!cancelled) setForbidden(true);
          return;
        }
        const json = await res.json();
        if (!cancelled && res.ok) {
          setTitle(json.title ?? "");
          setItems(json.items ?? []);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [topicId]);

  if (loading) {
    return (
      <IeltsPracticePageShell className="px-4 py-12 text-center text-sm text-zinc-500">
        {t("loading")}
      </IeltsPracticePageShell>
    );
  }

  if (forbidden) {
    return (
      <IeltsPracticePageShell className="px-4 py-12 text-center text-sm text-zinc-600 dark:text-zinc-400">
        {t("speakingShareNotPublic")}
      </IeltsPracticePageShell>
    );
  }

  return (
    <IeltsPracticePageShell>
      <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
        {title}
      </h1>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        {t("speakingTopicSharePageHint")}
      </p>
      <Link
        href={topicPracticePath(topicId)}
        className="mt-3 inline-block text-sm font-medium text-sky-700 underline dark:text-sky-300"
      >
        {t("speakingTopicOpenPractice")}
      </Link>

      <ul className="mt-8 space-y-6">
        {items.length === 0 ? (
          <li className="rounded-xl border border-dashed border-zinc-300 py-10 text-center text-sm text-zinc-500 dark:border-zinc-700">
            {t("speakingTopicShareEmpty")}
          </li>
        ) : (
          items.map((item) => {
            const feedback = parseStoredSpeakingFeedback(item.feedback);
            return (
              <li
                key={item.questionId}
                className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <p className="text-xs font-semibold uppercase text-zinc-500">
                  Part {item.part} · Q{item.number}
                </p>
                <p className="mt-2 whitespace-pre-line text-sm text-zinc-800 dark:text-zinc-100">
                  {item.questionText}
                </p>
                {item.audioUrl ? (
                  <audio controls src={item.audioUrl} className="mt-3 w-full max-w-md" />
                ) : null}
                {item.transcript ? (
                  <p className="mt-3 text-sm italic text-zinc-600 dark:text-zinc-400">
                    {item.transcript}
                  </p>
                ) : null}
                {feedback ? (
                  <div className="mt-4">
                    <SpeakingFeedbackPanel
                      part={item.part as "1" | "2" | "3"}
                      feedback={feedback}
                      t={t}
                    />
                  </div>
                ) : null}
              </li>
            );
          })
        )}
      </ul>
    </IeltsPracticePageShell>
  );
}
