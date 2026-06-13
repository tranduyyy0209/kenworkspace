"use client";

import Link from "next/link";
import { ChevronLeft, Layers } from "lucide-react";
import {
  LISTENING_PRACTICE_TYPES,
  getListeningPracticeSections,
} from "@/lib/listening-practice-catalog";
import { IeltsPracticePageShell } from "@/components/ielts/IeltsPracticePageShell";

export default function ListeningPracticeHubPage() {
  return (
    <IeltsPracticePageShell className="space-y-8">
      <section className="rounded-2xl border border-zinc-200 bg-white p-7 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <Link
          href="/listening"
          className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
          Back to Listening
        </Link>
        <div className="flex items-center gap-2">
          <Layers className="h-6 w-6 text-zinc-600 dark:text-zinc-400" aria-hidden />
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Practice by question type
          </h1>
        </div>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Cambridge Academic Listening sections grouped by task type (Cam 10–20).
          Each item opens the test with only that question range.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          Question types
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {LISTENING_PRACTICE_TYPES.map((type) => {
            const count = getListeningPracticeSections(type.slug).length;
            if (count === 0) return null;
            return (
              <li key={type.slug}>
                <Link
                  href={`/listening/practice/${type.slug}`}
                  className="flex items-center justify-between rounded-2xl border border-zinc-200 bg-white px-5 py-4 shadow-sm transition hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/80"
                >
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">
                    {type.label}
                  </span>
                  <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                    {count}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </IeltsPracticePageShell>
  );
}
