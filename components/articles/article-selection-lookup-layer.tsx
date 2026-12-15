"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { shouldDismissSelectionLookup } from "@/components/lookup/selection-lookup-floating";
import { applyWordExpandedSelection } from "@/lib/ielts-selection-range";
import { getSelectionAnchor } from "@/lib/selection-anchor";
import { getSentenceContextFromRange } from "@/lib/selection-sentence-context";
import { createAsyncGenerationGuard } from "@/lib/async-generation-guard";
import { authFetch } from "@/lib/auth-context";
import type { TranslationLookupResult } from "@/lib/types";

const ArticleReadSelectionLookup = dynamic(
  () =>
    import("@/components/articles/article-read-selection-lookup").then(
      (m) => m.ArticleReadSelectionLookup,
    ),
  { ssr: false },
);

const AddFlashcardModal = dynamic(
  () => import("@/components/ielts/AddFlashcardModal").then((m) => m.AddFlashcardModal),
  { ssr: false },
);

type ClientCacheEntry<T> = { at: number; value: T };
const LOOKUP_CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 3; // 3 days
const translateClientCache = new Map<string, ClientCacheEntry<TranslationLookupResult>>();
function getClientCache<T>(m: Map<string, ClientCacheEntry<T>>, k: string): T | null {
  const hit = m.get(k);
  if (!hit) return null;
  if (Date.now() - hit.at > LOOKUP_CACHE_TTL_MS) {
    m.delete(k);
    return null;
  }
  return hit.value;
}
function setClientCache<T>(m: Map<string, ClientCacheEntry<T>>, k: string, v: T) {
  m.set(k, { at: Date.now(), value: v });
  if (m.size > 800) {
    const first = m.keys().next().value as string | undefined;
    if (first) m.delete(first);
  }
}

type SelectionTooltip = {
  text: string;
  x: number;
  top: number;
  bottom: number;
  sentenceContext?: string | null;
};

/**
 * Highlight text in an article body → toolbar to look it up (translate panel)
 * or add it as a flashcard. Shared by the Guardian and translated news readers.
 */
