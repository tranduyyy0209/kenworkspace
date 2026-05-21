"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { toast } from "react-toastify";
import { Loader2, X } from "lucide-react";
import {
  addFlashcard,
  createFlashcardSet,
  getFlashcardSets,
  suggestFlashcardPlacement,
  type FlashcardSet,
} from "@/lib/flashcard-storage";
import type { SuggestPlacementResult } from "@/lib/flashcard-set-ai";
import { useI18n } from "@/components/i18n-provider";
import { WordPronounceButton } from "@/components/word-pronounce-button";
import { FlashcardIpaInput } from "@/components/flashcard-ipa-input";
import {
  flashcardHeadingLine,
  formatFlashcardIpa,
  flashcardWordWithoutGloss,
} from "@/lib/flashcard-display";
import { authFetch } from "@/lib/auth-context";
import { upsertSearchedWord } from "@/lib/library-storage";
import type { DictionaryEntry, PartOfSpeech } from "@/lib/types";
import {
  dictionaryPosToFlashcardDb,
  formatWordWithPosShort,
} from "@/lib/dictionary-pos";

const RichTextEditor = dynamic(
  () =>
    import("@/components/RichTextEditor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-[80px] animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
    ),
  },
);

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
  onClose: () => void;
  onSaved?: () => void;
};

export function AddFlashcardModal({
  initialWord,
  onClose,
  onSaved,
}: Props) {
  const { t } = useI18n();
  const [sets, setSets] = useState<FlashcardSet[]>([]);
  const [selectedSetId, setSelectedSetId] = useState<string>("");
  const [word, setWord] = useState(initialWord);
  const [example, setExample] = useState("");
  const [definition, setDefinition] = useState("");
  const [posCode, setPosCode] = useState<PartOfSpeech | null>(null);
  const [ipa, setIpa] = useState("");
  const [defLoading, setDefLoading] = useState(false);
  const [defError, setDefError] = useState<string | null>(null);
  const [showCreateSet, setShowCreateSet] = useState(false);
  const [newSetName, setNewSetName] = useState("");
  const [saving, setSaving] = useState(false);
  const [placement, setPlacement] = useState<SuggestPlacementResult | null>(null);
  const [placementLoading, setPlacementLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const placementAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    getFlashcardSets().then((loaded) => {
      setSets(loaded);
      setSelectedSetId((prev) => prev || loaded[0]?.id || "");
    });
  }, []);

  useEffect(() => {
    const w = initialWord.trim();
    if (!w) {
      abortRef.current?.abort();
      setWord("");
      setDefinition("");
      setExample("");
      setPosCode(null);
      setIpa("");
      setDefLoading(false);
      setDefError(null);
      return;
    }

    setWord(w);
    setDefLoading(true);
    setDefError(null);
    setPosCode(null);
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    authFetch("/api/define", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ word: w }),
      signal: ctrl.signal,
    } as RequestInit)
      .then((r) => r.json())
      .then((data) => {
        if (ctrl.signal.aborted) return;
        const parsed = data as DictionaryEntry;
        if (!parsed?.senses?.length) {
          setDefError(t("flashcardDefineLoadError"));
          setDefinition("");
          setExample("");
          setPosCode(null);
          setIpa("");
          return;
        }
        const sense = parsed.senses[0];
        const lemma = (parsed.word?.trim() || w);
        setWord(formatWordWithPosShort(lemma, sense.partOfSpeech));
        setDefinition(sense.meaning ?? "");
        setExample(plainExampleToRteHtml(sense.examples?.[0] ?? ""));
        setPosCode(sense.partOfSpeech);
        setIpa(formatFlashcardIpa(sense.ipaUs) || "");
        upsertSearchedWord(parsed).catch(() => {});
      })
      .catch((e) => {
        if ((e as Error)?.name === "AbortError") return;
        setDefError(t("flashcardDefineLoadError"));
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setDefLoading(false);
      });

    return () => ctrl.abort();
  }, [initialWord, t]);

  useEffect(() => {
    const w = word.trim();
    if (w.length < 3) {
      setPlacement(null);
      placementAbortRef.current?.abort();
      return;
    }
    const defPlain = definition.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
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
  }, [word, definition]);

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
      const created = await createFlashcardSet(placement.setName);
      const loaded = await getFlashcardSets();
      setSets(loaded);
      setSelectedSetId(created.id);
    } catch {
      toast.error(t("toastVocabNotesError"));
    }
  };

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
    setSaving(true);
    try {
      await addFlashcard(
        setId,
        word,
        definition,
        example,
        posCode ? dictionaryPosToFlashcardDb(posCode) : undefined,
        ipa.trim() || undefined,
      );
      onSaved?.();
      onClose();
    } catch {
      toast.error(t("toastVocabNotesError"));
    } finally {
      setSaving(false);
    }
  };

  const canSave = word.trim().length > 0;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-flashcard-title"
    >
      <div
        className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2
            id="add-flashcard-title"
            className="text-lg font-semibold text-zinc-900 dark:text-zinc-100"
          >
            {t("addNewFlashcard")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
            aria-label={t("ariaClose")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {(placementLoading || placement) && (
            <div className="rounded-lg border border-amber-200/80 bg-amber-50/50 px-3 py-2.5 dark:border-amber-800/40 dark:bg-amber-950/20">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-900 dark:text-amber-200">
                Suggested collection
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
                    <span className="ml-1.5 font-normal text-zinc-500">
                      ({placement.register})
                    </span>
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
                  className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                >
                  {t("createSet")}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateSet(false)}
                  className="rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-600 dark:text-zinc-300"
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
                value={word}
                onChange={(e) => setWord(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                placeholder={t("wordOrPhrase")}
              />
              <WordPronounceButton
                text={word}
                label={t("pronounceWord")}
                headwordOnly
              />
            </div>
            <FlashcardIpaInput
              className="mt-1.5"
              value={ipa}
              onChange={setIpa}
            />
            {word.trim() ? (
              <p className="mt-1.5 text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                {flashcardHeadingLine(
                  flashcardWordWithoutGloss(word),
                  posCode ? dictionaryPosToFlashcardDb(posCode) : undefined,
                  ipa,
                )}
              </p>
            ) : null}
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              {t("definitionLabel")}
              {defLoading ? (
                <span className="ml-2 inline-flex items-center gap-1 text-zinc-400">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                  {t("flashcardAutoDefining")}
                </span>
              ) : null}
              {defError ? (
                <span className="ml-2 text-red-600 dark:text-red-400">
                  {defError}
                </span>
              ) : null}
            </label>
            <input
              type="text"
              value={definition}
              onChange={(e) => setDefinition(e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
              placeholder={t("definitionPlaceholder")}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              {t("example")}
            </label>
            <RichTextEditor
              value={example}
              onChange={setExample}
              placeholder={`${t("example")}…`}
              className="mt-1"
              minHeightClassName="min-h-[80px]"
            />
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave || saving}
            className="w-full rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 dark:bg-red-600 dark:hover:bg-red-700"
          >
            {t("saveButton")}
          </button>
          <Link
            href="/flashcards"
            onClick={onClose}
            className="block text-center text-sm text-zinc-600 hover:underline dark:text-zinc-400"
          >
            {t("goToFlashcards")}
          </Link>
        </div>
      </div>
    </div>
  );
}
