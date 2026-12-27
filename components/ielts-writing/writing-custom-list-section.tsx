"use client";

import { useEffect, useState } from "react";
import { Globe, GlobeLock } from "lucide-react";
import { readClientCache, writeClientCache } from "@/lib/client-cache";
import { useI18n } from "@/components/i18n-provider";
import {
  addWritingTopic,
  deleteWritingTopic,
  getWritingTopics,
  updateWritingTopic,
  type WritingTopic,
} from "@/lib/writing-custom-storage";
import { writingCustomPracticePath } from "@/lib/custom-writing-ids";
import { IeltsHubTopics } from "@/components/ielts/hub/IeltsHubTopics";

const CACHE_KEY = "writing-topics";

export function WritingCustomListSection() {
  const { t } = useI18n();
  const [topics, setTopics] = useState<WritingTopic[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  async function refresh() {
    try {
      const [topicList, countMap] = await Promise.all([
        getWritingTopics(),
        fetch("/api/writing/prompt-counts").then((r) => (r.ok ? r.json() : {})),
      ]);
      setTopics(topicList);
      setCounts(countMap ?? {});
      writeClientCache(CACHE_KEY, { topics: topicList, counts: countMap ?? {} });
    } catch {
      setTopics([]);
      setCounts({});
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // The last list at once, the fresh one when it arrives.
    const last = readClientCache<{ topics: WritingTopic[]; counts: Record<string, number> }>(CACHE_KEY);
    if (last) {
      setTopics(last.topics);
      setCounts(last.counts);
      setLoading(false);
    }
    void refresh();
  }, []);

  async function handleTogglePublic(topic: WritingTopic) {
    await updateWritingTopic(topic.id, { isPublic: !topic.isPublic });
    await refresh();
  }

  async function handleDelete(id: string) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(t("confirmDeleteTopic"))
    ) {
      return;
    }
    await deleteWritingTopic(id);
    await refresh();
  }

  async function handleRename(id: string, name: string) {
    await updateWritingTopic(id, { name });
    await refresh();
  }

  return (
    <IeltsHubTopics
      skill="writing"
      title={t("speakingHubMyTopics")}
      addLabel={t("newTopic")}
      placeholder={t("writingTopicNamePlaceholder")}
      emptyLabel={t("writingNoTopicsYet")}
      loading={loading}
      topics={topics.map(({ id, name }) => {
        const count = counts[id] ?? 0;
        return {
          id,
          name,
          href: writingCustomPracticePath(id),
          subtitle:
            count === 1
              ? t("writingPromptCountSingular")
              : t("writingPromptCountPlural").replace("{n}", String(count)),
        };
      })}
      onAdd={async (name) => {
        await addWritingTopic(name);
        await refresh();
      }}
      onRename={(id, name) => void handleRename(id, name)}
      onDelete={(id) => void handleDelete(id)}
      extraAction={(id, className) => {
        const topic = topics.find((item) => item.id === id);
        if (!topic) return null;
        const Icon = topic.isPublic ? Globe : GlobeLock;
        const label = topic.isPublic
          ? t("speakingSharePublicOn")
          : t("speakingSharePublicOff");
        return (
          <button
            type="button"
            onClick={() => void handleTogglePublic(topic)}
            className={className}
            title={label}
            aria-label={label}
          >
            <Icon className="h-3.5 w-3.5" />
          </button>
        );
      }}
    />
  );
}
