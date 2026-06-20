"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { authFetch } from "@/lib/auth-context";
import { createAsyncGenerationGuard } from "@/lib/async-generation-guard";
import type { DictionaryEntry, TranslationLookupResult } from "@/lib/types";

type ClientCacheEntry<T> = { at: number; value: T };
const LOOKUP_CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 3;
const defineClientCache = new Map<string, ClientCacheEntry<DictionaryEntry>>();
const translateClientCache = new Map<
  string,
  ClientCacheEntry<TranslationLookupResult>
>();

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

export type LookupPanelMode = "define" | "translate" | "lookup" | null;

export function useSelectionLookupPanel(
  selection: { text: string; sentenceContext?: string | null } | null,
) {
  const [lookupOpen, setLookupOpen] = useState<LookupPanelMode>(null);
  const [defineLoading, setDefineLoading] = useState(false);
  const [defineError, setDefineError] = useState<string | null>(null);
  const [defineResult, setDefineResult] = useState<DictionaryEntry | null>(null);
  const [defineExpanded, setDefineExpanded] = useState(false);
  const [translateLoading, setTranslateLoading] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [translateResult, setTranslateResult] = useState<TranslationLookupResult | null>(
    null,
  );
  const defineAbortRef = useRef<AbortController | null>(null);
  const translateAbortRef = useRef<AbortController | null>(null);
  const translateGenGuard = useRef(createAsyncGenerationGuard());

  const runDefine = useCallback(async (word: string) => {
    const w = word.trim();
    if (!w) return;
    const cacheKey = w.toLowerCase();
    const cached = getClientCache(defineClientCache, cacheKey);
    if (cached) {
      setDefineLoading(false);
      setDefineError(null);
      setDefineResult(cached);
      setDefineExpanded(false);
      return;
    }

    defineAbortRef.current?.abort();
    const ctrl = new AbortController();
    defineAbortRef.current = ctrl;
    setDefineLoading(true);
    setDefineError(null);
    setDefineResult(null);
    setDefineExpanded(false);
    try {
      const res = await authFetch("/api/define", {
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
    const hasVietnamese = /[\u0102\u0103\u00C2\u00E2\u00CA\u00EA\u00D4\u00F4\u01A0\u01A1\u01AF\u01B0\u0110\u0111\u1EA0-\u1EF9]/.test(
      t,
    );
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
      if (!res.ok) {
        apply(() =>
          setTranslateError((data as { error?: string }).error ?? "Translation failed."),
        );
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

  const runLookup = useCallback(
    (text: string, context?: string | null) => {
      const w = text.trim();
      if (!w) return;
      setLookupOpen("lookup");
      void runTranslate(w, context);
    },
    [runTranslate],
  );

  const resetLookup = useCallback(() => {
    defineAbortRef.current?.abort();
    translateAbortRef.current?.abort();
    translateGenGuard.current.start();
    setLookupOpen(null);
    setDefineLoading(false);
    setDefineError(null);
    setDefineResult(null);
    setDefineExpanded(false);
    setTranslateLoading(false);
    setTranslateError(null);
    setTranslateResult(null);
  }, []);

  useEffect(() => {
    if (!selection) {
      resetLookup();
      return;
    }
    translateAbortRef.current?.abort();
    translateGenGuard.current.start();
    setLookupOpen(null);
    setTranslateLoading(false);
    setTranslateError(null);
    setTranslateResult(null);
  }, [selection, resetLookup]);

  return {
    lookupOpen,
    defineLoading,
    defineError,
    defineResult,
    defineExpanded,
    setDefineExpanded,
    translateLoading,
    translateError,
    translateResult,
    runDefine,
    runTranslate,
    runLookup,
    resetLookup,
  };
}
