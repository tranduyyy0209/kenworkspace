"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/auth-context";
import type { SpeakingMistake } from "@/lib/speaking-mistakes/shared";
import { MistakeApiError } from "@/components/ielts/mistakes/mistakes-i18n";

const BASE = "/api/ielts-mistakes/speaking";

export type SpokenCheck = { heard: string; correct: boolean; why: string };

async function read<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!res.ok) throw new MistakeApiError(data.code ?? "", data.error ?? "");
  return data;
}

/** The Speaking mistakes for the Mistake log. `enabled`: once the user is known. */
export function useSpeakingMistakes(enabled: boolean) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [items, setItems] = useState<SpeakingMistake[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void authFetch(BASE)
      .then((res) => read<{ items: SpeakingMistake[] }>(res))
      .then((data) => {
        if (cancelled) return;
        setItems(data.items);
        setState("ready");
      })
      .catch(() => {
        if (!cancelled) setState("failed");
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const replace = useCallback((item: SpeakingMistake) => {
    setItems((prev) => prev.map((m) => (m.id === item.id ? item : m)));
  }, []);

  /** The recording is heard and checked. `count`: the first try, saved on the server. */
  const say = useCallback(
    async (id: string, clip: { blob: Blob; blobMime: string; fileExt: string }, count: boolean): Promise<SpokenCheck> => {
      const form = new FormData();
      form.append("audio", new File([clip.blob], `say.${clip.fileExt}`, { type: clip.blobMime }));
      form.append("count", count ? "1" : "0");
      const res = await authFetch(`${BASE}/${id}/say`, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(28_000),
      });
      const data = await read<SpokenCheck & { item: SpeakingMistake }>(res);
      if (count) replace(data.item);
      return data;
    },
    [replace],
  );

  /** "I don't know": counted as wrong. */
  const giveUp = useCallback(
    async (id: string) => {
      const res = await authFetch(`${BASE}/${id}`, { method: "PATCH", keepalive: true });
      replace((await read<{ item: SpeakingMistake }>(res)).item);
    },
    [replace],
  );

  /** Off the list for good. */
  const dismiss = useCallback(async (id: string) => {
    await read(await authFetch(`${BASE}/${id}`, { method: "DELETE" }));
    setItems((prev) => prev.filter((m) => m.id !== id));
  }, []);

  return { state, items, say, giveUp, dismiss };
}
