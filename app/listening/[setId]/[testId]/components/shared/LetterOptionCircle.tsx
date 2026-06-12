"use client";

type Props = {
    letter: string;
    selected: boolean;
    disabled: boolean;
    isWrong: boolean;
    isCorrect: boolean;
};

/** Compact A/B/C circle — shared by SingleChoice and ChooseTwo. */
export function LetterOptionCircle({
    letter,
    selected,
    disabled,
    isWrong,
    isCorrect,
}: Props) {
    const base =
        "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold leading-none transition-colors";
    const selectedStyle =
        "bg-zinc-900 text-white ring-1 ring-zinc-300 dark:bg-zinc-100 dark:text-zinc-900 dark:ring-zinc-500/40";
    const unselectedStyle =
        "border border-zinc-300 bg-white text-zinc-700 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200";
    const wrongStyle =
        "!bg-rose-500 !text-white !border !border-rose-500 !ring-1 !ring-rose-300 dark:!bg-rose-600 dark:!border-rose-600 dark:!ring-rose-600";
    const correctStyle =
        "!bg-emerald-600 !text-white !ring-1 !ring-emerald-300 dark:!ring-emerald-600";

    let stateClass: string;
    if (selected && disabled) {
        stateClass = isWrong
            ? wrongStyle
            : isCorrect
              ? correctStyle
              : selectedStyle;
    } else {
        stateClass = selected ? selectedStyle : unselectedStyle;
    }

    return (
        <span
            className={`${base} ${stateClass} ${disabled ? "cursor-default" : "cursor-pointer"}`}
            aria-hidden
        >
            {letter}
        </span>
    );
}
