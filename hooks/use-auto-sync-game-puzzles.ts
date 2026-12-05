"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import {
  DEFAULT_CHESS_COM_USERNAME,
  cancelSync,
  isSyncRunning,
  reanalyzePastedGame,
  syncRecentGamesForTactics,
  subscribeSyncProgress,
  syncNewChessComGamePuzzles,
  type SyncProgress,
  type SyncRunResult,
} from "@/lib/chess/game-puzzle-auto-sync";

/**
 * Syncs new Chess.com games into game puzzles when `syncNow()` is called
 * (manual "Load new games" button). No automatic run on mount.
 * If a run is already in progress (started earlier, then the page was
 * left), the hook picks it up and shows its progress.
 * Unmounting never cancels a run; it only stops listening.
 */
export function useAutoSyncGamePuzzles(opts?: { username?: string }) {
  const username = opts?.username ?? DEFAULT_CHESS_COM_USERNAME;
  const { user } = useAuth();
  const [syncing, setSyncing] = useState(() => isSyncRunning());
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [result, setResult] = useState<SyncRunResult | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const unsubscribe = subscribeSyncProgress((p) => {
      if (!mountedRef.current) return;
      setProgress(p);
      setSyncing(p !== null || isSyncRunning());
    });
    return () => {
      mountedRef.current = false;
      unsubscribe();
    };
  }, []);

  const syncNow = useCallback(() => {
    if (!user) return;
    setSyncing(true);
    setResult(null);
    void syncNewChessComGamePuzzles({ username })
      .then((out) => {
        if (mountedRef.current) setResult(out);
      })
      .finally(() => {
        if (mountedRef.current) setSyncing(isSyncRunning());
      });
  }, [user, username]);

  /** "Analyze last 100 games" (Tactics from my games). */
  const syncRecent = useCallback(() => {
    if (!user) return;
    setSyncing(true);
    setResult(null);
    void syncRecentGamesForTactics({ username })
      .then((out) => {
        if (mountedRef.current) setResult(out);
      })
      .finally(() => {
        if (mountedRef.current) setSyncing(isSyncRunning());
      });
  }, [user, username]);

  /** Manual: re-analyse one pasted Chess.com link or PGN. */
  const reanalyze = useCallback(
    (input: string) => {
      if (!user || !input.trim()) return;
      setSyncing(true);
      setResult(null);
      void reanalyzePastedGame(input, { username })
        .then((out) => {
          if (mountedRef.current) setResult(out);
        })
        .finally(() => {
          if (mountedRef.current) setSyncing(isSyncRunning());
        });
    },
    [user, username],
  );

  return { syncing, progress, result, syncNow, syncRecent, reanalyze, cancel: cancelSync };
}
