"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { IeltsPracticePageShell } from "@/components/ielts/IeltsPracticePageShell";
import { WritingTopicTestView } from "@/components/ielts-writing/writing-topic-test-view";
import { getWritingTopics } from "@/lib/writing-custom-storage";

export default function WritingCustomTopicPage() {
  const { t } = useI18n();
  const params = useParams<{ topicId: string }>();
  const topicId = params.topicId ?? "";
  const [topicName, setTopicName] = useState("");
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (!topicId) {
      setLoading(false);
      setMissing(true);
      return;
    }
    let cancelled = false;
    void getWritingTopics().then((topics) => {
      if (cancelled) return;
      const topic = topics.find((x) => x.id === topicId);
      if (!topic) {
        setMissing(true);
      } else {
        setTopicName(topic.name);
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
          href="/ielts/writing"
          className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-zinc-800 dark:text-zinc-200"
        >
          <ArrowLeft className="h-4 w-4" />
          {t("testList")}
        </Link>
      </IeltsPracticePageShell>
    );
  }

  return (
    <IeltsPracticePageShell>
      <div className="mb-2">
        <Link
          href="/ielts/writing"
          className="inline-flex items-center gap-1.5 text-sm text-zinc-500 transition hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
        >
          <ArrowLeft className="h-4 w-4" />
          {t("testList")}
        </Link>
      </div>
      <WritingTopicTestView topicId={topicId} topicName={topicName} />
    </IeltsPracticePageShell>
  );
}
