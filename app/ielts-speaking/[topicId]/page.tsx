"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Mic } from "lucide-react";
import { getTopic } from "@/lib/ielts-speaking-storage";
import { SpeakingTopicTestView } from "@/components/ielts-speaking/speaking-topic-test-view";
import { IeltsPracticePageShell } from "@/components/ielts/IeltsPracticePageShell";
import { useI18n } from "@/components/i18n-provider";

export default function IeltsSpeakingTopicPage() {
  const { t } = useI18n();
  const params = useParams<{ topicId: string }>();
  const topicId = params.topicId ?? "";
  const [topicName, setTopicName] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (!topicId) {
      setLoading(false);
      setMissing(true);
      return;
    }
    let cancelled = false;
    void getTopic(topicId).then((topic) => {
      if (cancelled) return;
      if (!topic) {
        setMissing(true);
      } else {
        setTopicName(topic.name);
        setIsPublic(topic.isPublic !== false);
      }
      setLoading(false);
    });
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

  if (missing) {
    return (
      <IeltsPracticePageShell className="px-4 py-12 text-center">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {t("topicNotFound")}
        </p>
        <Link
          href="/ielts-speaking"
          className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-zinc-800 dark:text-zinc-200"
        >
          <ArrowLeft className="h-4 w-4" />
          {t("backToSpeaking")}
        </Link>
      </IeltsPracticePageShell>
    );
  }

  return (
    <IeltsPracticePageShell>
      <div className="mb-4 flex items-center gap-3">
        <Link
          href="/ielts-speaking"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="h-4 w-4" />
          {t("backToSpeaking")}
        </Link>
      </div>
      <div className="mb-4 flex items-center gap-2">
        <Mic className="h-5 w-5 text-zinc-500" />
        <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
          {topicName}
        </h1>
      </div>
      <p className="mb-6 text-sm text-zinc-600 dark:text-zinc-400">
        {t("ieltsSpeakingTopicPageHint")}
      </p>
      <SpeakingTopicTestView
        topicId={topicId}
        topicName={topicName}
        isPublic={isPublic}
      />
    </IeltsPracticePageShell>
  );
}
