export function writingTaskAccent(task: 1 | 2) {
  if (task === 2) {
    return {
      badge:
        "bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200",
      card: "border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900",
    };
  }
  return {
    badge: "bg-sky-100 text-sky-900 dark:bg-sky-950/50 dark:text-sky-200",
    card: "border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900",
  };
}
