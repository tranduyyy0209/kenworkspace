import Link from "next/link";
import { ChevronLeft, Layers } from "lucide-react";
import { getPracticeTypes } from "@/lib/reading-practice-by-type";

export default function ReadingPracticeHomePage() {
  const types = getPracticeTypes();

  return (
    <div className="w-full space-y-8">
      <section className="rounded-2xl border border-zinc-200 bg-white p-7 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <Link
          href="/reading"
          className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
          Back to Reading
        </Link>
        <div className="flex items-center gap-2">
          <Layers className="h-6 w-6 text-zinc-600 dark:text-zinc-400" />
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Practice by question type
          </h1>
        </div>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Cambridge Academic Reading sections grouped by task type (Cam 10–20).
          Each item opens the full test with a passage and question range hint in
          the URL for now.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          Question types
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {types.map(({ type, label, count }) => (
            <li key={type}>
              <Link
                href={`/reading/practice/${type}`}
                className="flex items-center justify-between rounded-2xl border border-zinc-200 bg-white px-5 py-4 shadow-sm transition hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/80"
              >
                <span className="font-medium text-zinc-900 dark:text-zinc-100">
                  {label}
                </span>
                <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  {count}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
