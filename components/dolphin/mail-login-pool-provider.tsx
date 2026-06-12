"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { authFetch } from "@/lib/auth-context";
import type { NotesMailProvider } from "@/lib/dolphin/types";

type MailLoginPoolContextValue = {
  getPoolCount: (provider: NotesMailProvider) => number | null;
  setPoolCount: (provider: NotesMailProvider, count: number) => void;
  refreshPoolCount: (provider: NotesMailProvider) => Promise<void>;
};

const MailLoginPoolContext = createContext<MailLoginPoolContextValue | null>(
  null,
);

export function MailLoginPoolProvider({ children }: { children: ReactNode }) {
  const [counts, setCounts] = useState<
    Partial<Record<NotesMailProvider, number | null>>
  >({});

  const setPoolCount = useCallback(
    (provider: NotesMailProvider, count: number) => {
      setCounts((prev) => ({ ...prev, [provider]: count }));
    },
    [],
  );

  const getPoolCount = useCallback(
    (provider: NotesMailProvider) => counts[provider] ?? null,
    [counts],
  );

  const refreshPoolCount = useCallback(async (provider: NotesMailProvider) => {
    const res = await authFetch(
      `/api/dolphin/notes-mail-pool?provider=${provider}`,
      { cache: "no-store" },
    );
    const data = (await res.json().catch(() => null)) as
      | { count?: number; error?: string }
      | null;
    if (!res.ok) {
      setCounts((prev) => ({ ...prev, [provider]: null }));
      return;
    }
    setCounts((prev) => ({
      ...prev,
      [provider]: typeof data?.count === "number" ? data.count : 0,
    }));
  }, []);

  const value = useMemo(
    () => ({ getPoolCount, setPoolCount, refreshPoolCount }),
    [getPoolCount, setPoolCount, refreshPoolCount],
  );

  return (
    <MailLoginPoolContext.Provider value={value}>
      {children}
    </MailLoginPoolContext.Provider>
  );
}

export function useMailLoginPool(): MailLoginPoolContextValue {
  const ctx = useContext(MailLoginPoolContext);
  if (!ctx) {
    throw new Error("useMailLoginPool must be used within MailLoginPoolProvider");
  }
  return ctx;
}
