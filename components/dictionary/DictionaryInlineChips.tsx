"use client";

export function DictionaryInlineChips({
  items,
  naLabel,
  dense,
  hideWhenEmpty,
}: {
  items: string[];
  naLabel: string;
  /** Smaller chips for flashcard list / tight panels */
  dense?: boolean;
  /** Return null instead of "N/A" when items is empty */
  hideWhenEmpty?: boolean;
}) {
  const emptyClass = dense
    ? "text-xs text-zinc-500 dark:text-zinc-400"
    : "text-zinc-500 dark:text-zinc-400";
  const chipClass = dense
    ? "rounded-md border border-zinc-200/90 bg-zinc-50/80 px-2 py-0.5 text-xs text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300"
    : "rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-sm text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200";

  if (items.length === 0) {
    if (hideWhenEmpty) return null;
    return <span className={emptyClass}>{naLabel}</span>;
  }
  return (
    <div className={`flex flex-wrap ${dense ? "gap-1.5" : "gap-2"}`}>
      {items.map((item) => (
        <span key={item} className={chipClass}>
          {item}
        </span>
      ))}
    </div>
  );
}
