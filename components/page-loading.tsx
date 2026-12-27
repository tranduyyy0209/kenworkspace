/** Shown at once when a page here is opened, while it loads. */
export function PageLoading() {
  return (
    <div className="w-full min-w-0 animate-pulse space-y-4 p-4" aria-hidden>
      <div className="h-9 w-56 rounded-lg bg-zinc-200 dark:bg-zinc-800" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
          <div key={i} className="h-36 rounded-xl bg-zinc-100 dark:bg-zinc-900" />
        ))}
      </div>
    </div>
  );
}
