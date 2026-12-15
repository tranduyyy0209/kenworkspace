"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { storeEngooCallContext } from "@/lib/engoo-call-context";
import { buildGuardianEngooTutorPayload } from "@/lib/guardian-engoo-tutor-payload";
import { NewsArticleReadArticle } from "@/components/articles/news-article-read-article";
import { NewsArticleReadSkeleton } from "@/components/articles/news-article-read-skeleton";
import { ArticleSelectionLookupLayer } from "@/components/articles/article-selection-lookup-layer";
import {
  getArticleFetchClientCache,
  setArticleFetchClientCache,
} from "@/lib/article-fetch-client-cache";
import { createArticleReadLoadGeneration } from "@/lib/article-read-load-generation";

const EngooReadingTutorPanel = dynamic(
  () =>
    import("@/components/engoo/engoo-reading-tutor-panel").then(
      (m) => m.EngooReadingTutorPanel,
    ),
  { ssr: false },
);

function safeReturnTo(raw: string | null): string {
  const fallback = "/news?src=guardian&gsection=sport";
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return fallback;
  }
  if (raw === "/") {
    return fallback;
  }
  if (raw.startsWith("/?")) {
    return `/news${raw.slice(1)}`;
  }
  return raw;
}

function GuardianReadInner() {
  const { t } = useI18n();
  const searchParams = useSearchParams();
  const urlParam = searchParams.get("url")?.trim() ?? "";
  const returnTo = safeReturnTo(searchParams.get("returnTo"));

  const [title, setTitle] = useState<string | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tutorOpen, setTutorOpen] = useState(false);
  const tutorAutoOpenedRef = useRef(false);

  const articleBodyRef = useRef<HTMLDivElement>(null);
  const bodyContentReadyRef = useRef<(() => void) | null>(null);
  const articleLoadGen = useRef(createArticleReadLoadGeneration());

  useEffect(() => {
    tutorAutoOpenedRef.current = false;
    setTutorOpen(false);
  }, [urlParam]);

  const tutorPayload = useMemo(() => {
    if (loading || error || !title || !sourceUrl) return null;
    return buildGuardianEngooTutorPayload({
      title,
      html: html ?? "",
      sourceUrl,
    });
  }, [loading, error, title, html, sourceUrl]);

  useEffect(() => {
    if (!tutorPayload || tutorAutoOpenedRef.current) return;
    tutorAutoOpenedRef.current = true;
    storeEngooCallContext(tutorPayload.masterId, tutorPayload);
    setTutorOpen(true);
  }, [tutorPayload]);

  useEffect(() => {
    if (!urlParam) {
      setError("No article URL provided.");
      setLoading(false);
      return;
    }

    const loadGen = articleLoadGen.current.start();
    setError(null);

    const cached = getArticleFetchClientCache(urlParam);
    const hadClientCache = !!cached;
    if (cached) {
      setTitle(cached.title?.trim() || "Article");
      setHtml(cached.content);
      setSourceUrl(cached.url || urlParam);
      setLoading(false);
    } else {
      setLoading(true);
      setHtml(null);
      setSourceUrl(urlParam);
      setTitle(null);
    }

    void (async () => {
      try {
        const res = await fetch(
          `/api/guardian-read?url=${encodeURIComponent(urlParam)}`,
        );
        const text = await res.text();
        const contentType = res.headers.get("content-type") ?? "";
        const trimmed = text.trimStart();
        const looksLikeHtml =
          contentType.includes("text/html") ||
          /^<!DOCTYPE\s+html/i.test(trimmed) ||
          /^<html[\s>]/i.test(trimmed);

        let data: {
          error?: string;
          code?: string;
          title?: string;
          html?: string;
          url?: string;
        };
        try {
          data = JSON.parse(text) as typeof data;
        } catch (parseErr) {
          if (!articleLoadGen.current.isStale(loadGen)) {
            const preview = text.replace(/\s+/g, " ").trim().slice(0, 300);
            console.warn("[guardian-read:client] non-JSON body", {
              status: res.status,
              contentType,
              looksLikeHtml,
              preview,
              parseError:
                parseErr instanceof Error ? parseErr.message : String(parseErr),
            });
            setError(
              (looksLikeHtml
                ? t("guardianReadHostHtmlError")
                : t("guardianReadUnexpectedResponse")
              ).replace("{status}", String(res.status)),
            );
          }
          return;
        }
        if (articleLoadGen.current.isStale(loadGen)) return;
        if (!res.ok) {
          const code =
            typeof data.code === "string" && data.code.length > 0
              ? data.code
              : "";
          // Live blog: show a clean, friendly message without the code suffix.
          if (code === "live_blog_unsupported") {
            setError(t("guardianReadLiveBlogUnsupported"));
            return;
          }
          const msg = data.error ?? "Could not load article.";
          setError(
            code
              ? t("guardianReadErrorWithCode")
                  .replace("{message}", msg)
                  .replace("{code}", code)
              : msg,
          );
          return;
        }
        setTitle(data.title ?? "Article");
        setHtml(data.html ?? "");
        setSourceUrl(data.url ?? urlParam);
        setArticleFetchClientCache(urlParam, {
          title: data.title ?? "Article",
          content: data.html ?? "",
          url: data.url ?? urlParam,
        });
      } catch {
        if (!articleLoadGen.current.isStale(loadGen)) {
          setError(t("networkErrorTryAgain"));
        }
      } finally {
        if (!articleLoadGen.current.isStale(loadGen) && !hadClientCache) {
          setLoading(false);
        }
      }
    })();
  }, [urlParam, t]);

  if (!urlParam) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <p className="text-zinc-600 dark:text-zinc-400">Missing article link.</p>
        <Link
          href={returnTo}
          className="mt-4 inline-block text-sm font-medium text-zinc-700 underline-offset-2 hover:underline dark:text-zinc-300"
        >
          {t("guardianReadBack")}
        </Link>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen w-full bg-zinc-100/90 pb-20 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="mx-auto max-w-6xl px-3 pt-6 sm:px-4 sm:pt-8">
        <header className="mb-4 overflow-hidden rounded-2xl border border-zinc-200/80 bg-white/95 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.06)] dark:border-zinc-800 dark:bg-zinc-900/95">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
            <Link
              href={returnTo}
              className="text-sm font-semibold tracking-tight text-zinc-800 underline-offset-2 hover:underline dark:text-zinc-300"
            >
              {t("guardianReadBack")}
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
                  {t("guardianReadOriginal")}
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
                </a>
              </>
            ) : null}
          </div>
        </header>

        <main className="w-full min-w-0">
          {loading && !html ? (
            <NewsArticleReadSkeleton
              title={title}
              kicker={t("guardianReadKicker")}
              loadingLabel={t("guardianReadLoading")}
            />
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
                  {t("guardianReadOpenInstead")}
                </a>
              ) : null}
            </div>
          ) : (
            <NewsArticleReadArticle
              cacheKey={urlParam}
              title={title ?? ""}
              html={html ?? ""}
              kicker={t("guardianReadKicker")}
              sourceUrl={sourceUrl}
              articleBodyRef={articleBodyRef}
              bodyContentReadyRef={bodyContentReadyRef}
            />
          )}
        </main>
      </div>

      <EngooReadingTutorPanel
        open={tutorOpen}
        onClose={() => setTutorOpen(false)}
        masterId={tutorPayload?.masterId ?? ""}
        payload={tutorPayload}
      />

      <ArticleSelectionLookupLayer articleBodyRef={articleBodyRef} />
    </div>
  );
}

function GuardianReadKeyed() {
  const urlParam = useSearchParams().get("url")?.trim() ?? "";
  return <GuardianReadInner key={urlParam} />;
}

export default function GuardianReadPage() {
  const { t } = useI18n();
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-zinc-100/90 text-zinc-500 dark:bg-zinc-950 dark:text-zinc-400">
          {t("guardianReadLoading")}
        </div>
      }
    >
      <GuardianReadKeyed />
    </Suspense>
  );
}
