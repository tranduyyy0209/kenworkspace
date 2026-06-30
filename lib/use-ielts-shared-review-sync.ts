"use client";

import { startTransition, useEffect, useRef, useState } from "react";
import { useSyncedRef } from "@/hooks/use-synced-ref";
import type { Highlight } from "@/components/ielts";
import {
  getSharedIeltsReviews,
  saveSharedIeltsReviews,
  type IeltsSharedReviewExamType,
} from "@/lib/ielts-shared-reviews";

const AUTOSAVE_MS = 1400;

/** Load + autosave public review notes for one IELTS test (same for all viewers). */
export function useIeltsSharedReviewSync(
  examType: IeltsSharedReviewExamType,
  setId: string,
  testId: string,
  disabled = false,
) {
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const mountedRef = useRef(false);
  const loadedRef = useRef(false);
  const skipSaveRef = useRef(true);
  const highlightsRef = useSyncedRef(highlights);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!setId || !testId) return;
    loadedRef.current = false;
    skipSaveRef.current = true;
    setHighlights([]);
    let cancelled = false;

    void getSharedIeltsReviews(examType, setId, testId).then((rows) => {
      if (cancelled || !mountedRef.current) return;
      startTransition(() => {
        if (cancelled || !mountedRef.current) return;
        setHighlights(rows);
        loadedRef.current = true;
        skipSaveRef.current = false;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [examType, setId, testId]);

  useEffect(() => {
    if (!loadedRef.current || skipSaveRef.current) return;
    if (!setId || !testId) return;
    if (disabled) return;
    const timer = window.setTimeout(() => {
      if (!mountedRef.current) return;
      void saveSharedIeltsReviews(
        examType,
        setId,
        testId,
        highlightsRef.current,
      );
    }, AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [examType, setId, testId, highlights]);

  return { highlights, setHighlights };
}
