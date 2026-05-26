"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { ARTICLE_READ_BODY_CLASS } from "@/lib/article-read-body-class";

type Props = {
  html: string;
  className?: string;
  bodyRef?: RefObject<HTMLDivElement | null>;
};

/**
 * Scraped article HTML — sync via useLayoutEffect (not dangerouslySetInnerHTML)
 * so client navigations between ?url=… always repaint the body (Guardian/HBR).
 */
export function ArticleReadBody({
  html,
  className = ARTICLE_READ_BODY_CLASS,
  bodyRef,
}: Props) {
  const localRef = useRef<HTMLDivElement>(null);
  const ref = bodyRef ?? localRef;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = html ?? "";
  }, [html, ref]);

  return (
    <div
      ref={ref}
      className={className}
      suppressHydrationWarning
    />
  );
}
