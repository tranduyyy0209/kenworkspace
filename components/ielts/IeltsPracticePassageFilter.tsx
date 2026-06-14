"use client";

export type ReadingPassageFilter = 0 | 1 | 2 | 3;

type Props = {
  value: ReadingPassageFilter;
  onChange: (value: ReadingPassageFilter) => void;
  counts: Record<1 | 2 | 3, number>;
};

function chipClass(active: boolean, disabled: boolean): string {
  const base =
    "rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 transition";
  if (disabled) {
    return `${base} cursor-not-allowed bg-zinc-50 text-zinc-300 ring-zinc-100 dark:bg-zinc-900 dark:text-zinc-600 dark:ring-zinc-800`;
  }
  if (active) {
    return `${base} bg-zinc-800 text-white ring-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:ring-zinc-100`;
  }
  return `${base} bg-zinc-100 text-zinc-600 ring-zinc-200 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-600 dark:hover:bg-zinc-700`;
}

export function IeltsPracticePassageFilter({ value, onChange, counts }: Props) {
  const total = counts[1] + counts[2] + counts[3];

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
        Passage
      </span>
      <button
        type="button"
        onClick={() => onChange(0)}
        className={chipClass(value === 0, total === 0)}
        disabled={total === 0}
      >
        All{total > 0 ? ` (${total})` : ""}
      </button>
      {([1, 2, 3] as const).map((part) => {
        const count = counts[part];
        const disabled = count === 0;
        return (
          <button
            key={part}
            type="button"
            onClick={() => onChange(part)}
            className={chipClass(value === part, disabled)}
            disabled={disabled}
          >
            Passage {part}
            {count > 0 ? ` (${count})` : ""}
          </button>
        );
      })}
    </div>
  );
}
