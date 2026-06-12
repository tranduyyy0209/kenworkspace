import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import {
  comparePracticeSections,
  formatPracticeSectionLabel,
  getPracticeSectionsByType,
  getPracticeTypeLabel,
  isReadingPracticeType,
  practiceSectionHref,
} from "@/lib/reading-practice-by-type";

type PageProps = {
  params: Promise<{ type: string }>;
};

export default async function ReadingPracticeTypePage({ params }: PageProps) {
  const { type } = await params;
  if (!isReadingPracticeType(type)) notFound();

  const label = getPracticeTypeLabel(type);
  const sections = [...getPracticeSectionsByType(type)].sort(
    comparePracticeSections,
  );

  return (
    <div className="w-full space-y-8">
      <section className="rounded-2xl border border-zinc-200 bg-white p-7 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <Link
          href="/reading/practice"
          className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
          All question types
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          {label}
        </h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          {sections.length} section{sections.length === 1 ? "" : "s"} from
          Cambridge Academic Reading (Cam 10–20).
        </p>
      </section>

      <section className="space-y-3">
        <ul className="flex flex-col gap-2">
          {sections.map((section) => {
            const href = practiceSectionHref(section);
            const key = `${section.setId}|${section.testId}|${section.passage}|${section.qStart}`;
            return (
              <li key={key}>
                <Link
                  href={href}
                  className="block rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm font-medium text-zinc-800 shadow-sm transition hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/80"
                >
                  {formatPracticeSectionLabel(section)}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
