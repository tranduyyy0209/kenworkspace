"use client";

import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArticleListenPlayer } from "@/components/articles/article-listen-player";
import { ArticleReadBody } from "@/components/articles/article-read-body";
import { useI18n } from "@/components/i18n-provider";
import { createArticleReadLoadGeneration } from "@/lib/article-read-load-generation";

type FetchArticlePayload = {
  title?: string;
  content?: string;
  textContent?: string;
  url?: string;
  siteName?: string | null;
  error?: string;
  junkBlocksRemoved?: number;
};

function ReadAnyInner() {
  const { t } = useI18n();
  const searchParams = useSearchParams();
  const urlParam = searchParams.get("url")?.trim() ?? "";

  const [title, setTitle] = useState<string | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [siteName, setSiteName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const articleBodyRef = useRef<HTMLDivElement>(null);
  const articleLoadGen = useRef(createArticleReadLoadGeneration());

  useEffect(() => {
    if (!urlParam) {
      setError(t("readAnyMissingUrl"));
      setLoading(false);
      return;
    }

    const loadGen = articleLoadGen.current.start();
    setLoading(true);
    setError(null);
    setTitle(null);
    setHtml(null);
    setSourceUrl(null);
    setSiteName(null);

    void (async () => {
      try {
        const res = await fetch(
          `/api/fetch-article?url=${encodeURIComponent(urlParam)}`,
        );
        const data = (await res.json()) as FetchArticlePayload;
        if (!articleLoadGen.current.isStale(loadGen)) {
          if (!res.ok || !data.content?.trim() || !data.title?.trim()) {
            setError(data.error ?? t("readAnyFetchFailed"));
            return;
          }
          setTitle(data.title);
          setHtml(data.content);
          setSourceUrl(data.url ?? urlParam);
          setSiteName(data.siteName ?? null);
        }
      } catch {
        if (!articleLoadGen.current.isStale(loadGen)) {
          setError(t("readAnyFetchFailed"));
        }
      } finally {
        if (!articleLoadGen.current.isStale(loadGen)) {
          setLoading(false);
        }
      }
    })();
  }, [urlParam, t]);

  const kicker = siteName
    ? t("readAnyKickerSite").replace("{site}", siteName)
    : t("readAnyKicker");

  return (
    <div className="relative min-h-screen w-full bg-zinc-100/90 pb-16 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="mx-auto max-w-4xl px-3 pt-6 sm:px-4 sm:pt-8">
        <header className="mb-4 overflow-hidden rounded-2xl border border-zinc-200/80 bg-white/95 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/95">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
            <Link
              href="/bookmarklets"
              className="text-sm font-semibold text-zinc-800 underline-offset-2 hover:underline dark:text-zinc-300"
            >
              {t("readAnyBack")}
            </Link>
            {sourceUrl ? (
              <>
                <span
                  className="hidden text-zinc-300 sm:inline dark:text-zinc-600"
                  aria-hidden
                >
                  ·
                </span>
                <a
                  href={sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sm text-zinc-600 underline-offset-2 hover:text-zinc-900 hover:underline dark:text-zinc-400 dark:hover:text-zinc-200"
                >
                  {t("readAnyOriginal")}
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
                </a>
              </>
            ) : null}
          </div>
        </header>

        <main className="w-full min-w-0">
          {loading ? (
            <div className="py-24 text-center text-sm text-zinc-500 dark:text-zinc-400">
              {t("readAnyLoading")}
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-red-200 bg-red-50/80 px-5 py-8 text-center text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200">
              <p>{error}</p>
              {sourceUrl ? (
                <a
                  href={sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-block font-medium underline"
                >
                  {t("readAnyOpenInstead")}
                </a>
              ) : null}
            </div>
          ) : (
            <div className="rounded-3xl border border-zinc-200/70 bg-white px-5 py-8 shadow-[0_4px_32px_-8px_rgba(15,23,42,0.08)] dark:border-zinc-800 dark:bg-zinc-900/85 sm:px-8 sm:py-10">
              <article className="w-full min-w-0">
                <ArticleListenPlayer
                  cacheKey={urlParam}
                  title={title ?? ""}
                  html={html ?? ""}
                  articleBodyRef={articleBodyRef}
                />
                <h1 className="text-balance text-[1.65rem] font-bold leading-snug tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-3xl">
                  {title}
                </h1>
                <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.2em] text-zinc-500 dark:text-zinc-400">
                  {kicker}
                </p>
                <hr className="my-8 border-0 border-t border-zinc-200/80 dark:border-zinc-700/80 sm:my-10" />
                <ArticleReadBody
                  key={urlParam}
                  html={html ?? ""}
                  bodyRef={articleBodyRef}
                />
              </article>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default function ReadAnyPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center text-sm text-zinc-500">
          …
        </div>
      }
    >
      <ReadAnyInner />
    </Suspense>
  );
}
