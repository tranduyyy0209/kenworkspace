"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ExternalLink, Loader2, X } from "lucide-react";
import { ArticleListenPlayer } from "@/components/articles/article-listen-player";
import { ArticleReadBody } from "@/components/articles/article-read-body";
import { useI18n } from "@/components/i18n-provider";
import { createArticleReadLoadGeneration } from "@/lib/article-read-load-generation";

type FetchArticlePayload = {
  title?: string;
  content?: string;
  url?: string;
  siteName?: string | null;
  error?: string;
};

const POPUP_BODY_CLASS = [
  "article-read-content not-prose w-full max-w-none",
  "text-[14px] font-normal leading-[1.65] text-zinc-700 dark:text-zinc-300",
  "[&_p]:mb-3.5 [&_p]:mt-0",
  "[&_h2]:mb-2 [&_h2]:mt-5 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-zinc-900 dark:[&_h2]:text-zinc-50",
  "[&_h3]:mb-1.5 [&_h3]:mt-4 [&_h3]:text-[15px] [&_h3]:font-semibold",
  "[&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-zinc-600",
  "[&_.article-listen-sentence.is-active]:rounded-sm [&_.article-listen-sentence.is-active]:bg-amber-100 [&_.article-listen-sentence.is-active]:px-0.5 [&_.article-listen-sentence.is-active]:text-zinc-900",
].join(" ");

export function ReadListenPopupPanel() {
  const { t } = useI18n();
  const searchParams = useSearchParams();
  const urlParam = searchParams.get("url")?.trim() ?? "";

  const [title, setTitle] = useState<string | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [siteName, setSiteName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(urlParam));
  const articleBodyRef = useRef<HTMLDivElement>(null);
  const bodyContentReadyRef = useRef<(() => void) | null>(null);
  const articleLoadGen = useRef(createArticleReadLoadGeneration());

  useEffect(() => {
    if (!urlParam) {
      setLoading(false);
      setError(t("readAnyMissingUrl"));
      return;
    }

    const loadGen = articleLoadGen.current.start();
    setLoading(true);
    setError(null);
    setTitle(null);
    setHtml(null);

    void (async () => {
      try {
        const res = await fetch(
          `/api/fetch-article?url=${encodeURIComponent(urlParam)}`,
        );
        const data = (await res.json()) as FetchArticlePayload;
        if (articleLoadGen.current.isStale(loadGen)) return;
        if (!res.ok || !data.content?.trim() || !data.title?.trim()) {
          setError(data.error ?? t("readAnyFetchFailed"));
          return;
        }
        setTitle(data.title);
        setHtml(data.content);
        setSourceUrl(data.url ?? urlParam);
        setSiteName(data.siteName ?? null);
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

  const hostLabel = siteName ?? (sourceUrl ? tryHostname(sourceUrl) : null);

  return (
    <div className="flex max-h-[100dvh] min-h-0 flex-col bg-white text-sm dark:bg-zinc-950">
      <header className="flex shrink-0 items-start gap-2 border-b border-zinc-100 px-3 py-2.5 dark:border-zinc-800">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-400">
            {t("readPopupLabel")}
          </p>
          {title ? (
            <h1 className="mt-0.5 line-clamp-2 text-[13px] font-semibold leading-snug text-zinc-900 dark:text-zinc-100">
              {title}
            </h1>
          ) : loading ? (
            <p className="mt-1 text-xs text-zinc-400">{t("readAnyLoading")}</p>
          ) : null}
          {hostLabel ? (
            <p className="mt-0.5 truncate text-[10px] text-zinc-500">{hostLabel}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {sourceUrl ? (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={t("readAnyOriginal")}
              className="rounded p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : null}
          <button
            type="button"
            onClick={() => window.close()}
            className="rounded p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label={t("ariaClose")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t("readAnyLoading")}
          </div>
        ) : error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-4 text-center text-xs text-red-800 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-200">
            <p>{error}</p>
            {sourceUrl ? (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-block font-medium underline"
              >
                {t("readAnyOpenInstead")}
              </a>
            ) : null}
          </div>
        ) : html && title ? (
          <article>
            <ArticleListenPlayer
              compact
              cacheKey={urlParam}
              title={title}
              html={html}
              articleBodyRef={articleBodyRef}
              bodyContentReadyRef={bodyContentReadyRef}
            />
            <ArticleReadBody
              key={urlParam}
              html={html}
              bodyRef={articleBodyRef}
              className={POPUP_BODY_CLASS}
              onContentReady={() => bodyContentReadyRef.current?.()}
            />
          </article>
        ) : null}
      </div>
    </div>
  );
}

function tryHostname(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}
