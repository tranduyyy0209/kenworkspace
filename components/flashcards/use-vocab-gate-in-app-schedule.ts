"use client";

import { useCallback, useEffect, useRef } from "react";
import { authFetch, useAuth } from "@/lib/auth-context";
import { useDailyTasks } from "@/components/daily-tasks/daily-tasks-context";
import {
  VOCAB_PRACTICE_COUNTER_KEY,
  VOCAB_PRACTICE_DAILY_TARGET,
} from "@/lib/vocab-practice-daily";
import {
  isVocabGatePopupSnoozed,
  VOCAB_GATE_IN_APP_INTERVAL_MS,
} from "@/lib/vocab-gate-in-app-schedule";

type EnsureResponse = {
  shouldShowPopup?: boolean;
  pending?: boolean;
  dailyComplete?: boolean;
  quietHours?: boolean;
  reminderCount?: number;
  reminderTarget?: number;
};

export function useVocabGateInAppSchedule(opts: {
  open: boolean;
  modalOpen: boolean;
  onShouldOpen: () => void;
}) {
  const { user, isLoading: authLoading } = useAuth();
  const { counters, refresh } = useDailyTasks();
  const onShouldOpenRef = useRef(opts.onShouldOpen);
  onShouldOpenRef.current = opts.onShouldOpen;
  const modalOpenRef = useRef(opts.modalOpen);
  modalOpenRef.current = opts.modalOpen;

  const poll = useCallback(async () => {
    if (authLoading || !user) return;
    const count = counters[VOCAB_PRACTICE_COUNTER_KEY] ?? 0;
    if (count >= VOCAB_PRACTICE_DAILY_TARGET) return;
    if (modalOpenRef.current) return;
    if (isVocabGatePopupSnoozed()) return;

    try {
      const res = await authFetch("/api/push/vocab-gate/ensure");
      if (!res.ok) return;
      const data = (await res.json()) as EnsureResponse;
      if (data.dailyComplete) {
        void refresh();
        return;
      }
      if (data.shouldShowPopup && data.pending) {
        onShouldOpenRef.current();
      }
    } catch {
      /* ignore */
    }
  }, [authLoading, counters, refresh, user]);

  useEffect(() => {
    if (!opts.open || authLoading || !user) return;

    void poll();
    const id = window.setInterval(() => {
      void poll();
    }, VOCAB_GATE_IN_APP_INTERVAL_MS);

    const onVisible = () => {
      if (document.visibilityState === "visible") void poll();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [opts.open, authLoading, user, poll]);

  return { poll };
}
