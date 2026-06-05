"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import {
  DEFAULT_CHESS_COM_USERNAME,
  syncLatestChessComGamePuzzles,
  type AutoSyncResult,
} from "@/lib/chess/game-puzzle-auto-sync";

export function useAutoSyncGamePuzzles(opts?: {
  enabled?: boolean;
  username?: string;
}) {
  const enabled = opts?.enabled ?? true;
  const username = opts?.username ?? DEFAULT_CHESS_COM_USERNAME;
  const { user, isLoading: authLoading } = useAuth();
  const [syncing, setSyncing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<AutoSyncResult | null>(null);

  useEffect(() => {
    if (!enabled || authLoading || !user) return;

    const controller = new AbortController();
    setSyncing(true);
    setProgress(0);
    setResult(null);

    void syncLatestChessComGamePuzzles({
      username,
      signal: controller.signal,
      onProgress: setProgress,
    })
      .then((out) => setResult(out))
      .catch((e) =>
        setResult({
          status: "error",
          message: e instanceof Error ? e.message : String(e),
        }),
      )
      .finally(() => setSyncing(false));

    return () => controller.abort();
  }, [enabled, username, user, authLoading]);

  return { syncing, progress, result };
}
