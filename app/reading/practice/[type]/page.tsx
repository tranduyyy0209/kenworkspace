"use client";

import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft } from "lucide-react";
import {
  formatReadingPracticeSectionLabel,
  getReadingPracticeSections,
  getReadingPracticeTypeMeta,
  isReadingPracticeTypeSlug,
  readingPracticeSectionHref,
  readingPracticeSectionKey,
  type ReadingPracticeSection,
} from "@/lib/reading-practice-catalog";
import { getReadingProgressList } from "@/lib/reading-progress";
import { IeltsPracticePageShell } from "@/components/ielts/IeltsPracticePageShell";

function sectionIsDone(
  section: ReadingPracticeSection,
  completedByTest: Map<string, Set<string>>,
): boolean {
  const keys = completedByTest.get(`${section.setId}:${section.testId}`);
  return keys?.has(readingPracticeSectionKey(section)) ?? false;
}

export default function ReadingPracticeTypePage() {
  const params = useParams<{ type: string }>();
  const typeSlug = params.type ?? "";
  if (!isReadingPracticeTypeSlug(typeSlug)) notFound();

  const meta = getReadingPracticeTypeMeta(typeSlug);
  const sections = useMemo(
    () => getReadingPracticeSections(typeSlug),
    [typeSlug],
  );
  const [completedByTest, setCompletedByTest] = useState<
    Map<string, Set<string>>
  >(new Map());

  useEffect(() => {
    let cancelled = false;
    void getReadingProgressList().then((rows) => {
      if (cancelled) return;
      const map = new Map<string, Set<string>>();
      for (const row of rows) {
        const key = `${row.setId}:${row.testId}`;
        const set = new Set<string>(
          Array.isArray(row.completedSectionKeys) ? row.completedSectionKeys : [],
        );
        map.set(key, set);
      }
      setCompletedByTest(map);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <IeltsPracticePageShell className="space-y-8">
      <section className="rounded-2xl border border-zinc-200 bg-white p-7 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <Link
          href="/reading/practice"
          className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
          All question types
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          {meta?.label ?? typeSlug}
        </h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          {sections.length} section{sections.length === 1 ? "" : "s"} from
          Cambridge Academic Reading (Cam 10–20).
        </p>
      </section>

      <section className="space-y-3">
        <ul className="flex flex-col gap-2">
          {sections.map((section) => {
            const done = sectionIsDone(section, completedByTest);
            return (
              <li key={readingPracticeSectionKey(section)}>
                <Link
                  href={readingPracticeSectionHref(section)}
                  className={`block rounded-xl border px-4 py-3 text-sm font-medium shadow-sm transition ${
                    done
                      ? "border-zinc-800 bg-zinc-800 text-white hover:border-zinc-700 hover:bg-zinc-700 dark:border-zinc-200 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:border-zinc-300 dark:hover:bg-zinc-200"
                      : "border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/80"
                  }`}
                >
                  {formatReadingPracticeSectionLabel(section)}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </IeltsPracticePageShell>
  );
}
