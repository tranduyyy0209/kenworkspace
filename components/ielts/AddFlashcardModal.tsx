"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FlashcardHeadwordField } from "@/components/flashcard-headword-field";
import { toast } from "react-toastify";
import { Loader2, Search, X } from "lucide-react";
import { VocabYoutubeButton } from "@/components/vocab/VocabYoutubeButton";
import {
  addFlashcard,
  createFlashcardSet,
  getFlashcardSets,
  suggestFlashcardPlacement,
  type FlashcardSet,
} from "@/lib/flashcard-storage";
import type { SuggestPlacementResult } from "@/lib/flashcard-set-ai";
import { useI18n } from "@/components/i18n-provider";
import { EditableSenseFields } from "@/components/flashcards/EditableSenseFields";
import { dictionaryPosLabel } from "@/lib/dictionary-pos-labels";
import { flashcardTopicLabel } from "@/lib/flashcard-set-topics";
import {
  formatFlashcardIpa,
  preserveLemmaCasingFromSelection,
} from "@/lib/flashcard-display";
import { ieltsGuestFetch } from "@/lib/ielts-guest-fetch";
import { upsertSearchedWord } from "@/lib/library-storage";
import type { DictionaryEntry, PartOfSpeech } from "@/lib/types";
import { plainTextFromExampleHtml } from "@/lib/flashcard-examples";
import {
  entryToEditableDraft,
  snapshotFromEntryDraft,
  type EditableSenseDraft,
} from "@/lib/flashcard-sense-edit";
import {
  formatFlashcardBilingualMeaning,
  flashcardMeaningHasVietnamese,
  parseFlashcardBilingualMeaning,
} from "@/lib/flashcard-bilingual-meaning";
import {
  dictionaryPosToFlashcardDb,
  formatWordWithPosShort,
} from "@/lib/dictionary-pos";

function plainExampleToRteHtml(text: string): string {
  const raw = text.trim();
  if (!raw) return "";
  const esc = raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `<p>${esc}</p>`;
}

type Props = {
  initialWord: string;
  /** Highlighted sentence from the page (preferred over dictionary example). */
  initialExample?: string;
  onClose: () => void;
  onSaved?: () => void;
  /** Bookmarklet popup: full window, no dimmed overlay. */
  popupWindow?: boolean;
  /** Popup / bookmarklet: load dictionary immediately for `initialWord`. */
  autoLookupOnMount?: boolean;
};

