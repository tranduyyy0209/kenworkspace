"use client";

import { useCallback, useEffect, useState } from "react";
import { BookOpen, ChevronDown, Loader2, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { SpeakingTopicVocabPracticeModal } from "@/components/ielts-speaking/SpeakingTopicVocabPracticeModal";
import {
  addTopicVocabItem,
  addTopicVocabItems,
  getTopicVocab,
  removeTopicVocabItem,
  updateTopicVocabItem,
  type VocabItem,
} from "@/lib/ielts-speaking-storage";
import type { GeneratedTopicVocabItem } from "@/lib/speaking-topic-generate-api";

export function SpeakingTopicVocabSection({
  topicId,
  topicName,
}: {
  topicId: string;
  topicName: string;
}) {
  const { t, locale } = useI18n();
  const [items, setItems] = useState<VocabItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [word, setWord] = useState("");
  const [explanation, setExplanation] = useState("");
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [generateLoading, setGenerateLoading] = useState(false);
  const [generateSaving, setGenerateSaving] = useState(false);
  const [generated, setGenerated] = useState<GeneratedTopicVocabItem[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editWord, setEditWord] = useState("");
  const [editExplanation, setEditExplanation] = useState("");
  const [editExample, setEditExample] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [practiceItem, setPracticeItem] = useState<VocabItem | null>(null);
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      setItems(await getTopicVocab(topicId));
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [topicId]);

  useEffect(() => {
    setLoading(true);
    void refresh();
  }, [refresh]);

  async function handleAdd() {
    const trimmed = word.trim();
    if (!trimmed) return;
    setSaving(true);
    try {
      await addTopicVocabItem(topicId, trimmed, explanation.trim() || undefined);
      setWord("");
      setExplanation("");
      setAdding(false);
      await refresh();
    } catch {
      /* ignore */
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove(index: number) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(t("speakingTopicVocabDeleteConfirm"))
    ) {
      return;
    }
    try {
      await removeTopicVocabItem(topicId, index);
      if (editingIndex === index) setEditingIndex(null);
      await refresh();
    } catch {
      /* ignore */
    }
  }

  function startEdit(index: number) {
    const item = items[index];
    if (!item) return;
    setEditingIndex(index);
    setEditWord(item.word);
    setEditExplanation(item.explanation ?? "");
    setEditExample(item.example ?? "");
  }

  async function handleSaveEdit() {
    if (editingIndex === null || !editWord.trim()) return;
    setEditSaving(true);
    try {
      await updateTopicVocabItem(
        topicId,
        editingIndex,
        editWord.trim(),
        editExplanation.trim() || undefined,
        editExample.trim() || undefined,
      );
      setEditingIndex(null);
      await refresh();
    } catch {
      /* ignore */
    } finally {
      setEditSaving(false);
    }
  }

  function vocabKey(item: GeneratedTopicVocabItem, index: number): string {
    return `${index}-${item.word}`;
  }

  async function handleGenerateVocab() {
    setGenerateLoading(true);
    setGenerateError(null);
    setGenerateOpen(true);
    try {
      const res = await fetch("/api/ielts-speaking/topic-generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "vocab",
          topicName,
          locale,
          existingVocab: items.map((i) => i.word),
        }),
      });
      const data = (await res.json()) as {
        items?: GeneratedTopicVocabItem[];
        error?: string;
      };
      if (!res.ok || !data.items?.length) {
        throw new Error(data.error ?? "Failed");
      }
      setGenerated(data.items);
      setSelected(
        new Set(data.items.map((item, i) => vocabKey(item, i))),
      );
    } catch {
      setGenerateError(t("speakingTopicGenerateVocabError"));
      setGenerated([]);
      setSelected(new Set());
    } finally {
      setGenerateLoading(false);
    }
  }

  function toggleVocab(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function handleAddSelectedVocab() {
    const picked = generated.filter((item, i) =>
      selected.has(vocabKey(item, i)),
    );
    if (!picked.length) return;
    setGenerateSaving(true);
    setGenerateError(null);
    try {
      await addTopicVocabItems(topicId, picked);
      setGenerateOpen(false);
      setGenerated([]);
      setSelected(new Set());
      await refresh();
    } catch {
      setGenerateError(t("speakingTopicGenerateVocabError"));
    } finally {
      setGenerateSaving(false);
    }
  }

  return (
    <section className="mb-4 rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 dark:border-zinc-700 dark:bg-zinc-900/40">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-200/80 dark:bg-zinc-800">
            <BookOpen className="h-4 w-4 text-zinc-600 dark:text-zinc-400" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {t("speakingTopicVocabTitle")}
              {items.length > 0 ? (
                <span className="ml-1.5 font-normal text-zinc-400">
                  ({items.length})
                </span>
              ) : null}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
              {t("speakingTopicVocabHint")}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
          <button
            type="button"
            onClick={() => void handleGenerateVocab()}
            disabled={generateLoading}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-900 hover:bg-sky-100 disabled:opacity-50 dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-sky-100"
          >
            {generateLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {t("speakingTopicGenerateVocab")}
          </button>
          {!adding ? (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" />
              {t("speakingTopicVocabAdd")}
            </button>
          ) : null}
        </div>
      </div>

      {generateOpen ? (
        <div className="mt-3 rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-950">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-zinc-800 dark:text-zinc-100">
              {t("speakingTopicGenerateVocabTitle")}
            </p>
            {generated.length > 0 ? (
              <span className="text-[11px] text-zinc-500">
                {t("speakingTopicGenerateSelected")
                  .replace("{n}", String(selected.size))
                  .replace("{total}", String(generated.length))}
              </span>
            ) : null}
          </div>
          <p className="mb-2 text-[11px] text-zinc-500 dark:text-zinc-400">
            {t("speakingTopicGenerateVocabHint")}
          </p>

          {generateLoading ? (
            <p className="py-6 text-center text-xs text-zinc-500">
              {t("speakingTopicGenerateVocabLoading")}
            </p>
          ) : generated.length === 0 ? (
            <p className="py-3 text-center text-xs text-zinc-500">
              {generateError ?? t("speakingTopicGenerateVocabEmpty")}
            </p>
          ) : (
            <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
              {generated.map((item, index) => {
                const key = vocabKey(item, index);
                const checked = selected.has(key);
                return (
                  <li key={key}>
                    <label className="flex cursor-pointer items-center gap-2 rounded-md border border-zinc-200 bg-zinc-50/60 px-2 py-1.5 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900/50">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleVocab(key)}
                        className="h-3.5 w-3.5 shrink-0 rounded"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-baseline gap-1.5">
                          <span className="shrink-0 text-[13px] font-medium text-zinc-900 dark:text-zinc-100">
                            {item.word}
                          </span>
                          {item.explanation ? (
                            <span className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                              {item.explanation}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}

          {generateError && generated.length > 0 ? (
            <p className="mt-2 text-xs text-red-600 dark:text-red-400">
              {generateError}
            </p>
          ) : null}

          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleAddSelectedVocab()}
              disabled={generateSaving || selected.size === 0}
              className="rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
            >
              {generateSaving
                ? t("speakingTopicGenerateAdding")
                : t("speakingTopicGenerateAddSelected")}
            </button>
            <button
              type="button"
              onClick={() => {
                setGenerateOpen(false);
                setGenerated([]);
                setSelected(new Set());
                setGenerateError(null);
              }}
              className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs dark:border-zinc-600"
            >
              {t("cancel")}
            </button>
            {!generateLoading && generated.length > 0 ? (
              <button
                type="button"
                onClick={() => void handleGenerateVocab()}
                className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs dark:border-zinc-600"
              >
                {t("speakingTopicGenerateRegenerate")}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {adding ? (
        <div className="mt-3 space-y-2 rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-950">
          <input
            value={word}
            onChange={(e) => setWord(e.target.value)}
            placeholder={t("speakingTopicVocabWordPlaceholder")}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleAdd();
              if (e.key === "Escape") setAdding(false);
            }}
            className="h-9 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100"
          />
          <input
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder={t("speakingTopicVocabExplanationPlaceholder")}
            className="h-9 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleAdd()}
              disabled={!word.trim() || saving}
              className="rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
            >
              {t("add")}
            </button>
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setWord("");
                setExplanation("");
              }}
              className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm dark:border-zinc-600"
            >
              {t("cancel")}
            </button>
          </div>
        </div>
      ) : null}

      <div className="mt-3">
        {loading ? (
          <p className="text-xs text-zinc-500">{t("loadingDots")}</p>
        ) : items.length === 0 ? (
          <p className="rounded-lg border border-dashed border-zinc-200 bg-white px-3 py-4 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900/60 dark:text-zinc-400">
            {t("speakingTopicVocabEmpty")}
          </p>
        ) : (
            <ul className="max-h-[min(14rem,36vh)] divide-y divide-zinc-100 overflow-y-auto rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-700 dark:bg-zinc-900">
            {items.map((item, index) => {
              const isEditing = editingIndex === index;
              const isExpanded = expandedIndex === index;
              const hasDetail = Boolean(item.explanation || item.example);
              return (
                <li key={`${item.word}-${index}`}>
                  {isEditing ? (
                    <div className="space-y-2 p-2.5">
                      <input
                        value={editWord}
                        onChange={(e) => setEditWord(e.target.value)}
                        className="h-8 w-full rounded-md border border-zinc-300 bg-white px-2.5 text-sm dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100"
                        placeholder={t("speakingTopicVocabWordPlaceholder")}
                      />
                      <input
                        value={editExplanation}
                        onChange={(e) => setEditExplanation(e.target.value)}
                        className="h-8 w-full rounded-md border border-zinc-300 bg-white px-2.5 text-sm dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100"
                        placeholder={t("speakingTopicVocabExplanationPlaceholder")}
                      />
                      <input
                        value={editExample}
                        onChange={(e) => setEditExample(e.target.value)}
                        className="h-8 w-full rounded-md border border-zinc-300 bg-white px-2.5 text-sm dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100"
                        placeholder={t("speakingTopicVocabExamplePlaceholder")}
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveEdit()}
                          disabled={!editWord.trim() || editSaving}
                          className="rounded-md bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
                        >
                          {t("speakingTopicVocabSave")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingIndex(null)}
                          className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs dark:border-zinc-600"
                        >
                          {t("cancel")}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="group flex items-center gap-1 px-2 py-1.5">
                        {hasDetail ? (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedIndex(isExpanded ? null : index)
                            }
                            className="shrink-0 rounded p-0.5 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                            aria-expanded={isExpanded}
                            aria-label={t("speakingTopicVocabToggleDetail")}
                          >
                            <ChevronDown
                              className={`h-3.5 w-3.5 transition ${isExpanded ? "rotate-180" : ""}`}
                            />
                          </button>
                        ) : (
                          <span className="w-4 shrink-0" />
                        )}
                        <button
                          type="button"
                          onClick={() => setPracticeItem(item)}
                          className="min-w-0 flex-1 text-left"
                          title={item.explanation ?? item.word}
                        >
                          <div className="flex min-w-0 items-baseline gap-1.5">
                            <span className="shrink-0 text-[13px] font-medium text-zinc-900 dark:text-zinc-100">
                              {item.word}
                            </span>
                            {item.explanation && !isExpanded ? (
                              <span className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                                {item.explanation}
                              </span>
                            ) : null}
                          </div>
                        </button>
                        <div className="flex shrink-0 items-center opacity-80 group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={() => setPracticeItem(item)}
                            className="rounded p-1 text-violet-600 hover:bg-violet-50 dark:text-violet-400 dark:hover:bg-violet-950/40"
                            title={t("speakingTopicVocabPractice")}
                            aria-label={t("speakingTopicVocabPractice")}
                          >
                            <Sparkles className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(index)}
                            className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
                            title={t("speakingTopicVocabEdit")}
                            aria-label={t("speakingTopicVocabEdit")}
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRemove(index)}
                            className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950"
                            title={t("deleteTopicTitle")}
                            aria-label={t("ariaDeleteTopic")}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      {isExpanded && hasDetail ? (
                        <div className="border-t border-zinc-100 bg-zinc-50/80 px-3 py-2 text-[11px] leading-relaxed text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950/50 dark:text-zinc-400">
                          {item.explanation ? (
                            <p>{item.explanation}</p>
                          ) : null}
                          {item.example ? (
                            <p className={item.explanation ? "mt-1 italic" : ""}>
                              {item.example}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <SpeakingTopicVocabPracticeModal
        open={practiceItem !== null}
        item={practiceItem}
        onClose={() => setPracticeItem(null)}
      />
    </section>
  );
}
