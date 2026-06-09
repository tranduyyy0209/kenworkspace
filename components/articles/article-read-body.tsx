"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { ARTICLE_READ_BODY_CLASS } from "@/lib/article-read-body-class";

type Props = {
  html: string;
  className?: string;
  bodyRef?: RefObject<HTMLDivElement | null>;
  /** Fires after innerHTML is synced — use to inject listen markers. */
  onContentReady?: () => void;
};

/**
 * Scraped article HTML — sync via useLayoutEffect (not dangerouslySetInnerHTML)
 * so client navigations between ?url=… always repaint the body (Guardian/HBR).
 */
export function ArticleReadBody({
  html,
  className = ARTICLE_READ_BODY_CLASS,
  bodyRef,
  onContentReady,
}: Props) {
  const localRef = useRef<HTMLDivElement>(null);
  const ref = bodyRef ?? localRef;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = html ?? "";
  }, [html, ref]);

  useEffect(() => {
    onContentReady?.();
  }, [html, onContentReady]);

  return (
    <div
      ref={ref}
      className={className}
      suppressHydrationWarning
    />
  );
}
