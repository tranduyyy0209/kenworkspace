"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import dynamic from "next/dynamic";
import { notFound, useParams } from "next/navigation";
import { BookText, ChevronLeft } from "lucide-react";
import { getWritingTest } from "@/lib/writing-data";
import { getWritingContent } from "@/lib/writing-content";
import { useI18n } from "@/components/i18n-provider";
import { getPublicWritingByUsername } from "@/lib/writing-progress";
import { countWordsFromHtml } from "@/lib/diary-stats";

const RichTextEditor = dynamic(
  () => import("@/components/RichTextEditor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-[200px] animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
    ),
  },
);

export default function WritingPublicViewPage() {
  const { t } = useI18n();
  const params = useParams<{
    username: string;
    setId: string;
    testId: string;
  }>();
  const username = decodeURIComponent(params.username ?? "");
  const setId = params.setId ?? "";
  const testId = params.testId ?? "";
  const data = useMemo(() => getWritingTest(setId, testId), [setId, testId]);
  const content = useMemo(() => getWritingContent(setId, testId), [setId, testId]);
  const [task1Html, setTask1Html] = useState("");
  const [task2Html, setTask2Html] = useState("");
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (!username || !setId || !testId) return;
    let cancelled = false;
    setLoading(true);
    setMissing(false);
    void getPublicWritingByUsername(username, setId, testId).then((row) => {
      if (cancelled) return;
      if (!row) {
        setMissing(true);
        setTask1Html("");
        setTask2Html("");
      } else {
        setTask1Html(row.task1Html);
        setTask2Html(row.task2Html);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [username, setId, testId]);

  if (!data) notFound();

  const hasContent =
    countWordsFromHtml(task1Html) > 0 || countWordsFromHtml(task2Html) > 0;

  return (
    <div className="w-full space-y-4">
      <nav className="flex items-center justify-between rounded-b-lg border-b border-zinc-200 bg-zinc-100 px-5 py-3 text-sm text-zinc-700 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded bg-zinc-700 text-zinc-100 dark:bg-zinc-600">
            <BookText className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <p className="font-semibold uppercase tracking-wide text-zinc-900 dark:text-zinc-100">
              {t("ieltsWritingTest")}
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              @{username} · {data.set.examLabel} – {data.label}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-lg bg-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200">
            {t("writingReadOnly")}
          </span>
          <Link
            href="/ielts-writing"
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-200 px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-300 dark:bg-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-600"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>{t("testList")}</span>
          </Link>
        </div>
      </nav>

      {loading ? (
        <p className="text-sm text-zinc-500">{t("loadingDots")}</p>
      ) : missing || !hasContent ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-zinc-600 dark:text-zinc-400">{t("writingNotPublic")}</p>
        </div>
      ) : content ? (
        <div className="space-y-8 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <section className="border-b border-zinc-200 pb-8 dark:border-zinc-700">
            <h2 className="mb-3 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              {t("writingTask1")}
            </h2>
            <div className="mb-4 rounded-xl border border-zinc-200 bg-zinc-50/50 p-4 dark:border-zinc-700 dark:bg-zinc-800/50">
              <p className="whitespace-pre-line text-zinc-900 dark:text-zinc-100">
                {content.task1.prompt}
              </p>
            </div>
            {content.task1.imageUrl ? (
              <div className="relative mb-4 aspect-video max-h-80 w-full overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-700">
                <Image
                  src={content.task1.imageUrl}
                  alt={t("writingTask1ImageAlt")}
                  fill
                  className="object-contain"
                  unoptimized
                />
              </div>
            ) : null}
            <RichTextEditor value={task1Html} onChange={() => {}} readOnly />
          </section>
          <section className="pt-2">
            <h2 className="mb-3 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              {t("writingTask2")}
            </h2>
            <div className="mb-4 rounded-xl border border-zinc-200 bg-zinc-50/50 p-4 dark:border-zinc-700 dark:bg-zinc-800/50">
              <p className="whitespace-pre-line text-zinc-900 dark:text-zinc-100">
                {content.task2.prompt}
              </p>
            </div>
            <RichTextEditor value={task2Html} onChange={() => {}} readOnly />
          </section>
        </div>
      ) : (
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-zinc-600 dark:text-zinc-400">{t("writingNoContent")}</p>
        </div>
      )}
    </div>
  );
}
