"use client";

import { useState } from "react";
import {
  PREPLY_RANDOM_TUTOR_TABS_PER_PROFILE,
  PREPLY_TUTOR_PROFILE_POOL,
} from "@/lib/dolphin/constants";
import type { BulkCreateFormValues } from "@/lib/dolphin/types";
import { DOLPHIN_INPUT_CLASS, Field } from "@/components/dolphin/shared/field";

export function FormFields({
  values,
  onChange,
  disabled,
}: {
  values: BulkCreateFormValues;
  onChange: (v: BulkCreateFormValues) => void;
  disabled: boolean;
}) {
  const [proxyvn, setProxyvn] = useState<{
    qty: number;
    days: number;
  }>({
    qty: 2,
    days: 1,
  });
  const [proxyFetchLoading, setProxyFetchLoading] = useState(false);
  const [proxyFetchError, setProxyFetchError] = useState<string | null>(null);

  const set = <K extends keyof BulkCreateFormValues>(
    key: K,
    value: BulkCreateFormValues[K],
  ) => onChange({ ...values, [key]: value });

  async function fetchProxyVn(): Promise<void> {
    setProxyFetchError(null);
    setProxyFetchLoading(true);
    try {
      const res = await fetch("/api/proxyvn/buy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(proxyvn),
      });
      const data = (await res.json().catch(() => ({}))) as
        | { proxies?: string[]; error?: string; message?: string }
        | Record<string, unknown>;
      if (!res.ok) {
        const msg =
          (data as any)?.message ||
          (data as any)?.error ||
          "Failed to fetch proxies.";
        setProxyFetchError(String(msg));
        return;
      }
      const list = Array.isArray((data as any)?.proxies)
        ? ((data as any).proxies as string[]).filter(Boolean)
        : [];
      if (list.length === 0) {
        setProxyFetchError("Proxy.vn returned no proxies.");
        return;
      }
      set("proxiesText", list.join("\n"));
    } catch (e) {
      setProxyFetchError(e instanceof Error ? e.message : "Fetch failed.");
    } finally {
      setProxyFetchLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <Field label="Profile names" htmlFor="dolphin-names">
        <textarea
          id="dolphin-names"
          value={values.profileNamesText}
          onChange={(e) => set("profileNamesText", e.target.value)}
          disabled={disabled}
          rows={3}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          data-1p-ignore="true"
          data-lpignore="true"
          data-form-type="other"
          placeholder="acc_1\nacc_2"
          className={`${DOLPHIN_INPUT_CLASS} font-mono`}
        />
      </Field>

      <Field label="Preply ref links" htmlFor="dolphin-preply-links">
        <textarea
          id="dolphin-preply-links"
          value={values.preplyRefLinksText}
          onChange={(e) => set("preplyRefLinksText", e.target.value)}
          disabled={disabled}
          rows={3}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          data-1p-ignore="true"
          data-lpignore="true"
          data-form-type="other"
          placeholder="https://preply.com/en/..."
          className={`${DOLPHIN_INPUT_CLASS} font-mono`}
        />
      </Field>

      <Field label="Preply tutor search tab" htmlFor="dolphin-after-preply-urls">
        <textarea
          id="dolphin-after-preply-urls"
          value={values.afterPreplyUrlsText}
          onChange={(e) => set("afterPreplyUrlsText", e.target.value)}
          disabled={disabled}
          rows={2}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          data-1p-ignore="true"
          data-lpignore="true"
          data-form-type="other"
          placeholder="https://preply.com/en/online/english-tutors?..."
          className={`${DOLPHIN_INPUT_CLASS} font-mono`}
        />
        <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          Sau khi Preply signup xong, tự động mở thêm{" "}
          <span className="font-semibold">
            {PREPLY_RANDOM_TUTOR_TABS_PER_PROFILE} tutor profile ngẫu nhiên
          </span>{" "}
          (pool {PREPLY_TUTOR_PROFILE_POOL.length} link), không cần chọn.
        </p>
      </Field>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Proxy settings
            </div>
            <label className="flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300">
              <span>Qty</span>
              <input
                type="number"
                min={1}
                max={50}
                value={proxyvn.qty}
                onChange={(e) =>
                  setProxyvn((p) => ({
                    ...p,
                    qty: Number.parseInt(e.target.value, 10) || 1,
                  }))
                }
                disabled={disabled || proxyFetchLoading}
                className={`${DOLPHIN_INPUT_CLASS} w-20 rounded-lg px-2 py-1.5 text-xs`}
              />
            </label>
            <label className="flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300">
              <span>Days</span>
              <input
                type="number"
                min={1}
                max={365}
                value={proxyvn.days}
                onChange={(e) =>
                  setProxyvn((p) => ({
                    ...p,
                    days: Number.parseInt(e.target.value, 10) || 1,
                  }))
                }
                disabled={disabled || proxyFetchLoading}
                className={`${DOLPHIN_INPUT_CLASS} w-20 rounded-lg px-2 py-1.5 text-xs`}
              />
            </label>
          </div>
          <button
            type="button"
            onClick={() => void fetchProxyVn()}
            disabled={disabled || proxyFetchLoading}
            className="rounded-lg bg-zinc-900 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
          >
            {proxyFetchLoading ? "Fetching…" : "Fetch proxies"}
          </button>
        </div>
        {proxyFetchError ? (
          <p className="text-xs text-rose-600 dark:text-rose-400">
            {proxyFetchError}
          </p>
        ) : null}
      </div>

      <Field label="Proxy list" htmlFor="dolphin-proxies">
        <textarea
          id="dolphin-proxies"
          value={values.proxiesText}
          onChange={(e) => set("proxiesText", e.target.value)}
          disabled={disabled}
          rows={2}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          data-1p-ignore="true"
          data-lpignore="true"
          data-form-type="other"
          placeholder="http://host:port:user:pass"
          className={`${DOLPHIN_INPUT_CLASS} font-mono`}
        />
      </Field>

      <Field label="Notes" htmlFor="dolphin-notes">
        <textarea
          id="dolphin-notes"
          value={values.notesText}
          onChange={(e) => set("notesText", e.target.value)}
          disabled={disabled}
          rows={3}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          data-1p-ignore="true"
          data-lpignore="true"
          data-form-type="other"
          placeholder="username|password|recovery|2fa"
          className={`${DOLPHIN_INPUT_CLASS} font-mono`}
        />
      </Field>
    </div>
  );
}
