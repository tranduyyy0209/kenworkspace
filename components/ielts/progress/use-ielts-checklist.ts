"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { authFetch, useAuth } from "@/lib/auth-context";
import { cellKey, type ChecklistEntry, type ChecklistSkill } from "@/lib/ielts-checklist/model";
import { markDailyTask } from "@/components/daily-tasks/daily-tasks-auto-detect";

/** Ticking a part done here completes that skill's IELTS daily task for today. */
const DAILY_TASK_FOR_SKILL: Record<ChecklistSkill, string> = {
  reading: "ielts_reading_passage",
  listening: "ielts_listening_part",
  writing: "ielts_watch",
  speaking: "ielts_speaking_practice",
};

export type ChecklistLoadState = "loading" | "ready" | "missing_table" | "signed_out" | "error";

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
    setState((s) => (s === "ready" ? s : "loading"));
    try {
      const res = await authFetch("/api/ielts-checklist");
      const data = (await res.json().catch(() => ({}))) as {
        entries?: ChecklistEntry[];
        code?: string;
      };
      if (!res.ok) {
        setState(data.code === "missing_table" ? "missing_table" : "error");
        return;
      }
      setEntries(data.entries ?? []);
      setState("ready");
    } catch {
      setState("error");
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setState("signed_out");
      return;
    }
    void reload();
  }, [authLoading, user, reload]);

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
