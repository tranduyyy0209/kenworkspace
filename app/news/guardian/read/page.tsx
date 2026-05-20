"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EngooReadingTutorPanel } from "@/components/engoo/engoo-reading-tutor-panel";
import { useI18n } from "@/components/i18n-provider";
import { AddFlashcardModal } from "@/components/ielts";
import { storeEngooCallContext } from "@/lib/engoo-call-context";
import { buildGuardianEngooTutorPayload } from "@/lib/guardian-engoo-tutor-payload";
import { ARTICLE_READ_BODY_CLASS } from "@/lib/article-read-body-class";
import { shouldDismissSelectionLookup } from "@/components/lookup/selection-lookup-floating";
import { LookupPanelHeader } from "@/components/lookup/lookup-panel-header";
import { WordPronounceButton } from "@/components/word-pronounce-button";
import { SelectionLookupStackShell } from "@/components/lookup/selection-lookup-stack-shell";
import { SelectionLookupToolbar } from "@/components/lookup/selection-lookup-toolbar";
import { getSelectionAnchor } from "@/lib/selection-anchor";
import { TranslationDetailContent } from "@/components/lookup/translation-detail-content";
import { createAsyncGenerationGuard } from "@/lib/async-generation-guard";
import type { DictionaryEntry, TranslationLookupResult } from "@/lib/types";