export function ArticleSelectionLookupLayer({
  articleBodyRef,
}: {
  articleBodyRef: RefObject<HTMLElement | null>;
}) {
  const [flashcardWord, setFlashcardWord] = useState<string | null>(null);
  const [flashcardExample, setFlashcardExample] = useState("");
  const [selectionTooltip, setSelectionTooltip] = useState<SelectionTooltip | null>(null);
  const [translateLoading, setTranslateLoading] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [translateResult, setTranslateResult] = useState<TranslationLookupResult | null>(null);
  const [lookupDetailOpen, setLookupDetailOpen] = useState(false);
  const selectionLookupRef = useRef<HTMLDivElement>(null);
  const translateAbortRef = useRef<AbortController | null>(null);
  const translateGenGuard = useRef(createAsyncGenerationGuard());

  useEffect(() => {
    const onMouseUp = (e: MouseEvent) => {
      // A click on the toolbar / panel itself must not re-read the selection
      // (that would reset the open lookup panel).
      if (selectionLookupRef.current?.contains(e.target as Node)) return;
      // Defer one tick: Chromium hasn't always committed the final selection
      // at the moment mouseup fires, so reading `getSelection().toString()`
      // synchronously can truncate the captured text mid-word.
      setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
        const root = articleBodyRef.current;
        if (!root) return;
        const applied = applyWordExpandedSelection(root, sel);
        if (!applied) return;
        const { range, text } = applied;
        const anchor = getSelectionAnchor(range);
        if (!anchor) return;
        const sentenceContext = getSentenceContextFromRange(range);
        setSelectionTooltip((prev) =>
          prev &&
          prev.text === text &&
          prev.x === anchor.x &&
          prev.top === anchor.top &&
          prev.bottom === anchor.bottom
            ? prev
            : {
          text,
          x: anchor.x,
          top: anchor.top,
          bottom: anchor.bottom,
                sentenceContext,
              },
        );
      }, 0);
    };
    document.addEventListener("mouseup", onMouseUp);
    return () => document.removeEventListener("mouseup", onMouseUp);
  }, [articleBodyRef]);

  const closeSelectionLookup = useCallback(() => {
    window.getSelection()?.removeAllRanges();
    setSelectionTooltip(null);
    setLookupDetailOpen(false);
  }, []);

  const lookupPositionKey = selectionTooltip
    ? `${selectionTooltip.text}:${selectionTooltip.x}:${selectionTooltip.top}:${selectionTooltip.bottom}`
    : "";

  useEffect(() => {
    if (!selectionTooltip) return;
    const onDown = (e: MouseEvent) => {
      if (
        !shouldDismissSelectionLookup(
          e.target,
          selectionLookupRef.current,
          articleBodyRef.current as HTMLDivElement | null,
        )
      ) {
        return;
      }
      closeSelectionLookup();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeSelectionLookup();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [articleBodyRef, selectionTooltip, closeSelectionLookup]);

  const runTranslate = useCallback(async (text: string, context?: string | null) => {
    const t = text.trim();
    if (!t) return;
    const gen = translateGenGuard.current.start();
    const hasVietnamese = /[ĂăÂâÊêÔôƠơƯưĐđẠ-ỹ]/.test(t);
    const sourceLang = hasVietnamese ? "Vietnamese" : "English";
    const targetLang = hasVietnamese ? "English" : "Vietnamese";
    const cacheKey = `${sourceLang}→${targetLang}:${t}${context ? `:ctx:${context.slice(0, 100)}` : ""}`;
    const apply = (fn: () => void) => {
      if (!translateGenGuard.current.isStale(gen)) fn();
    };

    apply(() => {
      setTranslateError(null);
      setTranslateResult(null);
    });

    const cached = getClientCache(translateClientCache, cacheKey);
    if (cached != null) {
      apply(() => {
        setTranslateLoading(false);
        setTranslateResult(cached);
      });
      return;
    }

    translateAbortRef.current?.abort();
    const ctrl = new AbortController();
    translateAbortRef.current = ctrl;
    apply(() => setTranslateLoading(true));

    // The detailed entry takes several seconds (AI writes senses + examples):
    // a short translation comes back in about a second and shows meanwhile.
    let detailedDone = false;
    void authFetch("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: t, sourceLang, targetLang, ...(context ? { context } : {}) }),
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { translation?: string } | null) => {
        const quick = d?.translation?.trim();
        if (!quick || detailedDone) return;
        apply(() => setTranslateResult((prev) => prev ?? { translation: quick }));
      })
      .catch(() => {});

    try {
      const res = await authFetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: t,
          sourceLang,
          targetLang,
          detailed: true,
          ...(context ? { context } : {}),
        }),
        signal: ctrl.signal,
      });
      const data = await res.json().catch(() => ({}));
      detailedDone = true;
      if (!res.ok) {
        apply(() => setTranslateError((data as { error?: string }).error ?? "Translation failed."));
        return;
      }
      const out = data as TranslationLookupResult;
      if (!out.translation?.trim()) {
        apply(() => setTranslateError("Translation failed."));
        return;
      }
      apply(() => {
        setTranslateResult(out);
        setClientCache(translateClientCache, cacheKey, out);
      });
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
      apply(() => setTranslateError("Translation failed."));
    } finally {
      if (!ctrl.signal.aborted) {
        apply(() => setTranslateLoading(false));
      }
    }
  }, []);

  const openSelectionLookup = useCallback(() => {
    if (!selectionTooltip) return;
    setLookupDetailOpen(true);
    void runTranslate(selectionTooltip.text, selectionTooltip.sentenceContext);
  }, [runTranslate, selectionTooltip]);

  useEffect(() => {
    if (!lookupPositionKey) {
      translateAbortRef.current?.abort();
      translateGenGuard.current.start();
    }
    setLookupDetailOpen(false);
    setTranslateResult(null);
    setTranslateLoading(false);
    setTranslateError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the selection moves
  }, [lookupPositionKey]);

  const openFlashcardFromSelection = useCallback(() => {
    if (!selectionTooltip) return;
    const t = selectionTooltip.text.trim();
    if (!t) return;
    setFlashcardExample(selectionTooltip.sentenceContext?.trim() ?? "");
    setSelectionTooltip(null);
    setFlashcardWord(t);
  }, [selectionTooltip]);

  return (
    <>
      {selectionTooltip ? (
        <ArticleReadSelectionLookup
          stackRef={selectionLookupRef}
          selection={selectionTooltip}
          positionKey={lookupPositionKey}
          lookupDetailOpen={lookupDetailOpen}
          translateLoading={translateLoading}
          translateError={translateError}
          translateResult={translateResult}
          onLookup={openSelectionLookup}
          onAddFlashcard={openFlashcardFromSelection}
          onCloseLookup={closeSelectionLookup}
        />
      ) : null}

      {flashcardWord ? (
        <AddFlashcardModal
          initialWord={flashcardWord}
          initialExample={flashcardExample}
          onClose={() => {
            setFlashcardWord(null);
            setFlashcardExample("");
          }}
        />
      ) : null}
    </>
  );
}
