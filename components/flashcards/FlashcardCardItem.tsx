"use client";

import { memo, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ClipboardCheck, Trash2 } from "lucide-react";
import { cardLemma } from "@/lib/flashcard-quiz";
import { useI18n } from "@/components/i18n-provider";
import type { Flashcard } from "@/lib/flashcard-storage";
import { WordPronounceButton } from "@/components/word-pronounce-button";
import { FlashcardHeadwordField } from "@/components/flashcard-headword-field";
import {
  flashcardHeading,
  flashcardHeadingLine,
  flashcardHeadingParenthetical,
  resolveFlashcardIpa,
} from "@/lib/flashcard-display";
import { EditableSenseFields } from "@/components/flashcards/EditableSenseFields";
import { isCardUsedToday } from "@/lib/flashcard-study-local";
import {
  buildSnapshotFromDraft,
  cardToEditableDraft,
  legacyFromDraft,
  type EditableSenseDraft,
  type FlashcardSavePayload,
} from "@/lib/flashcard-sense-edit";

export type { FlashcardSavePayload };

export type FlashcardCardItemProps = {
  card: Flashcard;
  /** Shown in the All collection view. */
  setName?: string;
  savingCard: boolean;
  onSave: (payload: FlashcardSavePayload) => void;
  onDelete: () => void;
};

export function FlashcardCardItem(props: FlashcardCardItemProps) {
  return <FlashcardCardItemInner {...props} />;
}

