"use client";

import { useCallback, useEffect, useState } from "react";
import {
  addTopic,
  deleteTopic,
  getTopics,
  updateTopic,
} from "@/lib/ielts-speaking-storage";
import { IeltsHubTopics } from "@/components/ielts/hub/IeltsHubTopics";
import { readClientCache, writeClientCache } from "@/lib/client-cache";
import { useI18n } from "@/components/i18n-provider";

type TopicRow = { id: string; name: string; count: number };
const CACHE_KEY = "speaking-topics";

export function SpeakingHubHeroSection() {
  const { t } = useI18n();
  const [topics, setTopics] = useState<TopicRow[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const [list, counts] = await Promise.all([
        getTopics(),
        fetch("/api/ielts/question-counts").then(
          (r): Promise<Record<string, number>> | Record<string, number> =>
            r.ok ? r.json() : {},
        ),
      ]);
      const next = list.map((topic) => ({
        id: topic.id,
        name: topic.name,
        count: counts?.[topic.id] ?? 0,
      }));
      setTopics(next);
      writeClientCache(CACHE_KEY, next);
    } catch {
      setTopics([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // The last list at once, the fresh one when it arrives.
    const last = readClientCache<TopicRow[]>(CACHE_KEY);
    if (last) {
      setTopics(last);
      setLoading(false);
    }
    void refresh();
  }, [refresh]);

  async function handleDelete(id: string) {
    if (!window.confirm(t("confirmDeleteTopic"))) return;
    try {
      await deleteTopic(id);
      await refresh();
    } catch {
      /* ignore */
    }
  }

  async function handleRename(id: string, name: string) {
    try {
      await updateTopic(id, { name });
      await refresh();
    } catch {
      /* ignore */
    }
  }

  return (
    <IeltsHubTopics
      skill="speaking"
      title={t("speakingHubMyTopics")}
      addLabel={t("newTopic")}
      placeholder={t("topicNamePlaceholder")}
      emptyLabel={t("noTopicsYet")}
      loading={loading}
      topics={topics.map(({ id, name, count }) => ({
        id,
        name,
        href: `/ielts-speaking/${id}`,
        subtitle:
          count === 1
            ? t("questionSingular")
            : t("questionPlural").replace("{n}", String(count)),
      }))}
      onAdd={async (name) => {
        await addTopic(name);
        await refresh();
      }}
      onRename={(id, name) => void handleRename(id, name)}
      onDelete={(id) => void handleDelete(id)}
    />
  );
}
