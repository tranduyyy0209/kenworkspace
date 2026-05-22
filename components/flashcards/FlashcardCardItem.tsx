"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowRightLeft, Check, Pencil, Trash2, X } from "lucide-react";
import { cardLemma } from "@/lib/flashcard-quiz";
import { useI18n } from "@/components/i18n-provider";
import type { Flashcard } from "@/lib/flashcard-storage";
import { WordPronounceButton } from "@/components/word-pronounce-button";
import { FlashcardHeadwordField } from "@/components/flashcard-headword-field";
import {
  flashcardHeading,
  flashcardHeadingParenthetical,
  resolveFlashcardIpa,
} from "@/lib/flashcard-display";
import { plainTextForSpeech } from "@/lib/english-speech";
import { FlashcardSenseDetail } from "@/components/flashcards/FlashcardSenseDetail";
import { isCardUsedToday } from "@/lib/flashcard-study-local";

const RichTextEditor = dynamic(
  () => import("@/components/RichTextEditor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-[60px] animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
    ),
  },
);

export type FlashcardCardItemProps = {
  card: Flashcard;
  /** Shown in the All collection view. */
  setName?: string;
  isEditing: boolean;
  editingCard: {
    id: string;
    word: string;
    definition: string;
    example: string;
    ipa: string;
  } | null;
  savingCard: boolean;
  movingCardId: string | null;
  moveTargetSetId: string;
  movingCardBusy: boolean;
  otherSets: { id: string; name: string }[];
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onEditChange: (
    patch: Partial<{
      word: string;
      definition: string;
      example: string;
      ipa: string;
    }>,
  ) => void;
  onDelete: () => void;
  onToggleMove: () => void;
  onMoveTargetChange: (setId: string) => void;
  onConfirmMove: () => void;
  onCancelMove: () => void;
};

export function FlashcardCardItem({
  card,
  setName,
  isEditing,
  editingCard,
  savingCard,
  movingCardId,
  moveTargetSetId,
  movingCardBusy,
  otherSets,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onEditChange,
  onDelete,
  onToggleMove,
  onMoveTargetChange,
  onConfirmMove,
  onCancelMove,
}: FlashcardCardItemProps) {
  const { t } = useI18n();
  const [meaningOpen, setMeaningOpen] = useState(false);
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

  if (isEditing && editingCard) {
    return (
      <li className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
        <div className="space-y-3">
          <FlashcardHeadwordField
            word={editingCard.word}
            ipa={editingCard.ipa}
            partOfSpeech={card.partOfSpeech}
            onWordChange={(word) => onEditChange({ word })}
            onIpaChange={(ipa) => onEditChange({ ipa })}
          />
          <input
            type="text"
            value={editingCard.definition}
            onChange={(e) => onEditChange({ definition: e.target.value })}
            placeholder={t("definitionLabel")}
            className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-zinc-700 focus:border-zinc-500 focus:outline-none dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
          />
          <RichTextEditor
            value={editingCard.example}
            onChange={(html) => onEditChange({ example: html })}
            placeholder="Example…"
            minHeightClassName="min-h-[80px]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancelEdit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <X className="h-3.5 w-3.5" />
              {t("cancelButton")}
            </button>
            <button
              type="button"
              onClick={onSaveEdit}
              disabled={savingCard || !editingCard.word.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              <Check className="h-3.5 w-3.5" />
              {savingCard ? t("saving") : t("saveButton")}
            </button>
          </div>
        </div>
      </li>
    );
  }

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
            {setName ? (
              <p className="mt-0.5 truncate text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                {setName}
              </p>
            ) : null}
          </div>

          {meaningOpen ? (
            <div className="mt-2 space-y-1.5">
              <FlashcardSenseDetail
                snapshot={card.senseSnapshot}
                definitionFallback={card.definition}
                exampleHtml={card.example}
              />
              <button
                type="button"
                onClick={() => setMeaningOpen(false)}
                className={meaningToggleClass}
              >
                {t("flashcardHideMeaning")}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setMeaningOpen(true)}
              className={`mt-1.5 ${meaningToggleClass}`}
            >
              {t("flashcardShowMeaning")}
            </button>
          )}
        </div>

        <div
          className={`${cardToolbarClass} opacity-0 transition-opacity group-hover:opacity-100`}
        >
          <WordPronounceButton
            text={cardLemma(card) || card.word}
            label={t("pronounceWord")}
            headwordOnly
            className="!h-7 !w-7 !rounded !border-0 !bg-transparent shadow-none hover:!bg-white dark:hover:!bg-zinc-700/90"
          />
          <button
            type="button"
            onClick={onToggleMove}
            className={`${cardActionBtn} ${
              movingCardId === card.id
                ? "!bg-white text-zinc-700 dark:!bg-zinc-700 dark:text-zinc-100"
                : ""
            }`}
            title={t("flashcardMoveTitle")}
          >
            <ArrowRightLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onStartEdit}
            className={cardActionBtn}
            title={t("editCardTitle")}
          >
            <Pencil className="h-3.5 w-3.5" />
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

      {movingCardId === card.id && (
        <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
          <label className="flex min-w-[min(100%,14rem)] flex-1 flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              {t("flashcardMoveTitle")}
            </span>
            <select
              value={moveTargetSetId}
              onChange={(e) => onMoveTargetChange(e.target.value)}
              disabled={movingCardBusy}
              className="rounded-lg border border-zinc-300 bg-white px-2.5 py-2 text-sm text-zinc-900 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            >
              {otherSets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={onConfirmMove}
              disabled={movingCardBusy || !moveTargetSetId}
              className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              {t("flashcardMoveButton")}
            </button>
            <button
              type="button"
              onClick={onCancelMove}
              disabled={movingCardBusy}
              className="rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              {t("flashcardMoveCancel")}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
