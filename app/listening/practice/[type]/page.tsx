"use client";

import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import {
  formatListeningPracticeSectionLabel,
  getListeningPracticeSectionsAsync,
  getListeningPracticeTypeMeta,
  isListeningPracticeTypeSlug,
  listeningPracticeSectionHref,
  listeningPracticeSectionKey,
  type ListeningPracticeSection,
} from "@/lib/listening-practice-catalog";
import { IeltsPracticePageShell } from "@/components/ielts/IeltsPracticePageShell";
import { useIeltsPracticeSectionProgress } from "@/hooks/use-ielts-practice-section-progress";

function sectionIsDone(
  section: ListeningPracticeSection,
  completedByTest: Map<string, Set<string>>,
): boolean {
  const keys = completedByTest.get(`${section.setId}:${section.testId}`);
  return keys?.has(listeningPracticeSectionKey(section)) ?? false;
}

export default function ListeningPracticeTypePage() {
  const params = useParams<{ type: string }>();
  const typeSlug = params.type ?? "";
  if (!isListeningPracticeTypeSlug(typeSlug)) notFound();

  const meta = getListeningPracticeTypeMeta(typeSlug);
  const [sections, setSections] = useState<ListeningPracticeSection[]>([]);
  const [loading, setLoading] = useState(true);
  const completedByTest = useIeltsPracticeSectionProgress("listening");

  useEffect(() => {
    let cancelled = false;
    void getListeningPracticeSectionsAsync(typeSlug).then((list) => {
      if (!cancelled) {
        setSections(list);
        setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [typeSlug]);

  return (
    <IeltsPracticePageShell className="space-y-8">
      <section className="rounded-2xl border border-zinc-200 bg-white p-7 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <Link
          href="/listening/practice"
          className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
          All question types
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          {meta?.label ?? typeSlug}
        </h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          {loading ? "Loading sections…" : (
            <>
              {sections.length} section{sections.length === 1 ? "" : "s"} from
              Cambridge Academic Listening (Cam 10–20).
            </>
          )}
        </p>
      </section>

      <section className="space-y-3">
        {loading ? (
          <ul className="flex flex-col gap-2">
            {[1, 2, 3, 4, 5].map((i) => (
              <li key={i} className="h-12 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
            ))}
          </ul>
        ) : (
          <ul className="flex flex-col gap-2">
            {sections.map((section) => {
              const done = sectionIsDone(section, completedByTest);
              return (
                <li key={listeningPracticeSectionKey(section)}>
                  <Link
                    href={listeningPracticeSectionHref(section)}
                    className={`block rounded-xl border px-4 py-3 text-sm font-medium shadow-sm transition ${
                      done
                        ? "border-sky-600 bg-sky-600 text-white hover:border-sky-700 hover:bg-sky-700 dark:border-sky-500 dark:bg-sky-600 dark:hover:border-sky-400 dark:hover:bg-sky-500"
                        : "border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/80"
                    }`}
                  >
                    {formatListeningPracticeSectionLabel(section)}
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