const FlashcardCardItemInner = memo(function FlashcardCardItemInner({
  card,
  setName,
  savingCard,
  onSave,
  onDelete,
}: FlashcardCardItemProps) {
  const { t } = useI18n();
  const router = useRouter();
  const [meaningOpen, setMeaningOpen] = useState(false);
  const [draft, setDraft] = useState<EditableSenseDraft | null>(null);
  const [baselineDraft, setBaselineDraft] = useState<string | null>(null);
  const [editingHeadword, setEditingHeadword] = useState(false);
  const [usedToday, setUsedToday] = useState(false);

  const refreshLocal = useCallback(() => {
    setUsedToday(isCardUsedToday(card.id));
  }, [card.id]);

  useEffect(() => {
    refreshLocal();
    const onDaily = () => refreshLocal();
    window.addEventListener("flashcard-daily-updated", onDaily);
    return () => window.removeEventListener("flashcard-daily-updated", onDaily);
  }, [refreshLocal]);

  const openMeaning = () => {
    const next = cardToEditableDraft(card);
    setDraft(next);
    setBaselineDraft(JSON.stringify(next));
    setEditingHeadword(false);
    setMeaningOpen(true);
  };

  const closeMeaning = () => {
    setMeaningOpen(false);
    setDraft(null);
    setBaselineDraft(null);
    setEditingHeadword(false);
  };

  useEffect(() => {
    if (meaningOpen) {
      const next = cardToEditableDraft(card);
      setDraft(next);
      setBaselineDraft(JSON.stringify(next));
    }
  }, [card, meaningOpen]);

  const isDirty =
    !!draft &&
    !!baselineDraft &&
    JSON.stringify(draft) !== baselineDraft;

  const { lemma, posLabel } = flashcardHeading(card.word, card.partOfSpeech);
  const headingMeta = flashcardHeadingParenthetical(
    posLabel,
    resolveFlashcardIpa(card),
  );
  const completed = usedToday;
  const meaningToggleClass =
    "inline-flex rounded-md border border-dashed border-zinc-300 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:border-zinc-400 hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-500 dark:text-zinc-300 dark:hover:border-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100";
  const cardActionBtn =
    "rounded p-1 text-zinc-400 hover:bg-white hover:text-zinc-700 dark:hover:bg-zinc-700/90 dark:hover:text-zinc-200";
  const cardToolbarClass =
    "inline-flex shrink-0 items-center gap-px rounded-md border border-zinc-200 bg-zinc-50/90 p-0.5 shadow-sm dark:border-zinc-600 dark:bg-zinc-800/90";

  const handleSave = () => {
    if (!draft?.word.trim()) return;
    const legacy = legacyFromDraft(draft);
    const snapshot = buildSnapshotFromDraft(draft, card.senseSnapshot ?? null);
    onSave({
      id: card.id,
      word: draft.word.trim(),
      definition: legacy.definition,
      example: legacy.example,
      ipa: legacy.ipa,
      senseSnapshot: snapshot,
    });
  };

  return (
    <li
      className={`group rounded-xl border bg-white transition-all dark:bg-zinc-900 ${
        completed
          ? "border-emerald-300/90 bg-emerald-50/25 shadow-sm shadow-emerald-100/80 ring-1 ring-emerald-200/60 dark:border-emerald-700/50 dark:bg-emerald-950/15 dark:shadow-emerald-950/40 dark:ring-emerald-900/40"
          : "border-zinc-200 dark:border-zinc-700"
      } p-2.5 hover:shadow-md`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            {completed && (
              <Check
                className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden
              />
            )}
            {!meaningOpen ? (
              <p
                className={`min-w-0 text-[15px] font-semibold leading-snug tracking-tight ${
                  completed
                    ? "text-emerald-950 dark:text-emerald-100"
                    : "text-zinc-900 dark:text-zinc-100"
                }`}
              >
                {lemma}
                {headingMeta ? (
                  <span className="text-sm font-normal text-zinc-500 dark:text-zinc-400">
                    {" "}
                    ({headingMeta})
                  </span>
                ) : null}
              </p>
            ) : null}
            {setName && !meaningOpen ? (
              <p className="mt-0.5 truncate text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                {setName}
              </p>
            ) : null}
          </div>

          {meaningOpen && draft ? (
            <div className="mt-2 space-y-2">
              {editingHeadword ? (
                <FlashcardHeadwordField
                  word={draft.word}
                  ipa={draft.ipa}
                  partOfSpeech={draft.sense.partOfSpeech}
                  onWordChange={(word) =>
                    setDraft((d) => (d ? { ...d, word } : d))
                  }
                  onIpaChange={(ipa) =>
                    setDraft((d) => (d ? { ...d, ipa } : d))
                  }
                />
              ) : (
                <p
                  className="cursor-text rounded-md px-1 py-0.5 text-[15px] font-semibold leading-snug text-zinc-900 hover:bg-zinc-50 dark:text-zinc-100 dark:hover:bg-zinc-800/50"
                  onDoubleClick={() => setEditingHeadword(true)}
                >
                  {flashcardHeadingLine(
                    draft.word,
                    draft.sense.partOfSpeech,
                    draft.ipa,
                  )}
                </p>
              )}
              <p className="text-[10px] text-zinc-400 dark:text-zinc-500">
                {t("flashcardDblClickHint")}
              </p>
              <EditableSenseFields
                sense={draft.sense}
                wordFamily={draft.wordFamily}
                readingExampleHtml={draft.readingExampleHtml}
                meaningLemma={draft.snapshotLemma.trim() || cardLemma(card)}
                onSenseChange={(sense) =>
                  setDraft((d) => (d ? { ...d, sense } : d))
                }
                onWordFamilyChange={(wordFamily) =>
                  setDraft((d) => (d ? { ...d, wordFamily } : d))
                }
                onReadingExampleChange={(readingExampleHtml) =>
                  setDraft((d) => (d ? { ...d, readingExampleHtml } : d))
                }
              />
              <div className="flex flex-wrap items-center gap-2">
                {isDirty ? (
                  <button
                    type="button"
                    onClick={() => {
                      handleSave();
                      setBaselineDraft(
                        draft ? JSON.stringify(draft) : null,
                      );
                    }}
                    disabled={savingCard || !draft.word.trim()}
                    className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {savingCard ? t("saving") : t("saveButton")}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={closeMeaning}
                  disabled={savingCard}
                  className={meaningToggleClass}
                >
                  {t("flashcardHideMeaning")}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={openMeaning}
              className={`mt-1.5 ${meaningToggleClass}`}
            >
              {t("flashcardShowMeaning")}
            </button>
          )}
        </div>

        <div className={cardToolbarClass}>
          <WordPronounceButton
            text={cardLemma(card) || card.word}
            label={t("pronounceWord")}
            headwordOnly
            className="!h-7 !w-7 !rounded !border-0 !bg-transparent shadow-none hover:!bg-white dark:hover:!bg-zinc-700/90"
          />
          <button
            type="button"
            onClick={() =>
              router.push(`/flashcards?vocabGate=1&cardId=${encodeURIComponent(card.id)}`)
            }
            className={`${cardActionBtn} text-sky-600 hover:!text-sky-700 dark:text-sky-400`}
            title={t("vocabPushGateTitle")}
            aria-label={t("vocabPushGateTitle")}
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            className={`${cardActionBtn} hover:!bg-red-50 hover:!text-red-600 dark:hover:!bg-red-950/40 dark:hover:!text-red-400`}
            title={t("deleteCardTitle")}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </li>
  );
});
