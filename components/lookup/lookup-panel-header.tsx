"use client";

import { BookOpen, GripVertical } from "lucide-react";
import { WordPronounceButton } from "@/components/word-pronounce-button";
import { VocabYoutubeButton } from "@/components/vocab/VocabYoutubeButton";
import { useI18n } from "@/components/i18n-provider";
import { flashcardHeadingParenthetical } from "@/lib/flashcard-display";
import { useLookupStackDragOptional } from "@/components/lookup/lookup-stack-drag-context";

type Props = {
    word: string;
    ipa?: string | null;
    partOfSpeech?: string | null;
    meaning?: string | null;
    loading?: boolean;
    onClose: () => void;
    /** When set, shows Lookup (L) — translation loads only after click. */
    onLookup?: () => void;
};

export function LookupPanelHeader({
    word,
    ipa,
    partOfSpeech,
    meaning,
    loading,
    onClose,
    onLookup,
}: Props) {
    const { t } = useI18n();
    const stackDrag = useLookupStackDragOptional();
    const headingMeta = flashcardHeadingParenthetical(
        partOfSpeech?.trim() ?? "",
        ipa,
    );
    const tail: string[] = [];
    if (meaning) tail.push(meaning);
    else if (loading) tail.push("…");

    return (
        <div className="flex shrink-0 items-center gap-2 border-b border-zinc-100 px-3 py-2 dark:border-zinc-800">
            {stackDrag ? (
                <span
                    className="flex cursor-grab touch-none items-center text-zinc-300 hover:text-zinc-400 active:cursor-grabbing dark:text-zinc-600 dark:hover:text-zinc-500"
                    onPointerDown={(e) => { e.stopPropagation(); stackDrag.onPointerDown(e); }}
                    onPointerMove={stackDrag.onPointerMove}
                    onPointerUp={stackDrag.onPointerUp}
                    onPointerCancel={stackDrag.onPointerUp}
                >
                    <GripVertical className="h-4 w-4" aria-hidden />
                </span>
            ) : null}
            <p className="min-w-0 flex-1 truncate text-xs leading-snug">
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">{word}</span>
                {headingMeta ? (
                    <span className="font-normal text-zinc-500 dark:text-zinc-400">
                        {" "}
                        ({headingMeta})
                    </span>
                ) : null}
                {tail.length > 0 ? (
                    <span className="font-normal text-zinc-500 dark:text-zinc-400">
                        {" · "}
                        {tail.join(" · ")}
                    </span>
                ) : null}
            </p>
            <WordPronounceButton
                text={word}
                label={t("pronounceWord")}
                headwordOnly
            />
            {onLookup ? (
                <button
                    type="button"
                    title={`${t("selectionLookup")} (L)`}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sky-600 hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-950/40"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={onLookup}
                >
                    <BookOpen className="h-4 w-4" aria-hidden />
                    <span className="sr-only">{t("selectionLookup")}</span>
                </button>
            ) : null}
            <VocabYoutubeButton word={word} size="sm" className="p-1" />
            <button
                type="button"
                className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onClose();
                }}
            >
                Close
            </button>
        </div>
    );
}
