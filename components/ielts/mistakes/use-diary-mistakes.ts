"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/auth-context";
import type { DiaryMistake } from "@/lib/diary-mistakes/shared";
import { MistakeApiError } from "@/components/ielts/mistakes/mistakes-i18n";

type State = "loading" | "ready" | "failed";
type ListReply = { items: DiaryMistake[]; scanPending: boolean };

/** Diary entries read in one visit (each is one AI call). */
const MAX_SCANS = 3;
/** The page never waits longer than this for the AI. */
const SCAN_TIMEOUT_MS = 28_000;
const JUDGE_TIMEOUT_MS = 27_000;
const SAVE_RETRY_MS = [1_000, 3_000, 8_000];

async function apiFail(res: Response): Promise<never> {
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  throw new MistakeApiError(data.code ?? "", data.error ?? "");
}

async function fetchList(): Promise<ListReply> {
  const res = await authFetch("/api/ielts-mistakes/diary");
  if (!res.ok) await apiFail(res);
  return (await res.json()) as ListReply;
}

/** Reads the diary entries that were missed (page closed right after writing). */
async function catchUp(): Promise<void> {
  const signal = AbortSignal.timeout(SCAN_TIMEOUT_MS);
  for (let i = 0; i < MAX_SCANS; i++) {
    const res = await authFetch("/api/ielts-mistakes/diary/scan", { method: "POST", signal });
    if (!res.ok) return;
    const data = (await res.json()) as { more?: boolean };
    if (!data.more) return;
  }
}

/** The diary mistakes for the Mistake log. `enabled`: once the user is known. */
export function useDiaryMistakes(enabled: boolean) {
  const [state, setState] = useState<State>("loading");
  const [items, setItems] = useState<DiaryMistake[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void (async () => {
      try {
        let data = await fetchList();
        if (cancelled) return;
        setItems(data.items);
        if (data.scanPending) {
          // "Loading" until this is over, so today's share does not change half-way.
          await catchUp().catch(() => undefined);
          if (cancelled) return;
          data = await fetchList();
          if (cancelled) return;
          setItems(data.items);
        }
        setState("ready");
      } catch {
        if (!cancelled) setState("failed");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  /** `answer`: what was typed; an unknown one is accepted from now on. */
  const record = useCallback(async (id: string, correct: boolean, answer?: string) => {
    const send = () =>
      authFetch(`/api/ielts-mistakes/diary/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ correct, ...(correct && answer ? { answer } : {}) }),
        // Still sent when the page is closed right after answering.
        keepalive: true,
      });
    let res = await send().catch(() => null);
    // A lost result means doing the sentence again: try a few times first.
    for (const wait of SAVE_RETRY_MS) {
      if (res && res.status < 500) break;
      await new Promise((r) => setTimeout(r, wait));
      res = await send().catch(() => null);
    }
    if (!res) throw new MistakeApiError("", "network");
    if (!res.ok) await apiFail(res);
    const { item } = (await res.json()) as { item: DiaryMistake };
    setItems((prev) => prev.map((m) => (m.id === id ? item : m)));
  }, []);

  /** Another wording than the known answers: the AI says whether it is right too. */
  const judge = useCallback(async (id: string, answer: string) => {
    const res = await authFetch(`/api/ielts-mistakes/diary/${id}/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answer }),
      signal: AbortSignal.timeout(JUDGE_TIMEOUT_MS),
    });
    if (!res.ok) await apiFail(res);
    return (await res.json()) as { correct: boolean; why: string };
  }, []);

  /** Off the list for good. */
  const dismiss = useCallback(async (id: string) => {
    const res = await authFetch(`/api/ielts-mistakes/diary/${id}`, { method: "DELETE" });
    if (!res.ok) await apiFail(res);
    setItems((prev) => prev.filter((m) => m.id !== id));
  }, []);

  return { state, items, record, judge, dismiss };
}
