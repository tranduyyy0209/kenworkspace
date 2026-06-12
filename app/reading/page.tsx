"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { BookText } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";

const ReadingListContent = dynamic(
  () =>
    import("./ReadingListContent").then((m) => ({
      default: m.ReadingListContent,
    })),
  {
    ssr: false,
    loading: () => (
      <section className="space-y-4">
        <div className="h-4 w-full max-w-md animate-pulse rounded bg-zinc-200 dark:bg-zinc-700" />
        <div className="h-5 w-32 animate-pulse rounded bg-zinc-200 dark:bg-zinc-700" />
        <ul className="flex flex-col gap-4">
          {[1, 2].map((i) => (
            <li
              key={i}
              className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="h-3 w-24 animate-pulse rounded bg-zinc-200 dark:bg-zinc-700" />
              <div className="h-5 w-40 animate-pulse rounded bg-zinc-200 dark:bg-zinc-700" />
              <div className="mt-2 space-y-2">
                {[1, 2, 3, 4].map((j) => (
                  <div
                    key={j}
                    className="h-10 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800"
                  />
                ))}
              </div>
            </li>
          ))}
        </ul>
      </section>
    ),
  },
);

export default function ReadingHomePage() {
  const { t } = useI18n();
  return (
    <div className="w-full space-y-8">
      <section className="rounded-2xl border border-zinc-200 bg-white p-7 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center gap-2">
          <BookText className="h-6 w-6 text-zinc-600 dark:text-zinc-400" />
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            {t("ieltsReading")}
          </h1>
        </div>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          {t("ieltsReadingIntro")}
        </p>
        <Link
          href="/reading/practice"
          className="mt-4 inline-flex text-sm font-medium text-sky-700 underline decoration-dotted underline-offset-2 hover:text-sky-900 dark:text-sky-300 dark:hover:text-sky-200"
        >
          Practice by question type
        </Link>
      </section>

      <ReadingListContent />
    </div>
  );
}
