"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { FlashcardCardItem } from "@/components/flashcards/FlashcardCardItem";
import { Pagination } from "@/components/pagination";
import { capitalizeDisplayLabel } from "@/lib/flashcard-display";
import { fillTemplate } from "@/lib/fill-template";
import {
  FLASHCARD_ALL_PAGE_SIZE,
  filterFlashcardsForSearch,
  sortFlashcardsByWord,
} from "@/lib/flashcard-card-search";
import type { FlashcardSet, FlashcardWithSetName } from "@/lib/flashcard-storage";

type EditingCard = {
  id: string;
  word: string;
  definition: string;
  example: string;
  ipa: string;
};

type Props = {
  cards: FlashcardWithSetName[];
  sets: FlashcardSet[];
  editingCard: EditingCard | null;
  savingCard: boolean;
  movingCardId: string | null;
  moveTargetSetId: string;
  movingCardBusy: boolean;
  onStartEdit: (card: FlashcardWithSetName) => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onEditChange: (patch: Partial<EditingCard>) => void;
  onDelete: (id: string) => void;
  onToggleMove: (cardId: string) => void;
  onMoveTargetChange: (setId: string) => void;
  onConfirmMove: (cardId: string) => void;
  onCancelMove: () => void;
};

export function FlashcardAllCardsView({
  cards,
  sets,
  editingCard,
  savingCard,
  movingCardId,
  moveTargetSetId,
  movingCardBusy,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onEditChange,
  onDelete,
  onToggleMove,
  onMoveTargetChange,
  onConfirmMove,
  onCancelMove,
}: Props) {
  const { t } = useI18n();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const sorted = useMemo(() => sortFlashcardsByWord(cards), [cards]);
  const filtered = useMemo(
    () => filterFlashcardsForSearch(sorted, search),
    [sorted, search],
  );

  const totalPages = Math.max(
    1,
    Math.ceil(filtered.length / FLASHCARD_ALL_PAGE_SIZE),
  );
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [search]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const pageCards = useMemo(() => {
    const start = (safePage - 1) * FLASHCARD_ALL_PAGE_SIZE;
    return filtered.slice(start, start + FLASHCARD_ALL_PAGE_SIZE);
  }, [filtered, safePage]);

  const rangeFrom =
    filtered.length === 0 ? 0 : (safePage - 1) * FLASHCARD_ALL_PAGE_SIZE + 1;
  const rangeTo = Math.min(safePage * FLASHCARD_ALL_PAGE_SIZE, filtered.length);

  if (cards.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 py-16 text-center dark:border-zinc-700 dark:bg-zinc-900/50">
        <p className="text-base font-semibold text-zinc-700 dark:text-zinc-300">
          {t("noFlashcardsYet")}
        </p>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          {t("flashcardAllEmptyHint")}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("flashcardAllSearchPlaceholder")}
          className="w-full rounded-xl border border-zinc-200 bg-white py-2.5 pl-9 pr-3 text-sm text-zinc-800 placeholder:text-zinc-400 focus:border-zinc-300 focus:outline-none focus:ring-2 focus:ring-zinc-200/80 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-600 dark:focus:ring-zinc-700"
        />
      </div>

      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        {search.trim()
          ? fillTemplate(t("flashcardAllResultsFiltered"), {
              shown: String(filtered.length),
              total: String(cards.length),
            })
          : fillTemplate(t("flashcardAllResultsMeta"), {
              from: String(rangeFrom),
              to: String(rangeTo),
              total: String(filtered.length),
            })}
      </p>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/80 px-4 py-10 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900/40 dark:text-zinc-400">
          {t("flashcardAllNoSearchResults")}
        </p>
      ) : (
        <>
          <ul className="w-full space-y-2">
            {pageCards.map((c) => (
              <FlashcardCardItem
                key={c.id}
                card={c}
                setName={capitalizeDisplayLabel(c.setName)}
                isEditing={editingCard?.id === c.id}
                editingCard={editingCard}
                savingCard={savingCard}
                movingCardId={movingCardId}
                moveTargetSetId={moveTargetSetId}
                movingCardBusy={movingCardBusy}
                otherSets={sets.filter((s) => s.id !== c.setId)}
                onStartEdit={() => onStartEdit(c)}
                onCancelEdit={onCancelEdit}
                onSaveEdit={onSaveEdit}
                onEditChange={onEditChange}
                onDelete={() => onDelete(c.id)}
                onToggleMove={() => onToggleMove(c.id)}
                onMoveTargetChange={onMoveTargetChange}
                onConfirmMove={() => onConfirmMove(c.id)}
                onCancelMove={onCancelMove}
              />
            ))}
          </ul>
          <div className="[&_nav]:mt-6">
            <Pagination
              currentPage={safePage}
              totalPages={totalPages}
              onPageChange={setPage}
            />
          </div>
        </>
      )}
    </div>
  );
}
