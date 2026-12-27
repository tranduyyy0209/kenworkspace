"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { authFetch, useAuth } from "@/lib/auth-context";
import { cellKey, type ChecklistEntry, type ChecklistSkill } from "@/lib/ielts-checklist/model";
import { CHECKLIST_ENTRY_EVENT, DAILY_TASK_FOR_SKILL } from "@/lib/ielts-checklist/record-parts";
import { markDailyTask } from "@/components/daily-tasks/daily-tasks-auto-detect";

type ChecklistLoadState = "loading" | "ready" | "missing_table" | "signed_out" | "error";

export type CellInput = {
  setId: string;
  testId: string;
  skill: ChecklistSkill;
  part: number;
  done: boolean;
  correct: number | null;
  band: number | null;
  note: string;
};

export class ChecklistApiError extends Error {
  constructor(public readonly code: string) {
    super(code || "checklist_error");
  }
}

/** Last loaded entries per user, so the table shows at once while fresh data loads. */
const CACHE_PREFIX = "ielts-checklist-v1:";

function readCache(userId: string): ChecklistEntry[] | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + userId);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return Array.isArray(parsed) ? (parsed as ChecklistEntry[]) : null;
  } catch {
    return null;
  }
}

function writeCache(userId: string, entries: ChecklistEntry[]): void {
  try {
    localStorage.setItem(CACHE_PREFIX + userId, JSON.stringify(entries));
  } catch {
    /* storage full or blocked */
  }
}

export function useIeltsChecklist() {
  const { user, isLoading: authLoading } = useAuth();
  const [state, setState] = useState<ChecklistLoadState>("loading");
  const [entries, setEntries] = useState<ChecklistEntry[]>([]);
  const entriesRef = useRef(entries);
  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  const reload = useCallback(async () => {
    if (!user) return;
    const cached = readCache(user.id);
    if (cached) {
      setEntries(cached);
      setState("ready");
    } else {
      setState((s) => (s === "ready" ? s : "loading"));
    }
    try {
      const res = await authFetch("/api/ielts-checklist");
      const data = (await res.json().catch(() => ({}))) as {
        entries?: ChecklistEntry[];
        code?: string;
      };
      if (!res.ok) {
        // A cached table stays up when only the refresh failed.
        if (!cached || data.code === "missing_table") {
          setState(data.code === "missing_table" ? "missing_table" : "error");
        }
        return;
      }
      setEntries(data.entries ?? []);
      setState("ready");
    } catch {
      if (!cached) setState("error");
    }
  }, [user]);

  // Keep the cache in step with every load and save.
  useEffect(() => {
    if (user && state === "ready") writeCache(user.id, entries);
  }, [user, state, entries]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setState("signed_out");
      return;
    }
    void reload();
  }, [authLoading, user, reload]);

  // Parts are ticked by the app when they are finished: in this tab, or in another one.
  useEffect(() => {
    const onEntry = (e: Event) => {
      const saved = (e as CustomEvent<ChecklistEntry>).detail;
      const key = cellKey(saved.setId, saved.testId, saved.skill, saved.part);
      setEntries((prev) => [
        ...prev.filter((x) => cellKey(x.setId, x.testId, x.skill, x.part) !== key),
        saved,
      ]);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void reload();
    };
    window.addEventListener(CHECKLIST_ENTRY_EVENT, onEntry);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener(CHECKLIST_ENTRY_EVENT, onEntry);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reload]);

  const save = useCallback(async (input: CellInput) => {
    const res = await authFetch("/api/ielts-checklist", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => ({}))) as { entry?: ChecklistEntry; code?: string };
    if (!res.ok || !data.entry) throw new ChecklistApiError(data.code ?? "");
    const saved = data.entry;
    const key = cellKey(saved.setId, saved.testId, saved.skill, saved.part);
    // Only a part ticked just now counts (editing the score of an old one does not).
    const wasDone = entriesRef.current.some(
      (e) => e.done && cellKey(e.setId, e.testId, e.skill, e.part) === key,
    );
    if (saved.done && !wasDone && saved.part > 0) markDailyTask(DAILY_TASK_FOR_SKILL[saved.skill]);
    setEntries((prev) => [
      ...prev.filter((e) => cellKey(e.setId, e.testId, e.skill, e.part) !== key),
      saved,
    ]);
    return saved;
  }, []);

  const entryMap = useMemo(() => {
    const map = new Map<string, ChecklistEntry>();
    for (const e of entries) map.set(cellKey(e.setId, e.testId, e.skill, e.part), e);
    return map;
  }, [entries]);

  return { state, reload, save, entryMap };
}
