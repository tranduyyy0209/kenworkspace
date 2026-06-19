"use client";

import { useCallback, useEffect, useState } from "react";
import type { IeltsHubCard } from "@/lib/ielts-hub-types";
import type { IeltsHubCardProgress } from "@/lib/ielts-hub-card-progress";
import {
  getSpeakingCamHubMap,
  type SpeakingCamHubEntry,
} from "@/lib/speaking-cam-hub-progress";
import {
  resolveSpeakingCamCardProgress,
  speakingCamProgressKeyFromCard,
} from "@/lib/speaking-hub-card-progress";
import { IELTS_HUB_PROGRESS_EVENT } from "@/lib/ielts-hub-progress-events";

export function useSpeakingHubProgress() {
  const [map, setMap] = useState<Map<string, SpeakingCamHubEntry>>(new Map());

  const refresh = useCallback(async () => {
    const next = await getSpeakingCamHubMap();
    setMap(next);
  }, []);

  useEffect(() => {
    void refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const onProgress = () => void refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(IELTS_HUB_PROGRESS_EVENT, onProgress);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(IELTS_HUB_PROGRESS_EVENT, onProgress);
    };
  }, [refresh]);

  const getProgress = useCallback(
    (card: IeltsHubCard): IeltsHubCardProgress | null => {
      const key = speakingCamProgressKeyFromCard(card);
      if (!key) return null;
      return resolveSpeakingCamCardProgress(card, map.get(key));
    },
    [map],
  );

  return { getProgress, refresh };
}
