type Props = {
  title?: string | null;
  kicker: string;
  loadingLabel: string;
};

/** Loading skeleton shared by HBR, Guardian, and BBC reader pages. */
export function NewsArticleReadSkeleton({
  title,
  kicker,
  loadingLabel,
}: Props) {
  return (
    <div className="rounded-3xl border border-zinc-200/70 bg-white px-5 py-8 shadow-[0_4px_32px_-8px_rgba(15,23,42,0.08)] dark:border-zinc-800 dark:bg-zinc-900/85 sm:px-8 sm:py-10">
      <article className="w-full min-w-0 animate-pulse">
        {title ? (
          <h1 className="text-balance text-[1.65rem] font-bold leading-snug tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-3xl">
            {title}
          </h1>
        ) : (
          <div className="h-9 w-4/5 max-w-xl rounded-lg bg-zinc-200 dark:bg-zinc-700" />
        )}
        <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.2em] text-zinc-500 dark:text-zinc-400">
          {kicker}
        </p>
        <hr className="my-8 border-0 border-t border-zinc-200/80 dark:border-zinc-700/80 sm:my-10" />
        <div className="space-y-4">
          <div className="h-4 w-full rounded bg-zinc-200 dark:bg-zinc-700" />
          <div className="h-4 w-full rounded bg-zinc-200 dark:bg-zinc-700" />
          <div className="h-4 w-11/12 rounded bg-zinc-200 dark:bg-zinc-700" />
          <div className="h-4 w-full rounded bg-zinc-200 dark:bg-zinc-700" />
          <div className="h-4 w-10/12 rounded bg-zinc-200 dark:bg-zinc-700" />
        </div>
        <p className="mt-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
          {loadingLabel}
        </p>
      </article>
    </div>
  );
}
