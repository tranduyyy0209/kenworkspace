"use client";

import { Languages, Layers, Move, Search } from "lucide-react";
import { useLookupStackDrag } from "@/components/lookup/lookup-stack-drag-context";
import { VocabYoutubeButton } from "@/components/vocab/VocabYoutubeButton";

const TOOL_BTN =
    "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800";

type Props = {
    onSearch: () => void;
    onTranslate: () => void;
    onAdd: () => void;
    /** Selected word/phrase — shows YouTube examples button when long enough. */
    word?: string;
};

export function SelectionLookupToolbar({ onSearch, onTranslate, onAdd, word }: Props) {
    const drag = useLookupStackDrag();

    return (
        <div
            data-lookup-ui="toolbar"
            className="flex items-center gap-1 rounded-xl border border-zinc-200 bg-white/95 px-1.5 py-1 shadow-lg backdrop-blur-sm dark:border-zinc-700 dark:bg-zinc-900/95"
        >
            <button
                type="button"
                className={TOOL_BTN}
                title="Search definition"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onSearch}
            >
                <Search className="h-3.5 w-3.5" />
                Search
            </button>
            <button
                type="button"
                className={`${TOOL_BTN} hover:bg-sky-50 hover:text-sky-900 dark:hover:bg-sky-950/30 dark:hover:text-sky-200`}
                title="Translate"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onTranslate}
            >
                <Languages className="h-3.5 w-3.5" />
                Translate
            </button>
            <button
                type="button"
                className={`${TOOL_BTN} hover:bg-emerald-50 hover:text-emerald-800 dark:hover:bg-emerald-950/30 dark:hover:text-emerald-200`}
                title="Add to vocabulary notes"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onAdd}
            >
                <Layers className="h-3.5 w-3.5" />
                Add
            </button>
            <VocabYoutubeButton
                word={word ?? ""}
                size="sm"
                className="p-1.5 hover:bg-red-50 dark:hover:bg-red-950/30"
            />
            <button
                type="button"
                className={`${TOOL_BTN} cursor-grab touch-none active:cursor-grabbing`}
                title="Move"
                onPointerDown={(e) => {
                    e.stopPropagation();
                    drag.onPointerDown(e);
                }}
                onPointerMove={drag.onPointerMove}
                onPointerUp={drag.onPointerUp}
                onPointerCancel={drag.onPointerUp}
            >
                <Move className="h-3.5 w-3.5" />
                Move
            </button>
        </div>
    );
}