type ClientCacheEntry<T> = { at: number; value: T };
const LOOKUP_CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 3; // 3 days
const defineClientCache = new Map<string, ClientCacheEntry<DictionaryEntry>>();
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

  const articleBodyRef = useRef<HTMLDivElement>(null);
  const [flashcardWord, setFlashcardWord] = useState<string | null>(null);
  const [selectionTooltip, setSelectionTooltip] = useState<{
    text: string;
    x: number;
    top: number;
    bottom: number;
    sentenceContext?: string | null;
  } | null>(null);
  const [defineOpen, setDefineOpen] = useState(false);
  const [defineLoading, setDefineLoading] = useState(false);
  const [defineError, setDefineError] = useState<string | null>(null);
  const [defineResult, setDefineResult] = useState<DictionaryEntry | null>(null);
  const [defineExpanded, setDefineExpanded] = useState(false);
  const [translateOpen, setTranslateOpen] = useState(false);
  const [translateLoading, setTranslateLoading] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [translateResult, setTranslateResult] = useState<TranslationLookupResult | null>(null);
  const selectionLookupRef = useRef<HTMLDivElement>(null);
  const defineAbortRef = useRef<AbortController | null>(null);
  const translateAbortRef = useRef<AbortController | null>(null);
  const translateGenGuard = useRef(createAsyncGenerationGuard());

  useEffect(() => {
    const onMouseUp = () => {
      // Defer one tick: Chromium hasn't always committed the final selection
      // at the moment mouseup fires, so reading `getSelection().toString()`
      // synchronously can truncate the captured text mid-word.
      setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        const root = articleBodyRef.current;
        if (
          !root ||
          (!root.contains(range.startContainer) &&
            !root.contains(range.endContainer))
        ) {
          return;
        }
        const text = sel.toString().trim();
        if (!text) return;
        const anchor = getSelectionAnchor(range);
        if (!anchor) return;
        let sentenceContext: string | null = null;
        try {
          const c = range.commonAncestorContainer;
          let el: Element | null = c.nodeType === Node.TEXT_NODE ? c.parentElement : (c as Element);
          const blockTags = new Set(["P", "DIV", "LI", "TD", "BLOCKQUOTE", "H1", "H2", "H3", "H4", "H5", "H6"]);
          while (el && !blockTags.has(el.tagName)) el = el.parentElement;
          const txt = el?.textContent?.trim();
          sentenceContext = txt && txt.length > 2 ? txt : null;
        } catch { /* ignore */ }
        setSelectionTooltip({
          text,
          x: anchor.x,
          top: anchor.top,
          bottom: anchor.bottom,
          sentenceContext,
        });
      }, 0);
    };
    document.addEventListener("mouseup", onMouseUp);
    return () => document.removeEventListener("mouseup", onMouseUp);
  }, []);

  const closeSelectionLookup = useCallback(() => {
    window.getSelection()?.removeAllRanges();
    setSelectionTooltip(null);
    setDefineOpen(false);
    setTranslateOpen(false);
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
          articleBodyRef.current,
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
  }, [selectionTooltip, closeSelectionLookup]);

  const runDefine = useCallback(async (word: string) => {
    const w = word.trim();
    if (!w) return;
    translateAbortRef.current?.abort();
    setTranslateOpen(false);
    const cacheKey = w.toLowerCase();
    const cached = getClientCache(defineClientCache, cacheKey);
    if (cached) {
      setDefineOpen(true);
      setDefineLoading(false);
      setDefineError(null);
      setDefineResult(cached);
      setDefineExpanded(false);
      return;
    }

    defineAbortRef.current?.abort();
    const ctrl = new AbortController();
    defineAbortRef.current = ctrl;
    setDefineOpen(true);
    setDefineLoading(true);
    setDefineError(null);
    setDefineResult(null);
    setDefineExpanded(false);
    try {
      const res = await fetch("/api/define", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word: w }),
        signal: ctrl.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDefineError((data as { error?: string }).error ?? "Search failed.");
        return;
      }
      const parsed = data as DictionaryEntry;
      setDefineResult(parsed);
      setClientCache(defineClientCache, cacheKey, parsed);
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
      setDefineError("Cannot load definition right now.");
    } finally {
      if (!ctrl.signal.aborted) setDefineLoading(false);
    }
  }, []);

  const runTranslate = useCallback(async (text: string, context?: string | null) => {
    const t = text.trim();
    if (!t) return;
    const gen = translateGenGuard.current.start();
    const hasVietnamese = /[\u0102\u0103\u00C2\u00E2\u00CA\u00EA\u00D4\u00F4\u01A0\u01A1\u01AF\u01B0\u0110\u0111\u1EA0-\u1EF9]/.test(t);
    const sourceLang = hasVietnamese ? "Vietnamese" : "English";
    const targetLang = hasVietnamese ? "English" : "Vietnamese";
    const cacheKey = `${sourceLang}→${targetLang}:${t}${context ? `:ctx:${context.slice(0, 100)}` : ""}`;
    const apply = (fn: () => void) => {
      if (!translateGenGuard.current.isStale(gen)) fn();
    };

    setTranslateOpen(true);
    setDefineOpen(false);
    setTranslateError(null);
    setTranslateResult(null);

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
    try {
      const res = await fetch("/api/translate", {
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

  useEffect(() => {
    if (!selectionTooltip) {
      translateAbortRef.current?.abort();
      translateGenGuard.current.start();
      setTranslateOpen(false);
      setTranslateResult(null);
      setTranslateLoading(false);
      setTranslateError(null);
      return;
    }
    const text = selectionTooltip.text.trim();
    if (!text) return;
    setDefineOpen(false);
    setDefineResult(null);
    void runTranslate(text, selectionTooltip.sentenceContext);
  }, [selectionTooltip?.text, selectionTooltip?.sentenceContext, runTranslate]);

  useEffect(() => {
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

  const openReadingTutor = useCallback(() => {
    if (!tutorPayload) return;
    storeEngooCallContext(tutorPayload.masterId, tutorPayload);
    setTutorOpen(true);
  }, [tutorPayload]);

  useEffect(() => {
    if (!urlParam) {
      setError("No article URL provided.");
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setTitle(null);
    setHtml(null);
    setSourceUrl(null);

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
          if (!cancelled) {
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
        if (cancelled) return;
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
        import("@/components/daily-tasks/daily-tasks-auto-detect")
          .then(({ markDailyTask }) => markDailyTask("read_guardian"))
          .catch(() => {});
      } catch {
        if (!cancelled) setError(t("networkErrorTryAgain"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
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
    <div
      className={`relative min-h-screen w-full bg-zinc-100/90 font-sans text-zinc-900 transition-[padding] duration-200 dark:bg-zinc-950 dark:text-zinc-100 ${
        tutorOpen
          ? "pb-[58vh] md:pb-6 md:pr-[440px]"
          : "pb-20"
      }`}
    >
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
          {loading ? (
            <div className="py-24 text-center text-sm text-zinc-500 dark:text-zinc-400">
              {t("guardianReadLoading")}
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
                  {t("guardianReadOpenInstead")}
                </a>
              ) : null}
            </div>
          ) : (
            <div className="rounded-3xl border border-zinc-200/70 bg-white px-5 py-8 shadow-[0_4px_32px_-8px_rgba(15,23,42,0.08)] dark:border-zinc-800 dark:bg-zinc-900/85 sm:px-8 sm:py-10">
              <article className="w-full min-w-0">
                <h1 className="text-balance text-[1.65rem] font-bold leading-snug tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-3xl">
                  {title}
                </h1>
                <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.2em] text-zinc-500 dark:text-zinc-400">
                  {t("guardianReadKicker")}
                </p>
                <hr className="my-8 border-0 border-t border-zinc-200/80 dark:border-zinc-700/80 sm:my-10" />
                <div
                  ref={articleBodyRef}
                  className={ARTICLE_READ_BODY_CLASS}
                  dangerouslySetInnerHTML={{ __html: html ?? "" }}
                />
              </article>
            </div>
          )}
        </main>
      </div>

      {!tutorOpen && tutorPayload ? (
        <button
          type="button"
          onClick={openReadingTutor}
          className="fixed bottom-6 right-5 z-[80] flex items-center gap-2 rounded-full bg-black px-6 py-3.5 text-sm font-semibold text-white shadow-lg transition hover:scale-[1.02] hover:shadow-xl active:scale-[0.98] md:bottom-8 md:right-8"
        >
          <span className="inline-flex h-5 w-5 items-center justify-center">
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              className="h-5 w-5"
              aria-hidden
            >
              <path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z" />
            </svg>
          </span>
          Start Call
        </button>
      ) : null}

      <EngooReadingTutorPanel
        open={tutorOpen}
        onClose={() => setTutorOpen(false)}
        masterId={tutorPayload?.masterId ?? ""}
        payload={tutorPayload}
      />

      {selectionTooltip ? (
        <SelectionLookupStackShell
          stackRef={selectionLookupRef}
          anchor={{
            x: selectionTooltip.x,
            top: selectionTooltip.top,
            bottom: selectionTooltip.bottom,
          }}
          positionKey={lookupPositionKey}
          remeasureDeps={[defineOpen, defineResult, translateResult, translateLoading]}
        >
          <SelectionLookupToolbar
            onSearch={() => void runDefine(selectionTooltip.text)}
            onTranslate={() => void runTranslate(selectionTooltip.text, selectionTooltip.sentenceContext)}
            onAdd={() => {
              const t = selectionTooltip.text.trim();
              if (!t) return;
              setSelectionTooltip(null);
              setFlashcardWord(t);
            }}
          />
          <div className="flex w-[min(92vw,420px)] max-h-[min(70vh,480px)] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            <LookupPanelHeader
              word={selectionTooltip.text}
              ipa={defineOpen ? defineResult?.senses?.[0]?.ipaUs : translateResult?.ipaUs}
              partOfSpeech={
                defineOpen
                  ? defineResult?.senses?.[0]?.partOfSpeech
                  : translateResult?.senses?.[0]?.partOfSpeech
              }
              meaning={
                defineOpen
                  ? defineResult?.senses?.[0]?.meaning
                  : translateResult?.translation
              }
              loading={defineOpen ? defineLoading : translateLoading}
              onClose={closeSelectionLookup}
            />
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2">
            {defineOpen ? (
              defineLoading ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Loading…</p>
              ) : defineError ? (
                <p className="text-xs text-red-600 dark:text-red-300">{defineError}</p>
              ) : defineResult?.senses?.length ? (
                <div className="mt-2 space-y-2">
                  {defineResult.senses
                    .slice(0, defineExpanded ? 6 : 3)
                    .map((s, idx) => (
                    <div
                      key={`${s.partOfSpeech}-${idx}`}
                      className="rounded-xl bg-zinc-50 px-3 py-2 text-xs text-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-100"
                    >
                      <p className="font-semibold">
                        <span className="mr-1.5 inline-flex items-center rounded-full bg-zinc-900 px-2 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-zinc-100 dark:text-zinc-900">
                          {s.partOfSpeech.toUpperCase()}
                        </span>
                        <span className="opacity-80">{s.level}</span>
                        <span className="ml-1.5 font-normal opacity-70">{s.ipaUs}</span>
                      </p>
                      <div className="mt-1 flex items-start gap-1.5">
                        <p className="min-w-0 flex-1 font-medium">{s.meaning}</p>
                        <WordPronounceButton
                          text={s.meaning}
                          label={t("pronounceMeaning")}
                        />
                      </div>
                      {s.examples?.[0] ? (
                        <p className="mt-1 text-zinc-600 dark:text-zinc-300">
                          “{s.examples[0]}”
                        </p>
                      ) : null}
                    </div>
                  ))}
                  {defineResult.senses.length > 3 ? (
                    <button
                      type="button"
                      className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setDefineExpanded((v) => !v)}
                    >
                      {defineExpanded ? "Show less" : `Show more (${defineResult.senses.length})`}
                    </button>
                  ) : null}
                </div>
              ) : null
            ) : null}

            {!defineOpen ? (
              translateLoading ? (
                <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Translating…</p>
              ) : translateError ? (
                <p className="mt-2 text-xs text-red-600 dark:text-red-300">{translateError}</p>
              ) : translateResult ? (
                <TranslationDetailContent result={translateResult} omitPrimary />
              ) : null
            ) : null}
            </div>
          </div>
        </SelectionLookupStackShell>
      ) : null}

      {flashcardWord ? (
        <AddFlashcardModal
          initialWord={flashcardWord}
          onClose={() => setFlashcardWord(null)}
        />
      ) : null}
    </div>
  );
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
      <GuardianReadInner />
    </Suspense>
  );
}
