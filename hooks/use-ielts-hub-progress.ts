"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { IeltsHubSkill } from "@/lib/ielts-hub-types";
import type { IeltsHubCard } from "@/lib/ielts-hub-types";
import { getListeningProgressMap } from "@/lib/listening-progress";
import { getReadingProgressMap } from "@/lib/reading-progress";
import { getWritingProgressMap } from "@/lib/writing-progress";
import {
  resolveIeltsHubCardProgress,
  type IeltsHubCardProgress,
} from "@/lib/ielts-hub-card-progress";
import {
  resolveWritingHubCardProgress,
  type WritingHubCardProgress,
} from "@/lib/writing-hub-card-progress";
import { IELTS_HUB_PROGRESS_EVENT } from "@/lib/ielts-hub-progress-events";

const STALE_MS = 2 * 60 * 1000; // only refetch on focus if data is >2 min old

export function useIeltsHubProgress(_skill: IeltsHubSkill) {
  const [ready, setReady] = useState(false);
  const [maps, setMaps] = useState(() => ({
    reading: new Map(),
    listening: new Map(),
    writing: new Map(),
  }));
  const lastFetchAt = useRef(0);

  const refresh = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && now - lastFetchAt.current < STALE_MS) return;
    lastFetchAt.current = now;
    const [reading, listening, writing] = await Promise.all([
      getReadingProgressMap(),
      getListeningProgressMap(),
      getWritingProgressMap(),
    ]);
    setMaps({ reading, listening, writing });
    setReady(true);
  }, []);

  useEffect(() => {
    void refresh(true);
    // On tab-switch/focus: only refetch if data is stale
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh(false);
    };
    // On actual progress save: always force-refresh
    const onProgress = () => void refresh(true);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener(IELTS_HUB_PROGRESS_EVENT, onProgress);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener(IELTS_HUB_PROGRESS_EVENT, onProgress);
    };
  }, [refresh]);

  const getProgress = useCallback(
    (card: IeltsHubCard): IeltsHubCardProgress | null =>
      resolveIeltsHubCardProgress(card, maps),
    [maps],
  );

  const getWritingProgress = useCallback(
    (card: IeltsHubCard): WritingHubCardProgress | null => {
      const ids = card.id.split("|");
      if (ids.length < 3) return null;
      const entry = maps.writing.get(`${ids[1]}:${ids[2]}`);
      return resolveWritingHubCardProgress(card, entry);
    },
    [maps],
  );

  return { ready, getProgress, getWritingProgress };
}
