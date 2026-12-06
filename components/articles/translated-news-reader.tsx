"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ExternalLink, Languages } from "lucide-react";
import { Suspense, useEffect, useRef, useState } from "react";
import { NewsArticleReadArticle } from "@/components/articles/news-article-read-article";
import { NewsArticleReadSkeleton } from "@/components/articles/news-article-read-skeleton";
import { createArticleReadLoadGeneration } from "@/lib/article-read-load-generation";
import { TRANSLATED_READ_BODY_CLASS } from "@/lib/translated-read-body-class";
import type { StoryClient } from "@/lib/translated-story-client";

export interface TranslatedNewsReaderProps {
  client: StoryClient;
  /** Hub link and its label ("← Football"). */
  backHref: string;
  backLabel: string;
  /** Source site shown in the header and kicker ("bongda.com.vn"). */
  site: string;
  /** Called once a story is shown in English (daily counter). */
  onRead?: (url: string) => void;
}

interface ReadResponse {
  error?: string;
  url?: string;
  title?: string;
  titleVi?: string;
  html?: string;
  htmlVi?: string;
  /** false: no translator answered; html is the Vietnamese original. */
  translated?: boolean;
  engine?: "openai" | "google" | "none";
}

function TranslatedReadInner({ client, backHref, backLabel, site, onRead }: TranslatedNewsReaderProps) {
  const urlParam = useSearchParams().get("url")?.trim() ?? "";
  const kickerFor = (engine: ReadResponse["engine"]) =>
    engine === "openai" ? `${site} · English by AI` : `${site} · English by Google Translate`;
  const onReadRef = useRef(onRead);
  onReadRef.current = onRead;

  // A story read or prefetched before shows at once.
  const [data, setData] = useState<ReadResponse | null>(() =>
    typeof window !== "undefined" && urlParam ? client.readCachedStory(urlParam) : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => data === null);
  const [showVi, setShowVi] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const articleBodyRef = useRef<HTMLDivElement>(null);
  const bodyContentReadyRef = useRef<(() => void) | null>(null);
  const loadGen = useRef(createArticleReadLoadGeneration());

  useEffect(() => {
    if (!urlParam) {
      setError("Missing article link.");
      setLoading(false);
      return;
    }
    const gen = loadGen.current.start();
    if (attempt > 0 || !client.readCachedStory(urlParam)) setLoading(true);
    setError(null);
    void (async () => {
      try {
        const d = (await client.loadStory(urlParam)) as ReadResponse | null;
        if (loadGen.current.isStale(gen)) return;
        if (!d) {
          setError("Could not load the story.");
          return;
        }
        setData(d);
        if (d.translated === false) return; // Vietnamese only: not English reading
        client.markRead(urlParam);
        onReadRef.current?.(urlParam);
      } catch (e) {
        if (!loadGen.current.isStale(gen)) setError(e instanceof Error ? e.message : "Network error.");
      } finally {
        if (!loadGen.current.isStale(gen)) setLoading(false);
      }
    })();
  }, [urlParam, attempt, client]);

  const untranslated = data?.translated === false;

  const title = showVi ? data?.titleVi : data?.title;
  const html = showVi ? data?.htmlVi : data?.html;

  return (
    <div className="relative min-h-screen w-full bg-zinc-100/90 pb-20 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="mx-auto max-w-6xl px-3 pt-6 sm:px-4 sm:pt-8">
        <header className="mb-4 overflow-hidden rounded-2xl border border-zinc-200/80 bg-white/95 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.06)] dark:border-zinc-800 dark:bg-zinc-900/95">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
            <Link
              href={backHref}
              className="text-sm font-semibold tracking-tight text-emerald-800 underline-offset-2 hover:underline dark:text-emerald-300"
            >
              ← {backLabel}
            </Link>
            {urlParam ? (
              <a
                href={urlParam}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm text-zinc-600 underline-offset-2 hover:text-zinc-900 hover:underline dark:text-zinc-400 dark:hover:text-zinc-200"
              >
                {site}
                <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
              </a>
            ) : null}
            {data && !untranslated ? (
              <button
                type="button"
                onClick={() => setShowVi((v) => !v)}
                aria-pressed={showVi}
                className={`ml-auto inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  showVi
                    ? "border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-200"
                    : "border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                }`}
              >
                <Languages className="h-3.5 w-3.5" />
                {showVi ? "Back to English" : "Xem bản tiếng Việt"}
              </button>
            ) : null}
          </div>
        </header>

        <main className="w-full min-w-0">
          {loading ? (
            <NewsArticleReadSkeleton title={null} kicker={site} loadingLabel="Loading and translating…" />
          ) : error ? (
            <div className="rounded-2xl border border-red-200 bg-red-50/80 px-5 py-8 text-center text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200">
              <p>{error}</p>
              {urlParam ? (
                <a href={urlParam} target="_blank" rel="noopener noreferrer" className="mt-4 inline-block font-medium underline">
                  Open on {site} instead
                </a>
              ) : null}
            </div>
          ) : (
            <>
            {untranslated ? (
              <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
                <p className="min-w-0 flex-1">
                  The translation is not available right now, so this is the Vietnamese original. Bản dịch tạm
                  thời chưa có, thử lại sau ít phút.
                </p>
                <button
                  type="button"
                  onClick={() => setAttempt((n) => n + 1)}
                  className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  Try again / Thử lại
                </button>
              </div>
            ) : null}
            <NewsArticleReadArticle
              key={showVi ? "vi" : "en"}
              cacheKey={`${urlParam}#${showVi ? "vi" : "en"}`}
              title={title ?? ""}
              html={html ?? ""}
              kicker={showVi ? `${site} · Bản gốc tiếng Việt` : kickerFor(data?.engine)}
              sourceUrl={urlParam}
              articleBodyRef={articleBodyRef}
              bodyContentReadyRef={bodyContentReadyRef}
              bodyClassName={TRANSLATED_READ_BODY_CLASS}
            />
            </>
          )}
        </main>
      </div>
    </div>
  );
}

function TranslatedReadKeyed(props: TranslatedNewsReaderProps) {
  const urlParam = useSearchParams().get("url")?.trim() ?? "";
  return <TranslatedReadInner key={urlParam} {...props} />;
}

/** Reader for a Vietnamese story shown in English (Football, VnExpress). */
export function TranslatedNewsReader(props: TranslatedNewsReaderProps) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-zinc-100/90 text-zinc-500 dark:bg-zinc-950 dark:text-zinc-400">
          Loading…
        </div>
      }
    >
      <TranslatedReadKeyed {...props} />
    </Suspense>
  );
}
