"use client";

import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { BankCardTable } from "@/components/dolphin/bank-card-table";
import { authFetch } from "@/lib/auth-context";

export function BankCardPoolTrigger() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState<number | null>(null);

  const refreshCount = useCallback(async () => {
    try {
      const res = await authFetch("/api/dolphin/card-pool", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as
        | { cards?: unknown[]; count?: number }
        | null;
      if (!res.ok) {
        setCount(0);
        return;
      }
      const n = Array.isArray(data?.cards)
        ? data.cards.length
        : typeof data?.count === "number"
          ? data.count
          : 0;
      setCount(n);
    } catch {
      setCount(0);
    }
  }, []);

  useEffect(() => {
    void refreshCount();
  }, [refreshCount]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const close = () => {
    setOpen(false);
    void refreshCount();
  };

  return (
    <>
      <div className="border-t border-zinc-200 pt-4 dark:border-zinc-700">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex h-11 items-center rounded-xl border border-zinc-200/90 bg-white px-4 text-sm font-semibold text-zinc-700 shadow-sm transition hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
        >
          {t("bankCardPool")}: {count === null ? "…" : count}
        </button>
      </div>

      {open ? (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={t("bankCardPoolModalTitle")}
          onClick={close}
        >
          <div
            className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 sm:p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {t("bankCardPoolModalTitle")}
              </h2>
              <button
                type="button"
                onClick={close}
                className="rounded-lg p-2 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                aria-label={t("cancel")}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <BankCardTable variant="embedded" onCountChange={setCount} />
          </div>
        </div>
      ) : null}
    </>
  );
}
