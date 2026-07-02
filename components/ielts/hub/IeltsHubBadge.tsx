"use client";

export function IeltsHubBadge({
  active,
  onClick,
  children,
  title,
  disabled,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  title?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      className={`inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition ${
        disabled
          ? "cursor-not-allowed border-zinc-100 bg-zinc-50 text-zinc-400 opacity-50 dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-600"
          : active
            ? "border-zinc-800 bg-zinc-900 text-white dark:border-zinc-200 dark:bg-zinc-100 dark:text-zinc-900"
            : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-500 dark:hover:bg-zinc-800"
      }`}
    >
      {children}
    </button>
  );
}
