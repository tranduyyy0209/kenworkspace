"use client";

import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useMemo, useState } from "react";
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
import {
  IeltsPracticePassageFilter,
  type ReadingPassageFilter,
} from "@/components/ielts/IeltsPracticePassageFilter";
import { IeltsPracticePageShell } from "@/components/ielts/IeltsPracticePageShell";
import { useIeltsPracticeSectionProgress } from "@/hooks/use-ielts-practice-section-progress";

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
  const completedByTest = useIeltsPracticeSectionProgress("reading");
  const [passageFilter, setPassageFilter] = useState<ReadingPassageFilter>(0);

  const countsByPassage = useMemo(() => {
    const counts: Record<1 | 2 | 3, number> = { 1: 0, 2: 0, 3: 0 };
    for (const section of sections) counts[section.part]++;
    return counts;
  }, [sections]);

  const filteredSections = useMemo(() => {
    if (passageFilter === 0) return sections;
    return sections.filter((section) => section.part === passageFilter);
  }, [sections, passageFilter]);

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
          {filteredSections.length} section
          {filteredSections.length === 1 ? "" : "s"}
          {passageFilter === 0
            ? ""
            : ` in Passage ${passageFilter}`}{" "}
          from Cambridge Academic Reading (Cam 10–20).
        </p>
      </section>

      <section className="space-y-3">
        <IeltsPracticePassageFilter
          value={passageFilter}
          onChange={setPassageFilter}
          counts={countsByPassage}
        />
        {filteredSections.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
            No sections for this passage.
          </p>
        ) : (
        <ul className="flex flex-col gap-2">
          {filteredSections.map((section) => {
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
        )}
      </section>
    </IeltsPracticePageShell>
  );
}