export function AddFlashcardModal({
  initialWord,
  initialExample,
  onClose,
  onSaved,
  popupWindow = false,
  autoLookupOnMount = false,
}: Props) {
  const { t } = useI18n();
  const posLabel = (pos: string) => dictionaryPosLabel(pos, t);
  const [sets, setSets] = useState<FlashcardSet[]>([]);
  const [selectedSetId, setSelectedSetId] = useState<string>("");
  const [entry, setEntry] = useState<DictionaryEntry | null>(null);
  const [selectedSenseIndex, setSelectedSenseIndex] = useState(0);
  const [searchInput, setSearchInput] = useState(() => initialWord.trim());
  const [word, setWord] = useState("");
  const [example, setExample] = useState("");
  const [defLoading, setDefLoading] = useState(false);
  const [defError, setDefError] = useState<string | null>(null);
  const [showCreateSet, setShowCreateSet] = useState(false);
  const [newSetName, setNewSetName] = useState("");
  const [saving, setSaving] = useState(false);
  const [placement, setPlacement] = useState<SuggestPlacementResult | null>(null);
  const [placementLoading, setPlacementLoading] = useState(false);
  const [draft, setDraft] = useState<EditableSenseDraft | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const placementAbortRef = useRef<AbortController | null>(null);
  const contextExampleRef = useRef(initialExample?.trim() ?? "");
  const skipDefineDebounceRef = useRef(false);
  const [lookupVersion, setLookupVersion] = useState(0);
  const viEnrichKeyRef = useRef("");

  const definitionPlain = draft
    ? parseFlashcardBilingualMeaning(draft.sense.meaning).english.trim() ||
      draft.sense.meaning.trim()
    : "";

  useEffect(() => {
    setSearchInput(initialWord.trim());
  }, [initialWord]);

  useEffect(() => {
    if (!autoLookupOnMount) return;
    const w = initialWord.trim();
    if (w.length < 2) return;
    skipDefineDebounceRef.current = true;
    setLookupVersion((n) => n + 1);
  }, [autoLookupOnMount, initialWord]);

  useEffect(() => {
    contextExampleRef.current = initialExample?.trim() ?? "";
    const ctx = contextExampleRef.current;
    if (ctx) {
      setExample(plainExampleToRteHtml(ctx));
    }
  }, [initialExample]);

  useEffect(() => {
    getFlashcardSets().then((loaded) => {
      setSets(loaded);
      setSelectedSetId((prev) => prev || loaded[0]?.id || "");
    });
  }, []);

  useEffect(() => {
    const w = searchInput.trim();
    if (w.length < 2) {
      abortRef.current?.abort();
      setEntry(null);
      setDraft(null);
      setWord("");
      setSelectedSenseIndex(0);
      setDefLoading(false);
      setDefError(null);
      return;
    }

    setDefError(null);
    const delay = skipDefineDebounceRef.current ? 0 : 550;
    skipDefineDebounceRef.current = false;

    const timer = setTimeout(() => {
      setDefLoading(true);
      setEntry(null);
      setDraft(null);
      setSelectedSenseIndex(0);
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      ieltsGuestFetch("/api/define", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word: w }),
        signal: ctrl.signal,
      } as RequestInit)
        .then((r) => r.json())
        .then((data) => {
          if (ctrl.signal.aborted) return;
          const parsed = data as DictionaryEntry & { error?: string };
          if (parsed?.error || !parsed?.senses?.length) {
            setDefError(t("flashcardDefineLoadError"));
            setEntry(null);
            return;
          }
          const lemma = preserveLemmaCasingFromSelection(
            w,
            parsed.word?.trim() || w,
          );
          const normalized: DictionaryEntry = {
            ...parsed,
            word: lemma,
          };
          setEntry(normalized);
          applySenseToHeading(normalized, 0, example);
          upsertSearchedWord(normalized).catch(() => {});
        })
        .catch((e) => {
          if ((e as Error)?.name === "AbortError") return;
          setDefError(t("flashcardDefineLoadError"));
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setDefLoading(false);
        });
    }, delay);

    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [searchInput, lookupVersion, t]);

  useEffect(() => {
    if (!entry || !draft || defLoading) return;
    if (flashcardMeaningHasVietnamese(draft.sense.meaning)) return;

    const english =
      parseFlashcardBilingualMeaning(draft.sense.meaning).english.trim() ||
      draft.sense.meaning.trim();
    if (!english) return;

    const enrichKey = `${entry.word}:${selectedSenseIndex}:${english.slice(0, 80)}`;
    if (viEnrichKeyRef.current === enrichKey) return;
    viEnrichKeyRef.current = enrichKey;

    const ctrl = new AbortController();
    void ieltsGuestFetch("/api/flashcards/enrich-gaps", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        word: entry.word.trim(),
        partOfSpeech: draft.sense.partOfSpeech,
        meaning: english,
        needsSynonyms: false,
        needsAntonyms: false,
        needsDictionaryExample: false,
        needsVietnameseMeaning: true,
      }),
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { vietnameseMeaning?: string } | null) => {
        if (ctrl.signal.aborted || !data?.vietnameseMeaning?.trim()) return;
        setDraft((d) => {
          if (!d || flashcardMeaningHasVietnamese(d.sense.meaning)) return d;
          const parsed = parseFlashcardBilingualMeaning(d.sense.meaning);
          const en = parsed.english.trim() || d.sense.meaning.trim();
          return {
            ...d,
            sense: {
              ...d.sense,
              meaning: formatFlashcardBilingualMeaning(
                entry.word.trim(),
                data.vietnameseMeaning!,
                en,
              ),
            },
          };
        });
      })
      .catch(() => {});

    return () => ctrl.abort();
  }, [defLoading, draft, entry, selectedSenseIndex]);

  function runDefineNow() {
    const w = searchInput.trim();
    if (w.length < 2) return;
    if (w !== searchInput) setSearchInput(w);
    skipDefineDebounceRef.current = true;
    setLookupVersion((v) => v + 1);
  }

  function applySenseToHeading(
    dict: DictionaryEntry,
    senseIdx: number,
    readingHtml?: string,
  ) {
    const sense = dict.senses[
      Math.min(Math.max(0, senseIdx), dict.senses.length - 1)
    ];
    if (!sense) return;
    const heading = formatWordWithPosShort(dict.word, sense.partOfSpeech);
    setWord(heading);
    setSelectedSenseIndex(senseIdx);
    setDraft(
      entryToEditableDraft(
        dict,
        senseIdx,
        heading,
        readingHtml ?? example,
      ),
    );
  }

  useEffect(() => {
    const w = word.trim();
    if (w.length < 3) {
      setPlacement(null);
      placementAbortRef.current?.abort();
      return;
    }
    const defPlain = definitionPlain.trim();
    const ctrl = new AbortController();
    placementAbortRef.current = ctrl;
    const timer = setTimeout(() => {
      setPlacementLoading(true);
      suggestFlashcardPlacement(w, defPlain || undefined)
        .then((s) => {
          if (!ctrl.signal.aborted) setPlacement(s);
        })
        .catch(() => {
          if (!ctrl.signal.aborted) setPlacement(null);
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setPlacementLoading(false);
        });
    }, 650);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [word, definitionPlain]);

  const applyPlacement = async () => {
    if (!placement) return;
    if (placement.action === "existing" && placement.setId) {
      setSelectedSetId(placement.setId);
      return;
    }
    try {
      const existing = sets.find(
        (s) => s.name.toLowerCase() === placement.setName.toLowerCase(),
      );
      if (existing) {
        setSelectedSetId(existing.id);
        return;
      }
      const created = await createFlashcardSet(
        placement.setName,
        placement.register,
      );
      const loaded = await getFlashcardSets();
      setSets(loaded);
      setSelectedSetId(created.id);
    } catch {
      toast.error(t("toastVocabNotesError"));
    }
  };

  const handleSave = async () => {
    let setId = selectedSetId || sets[0]?.id;
    if (!setId) {
      try {
        const defaultSet = await createFlashcardSet(t("defaultSet"));
        const loaded = await getFlashcardSets();
        setSets(loaded);
        setId = defaultSet.id;
      } catch {
        toast.error(t("toastVocabNotesError"));
        return;
      }
    }
    if (!entry || !draft) {
      toast.error(t("flashcardDefineLoadError"));
      return;
    }
    const contextPlain = plainTextFromExampleHtml(draft.readingExampleHtml);
    const snapshot = snapshotFromEntryDraft(
      entry,
      draft,
      contextPlain || contextExampleRef.current || undefined,
    );

    setSaving(true);
    try {
      await addFlashcard(
        setId,
        draft.word.trim(),
        draft.sense.meaning.trim(),
        draft.readingExampleHtml,
        dictionaryPosToFlashcardDb(draft.sense.partOfSpeech as PartOfSpeech),
        formatFlashcardIpa(draft.ipa || draft.sense.ipaUs) || undefined,
        snapshot ?? undefined,
      );
      onSaved?.();
      onClose();
    } catch {
      toast.error(t("toastVocabNotesError"));
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    viEnrichKeyRef.current = "";
  }, [lookupVersion]);

  const canSave =
    !!draft?.word.trim() &&
    !!definitionPlain &&
    !!entry;

  const handleCreateSet = async () => {
    const name = newSetName.trim() || t("newSet");
    try {
      const newSet = await createFlashcardSet(name);
      const loaded = await getFlashcardSets();
      setSets(loaded);
      setSelectedSetId(newSet.id);
      setShowCreateSet(false);
      setNewSetName("");
      toast.success(t("toastSetCreated"));
    } catch {
      toast.error(t("toastVocabNotesError"));
    }
  };

  return (
    <div
      className={
        popupWindow
          ? "flex min-h-screen flex-col bg-white dark:bg-zinc-900"
          : "fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
      }
      onClick={popupWindow ? undefined : onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-flashcard-title"
    >
      <div
        className={
          popupWindow
            ? "flex min-h-screen w-full flex-col overflow-hidden bg-white dark:bg-zinc-900"
            : "flex max-h-[min(92vh,900px)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
        }
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-zinc-200 px-5 py-4 dark:border-zinc-700">
          <h2
            id="add-flashcard-title"
            className="text-lg font-semibold text-zinc-900 dark:text-zinc-100"
          >
            {t("addNewFlashcard")}
          </h2>
          <div className="flex items-center gap-1">
            <VocabYoutubeButton
              word={entry?.word?.trim() || searchInput.trim()}
              className="p-1.5"
            />
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
              aria-label={t("ariaClose")}
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <div className="space-y-4">
            {(placementLoading || placement) && (
              <div className="rounded-lg border border-amber-200/80 bg-amber-50/50 px-3 py-2.5 dark:border-amber-800/40 dark:bg-amber-950/20">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-900 dark:text-amber-200">
                  {t("selectSet")}
                </p>
                {placementLoading ? (
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-zinc-600 dark:text-zinc-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Picking a folder…
                  </p>
                ) : placement ? (
                  <>
                  <p className="mt-1 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {placement.setName}
                  </p>
                  <p className="mt-0.5 text-xs text-amber-900/90 dark:text-amber-200/90">
                    {t("flashcardPlacementTopic")}:{" "}
                    {flashcardTopicLabel(placement.register, t)}
                    {placement.action === "existing" ? (
                      <span className="text-zinc-600 dark:text-zinc-400">
                        {" "}
                        · {t("flashcardPlacementExisting")}
                      </span>
                    ) : null}
                  </p>
                    <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                      {placement.reason}
                    </p>
                    <button
                      type="button"
                      onClick={() => void applyPlacement()}
                      className="mt-2 text-sm font-medium text-amber-900 underline-offset-2 hover:underline dark:text-amber-200"
                    >
                      Use this collection
                    </button>
                  </>
                ) : null}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                {t("selectSet")}
              </label>
              {showCreateSet ? (
                <div className="mt-1 flex gap-2">
                  <input
                    type="text"
                    value={newSetName}
                    onChange={(e) => setNewSetName(e.target.value)}
                    placeholder={t("setName")}
                    className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={handleCreateSet}
                    className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900"
                  >
                    {t("createSet")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCreateSet(false)}
                    className="rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-600"
                  >
                    {t("cancel")}
                  </button>
                </div>
              ) : (
                <>
                  <select
                    value={selectedSetId}
                    onChange={(e) => setSelectedSetId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                  >
                    <option value="">{t("selectSet")}</option>
                    {sets.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowCreateSet(true)}
                    className="mt-2 text-sm text-zinc-700 hover:underline dark:text-zinc-400"
                  >
                    {t("orCreateNewSet")}
                  </button>
                </>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                {t("wordOrPhrase")}
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      runDefineNow();
                    }
                  }}
                  placeholder={t("searchPlaceholder")}
                  className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                  autoFocus={!initialWord.trim()}
                />
                <button
                  type="button"
                  onClick={runDefineNow}
                  disabled={searchInput.trim().length < 2 || defLoading}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
                >
                  {defLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Search className="h-4 w-4" />
                  )}
                  {t("searchButton")}
                </button>
              </div>
              {searchInput.trim().length < 2 ? (
                <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {t("flashcardAddWordMin")}
                </p>
              ) : null}
            </div>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50/40 p-3 dark:border-zinc-700 dark:bg-zinc-800/25">
              {defLoading ? (
                <p className="flex items-center gap-2 text-sm text-zinc-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t("flashcardAutoDefining")}
                </p>
              ) : defError ? (
                <p className="text-sm text-red-600 dark:text-red-400">
                  {defError}
                </p>
              ) : entry && draft ? (
                <div className="space-y-3">
                  {entry.senses.length > 1 ? (
                    <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      {t("flashcardSelectSense")}
                    </p>
                  ) : null}
                  {entry.senses.length > 1 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {entry.senses.map((sense, idx) => (
                        <button
                          key={`${sense.partOfSpeech}-${idx}`}
                          type="button"
                          onClick={() =>
                            applySenseToHeading(entry, idx, draft.readingExampleHtml)
                          }
                          className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                            idx === selectedSenseIndex
                              ? "border-red-400 bg-red-50 text-red-900 dark:border-red-600 dark:bg-red-950/40 dark:text-red-100"
                              : "border-zinc-200 text-zinc-600 hover:bg-white dark:border-zinc-600 dark:text-zinc-300"
                          }`}
                        >
                          {posLabel(sense.partOfSpeech)} · {sense.level}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  <FlashcardHeadwordField
                    word={draft.word}
                    ipa={draft.ipa}
                    partOfSpeech={draft.sense.partOfSpeech}
                    onWordChange={(w) => {
                      setWord(w);
                      setDraft((d) => (d ? { ...d, word: w } : d));
                    }}
                    onIpaChange={(ipa) =>
                      setDraft((d) => (d ? { ...d, ipa } : d))
                    }
                  />
                  <EditableSenseFields
                    sense={draft.sense}
                    wordFamily={draft.wordFamily}
                    readingExampleHtml={draft.readingExampleHtml}
                    meaningLemma={entry.word.trim() || draft.snapshotLemma}
                    onSenseChange={(sense) =>
                      setDraft((d) => (d ? { ...d, sense } : d))
                    }
                    onWordFamilyChange={(wordFamily) =>
                      setDraft((d) => (d ? { ...d, wordFamily } : d))
                    }
                    onReadingExampleChange={(readingExampleHtml) => {
                      setExample(readingExampleHtml);
                      setDraft((d) => (d ? { ...d, readingExampleHtml } : d));
                    }}
                  />
                </div>
              ) : searchInput.trim().length >= 2 ? null : (
                <p className="text-xs text-zinc-400 dark:text-zinc-500">
                  {t("flashcardAddWordMin")}
                </p>
              )}
            </div>

            {entry && draft ? (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {t("flashcardDictionaryExamplesHint")}
              </p>
            ) : null}
          </div>
        </div>

        <div className="shrink-0 border-t border-zinc-200 px-5 py-4 dark:border-zinc-700">
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave || saving || defLoading}
            className="w-full rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            {saving ? t("saving") : t("saveButton")}
          </button>
          <Link
            href="/flashcards"
            onClick={onClose}
            className="mt-3 block text-center text-sm text-zinc-600 hover:underline dark:text-zinc-400"
          >
            {t("goToFlashcards")}
          </Link>
        </div>
      </div>
    </div>
  );
}
