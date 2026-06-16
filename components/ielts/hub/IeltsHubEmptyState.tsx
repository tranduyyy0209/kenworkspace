"use client";

export function IeltsHubEmptyState({ message }: { message: string }) {
  return (
    <p className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50 px-4 py-12 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/30 dark:text-zinc-400">
      {message}
    </p>
  );
}
