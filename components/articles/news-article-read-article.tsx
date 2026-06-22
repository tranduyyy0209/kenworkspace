"use client";

import type { RefObject } from "react";
import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { ArticleReadBody } from "@/components/articles/article-read-body";
import { ARTICLE_READ_BODY_CLASS } from "@/lib/article-read-body-class";

const ArticleListenPlayer = dynamic(
  () =>
    import("@/components/articles/article-listen-player").then(
      (m) => m.ArticleListenPlayer,
    ),
  {
    ssr: false,
    loading: () => (
      <div
        className="mb-6 h-12 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800/80"
        aria-hidden
      />
    ),
  },
);

const ArticleReadingPractice = dynamic(
  () =>
    import("@/components/articles/article-reading-practice").then(
      (m) => m.ArticleReadingPractice,
    ),
  { ssr: false },
);

type Props = {
  cacheKey: string;
  title: string;
  html: string;
  kicker: string;
  sourceUrl?: string | null;
  articleBodyRef: RefObject<HTMLDivElement | null>;
  bodyContentReadyRef: RefObject<(() => void) | null>;
  bodyClassName?: string;
  /** Show IELTS Reading practice below the article body. */
  readingPractice?: boolean;
};

/** Article card body shared by HBR, Guardian, and BBC reader pages. */
export function NewsArticleReadArticle({
  cacheKey,
  title,
  html,
  kicker,
  sourceUrl,
  articleBodyRef,
  bodyContentReadyRef,
  bodyClassName = ARTICLE_READ_BODY_CLASS,
  readingPractice = true,
}: Props) {
  const [readingExamActive, setReadingExamActive] = useState(false);
  const notifyBodyContentReady = useCallback(() => {
    bodyContentReadyRef.current?.();
  }, [bodyContentReadyRef]);

  return (
    <div className="rounded-3xl border border-zinc-200/70 bg-white px-5 py-8 shadow-[0_4px_32px_-8px_rgba(15,23,42,0.08)] dark:border-zinc-800 dark:bg-zinc-900/85 sm:px-8 sm:py-10">
      <article className="w-full min-w-0">
        <ArticleListenPlayer
          cacheKey={cacheKey}
          title={title}
          html={html}
          articleBodyRef={articleBodyRef}
          bodyContentReadyRef={bodyContentReadyRef}
        />
        <h1 className="text-balance text-[1.65rem] font-bold leading-snug tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-3xl">
          {title}
        </h1>
        <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.2em] text-zinc-500 dark:text-zinc-400">
          {kicker}
        </p>
        {!readingExamActive ? (
          <>
            <hr className="my-8 border-0 border-t border-zinc-200/80 dark:border-zinc-700/80 sm:my-10" />
            <ArticleReadBody
              key={cacheKey}
              html={html}
              bodyRef={articleBodyRef}
              className={bodyClassName}
              onContentReady={notifyBodyContentReady}
            />
          </>
        ) : null}
        {readingPractice && html.trim() ? (
          <ArticleReadingPractice
            key={cacheKey}
            cacheKey={cacheKey}
            title={title}
            html={html}
            sourceUrl={sourceUrl}
            articleBodyRef={articleBodyRef}
            bodyClassName={bodyClassName}
            onContentReady={notifyBodyContentReady}
            onExamActiveChange={setReadingExamActive}
          />
        ) : null}
      </article>
    </div>
  );
}
