"use client";

import { useState } from "react";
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
      const data: unknown = await res.json().catch(() => ({}));
      if (!res.ok) {
        const rec = typeof data === "object" && data !== null ? data as Record<string, unknown> : {};
        const msg =
          (typeof rec.message === "string" && rec.message) ||
          (typeof rec.error === "string" && rec.error) ||
          "Failed to fetch proxies.";
        setProxyFetchError(String(msg));
        return;
      }
      const rec = typeof data === "object" && data !== null ? data as Record<string, unknown> : {};
      const rawProxies = rec.proxies;
      const list = Array.isArray(rawProxies)
        ? rawProxies.filter((p): p is string => typeof p === "string" && p.length > 0)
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

      <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-700 dark:bg-zinc-900/40">
        <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          Fingerprint
        </div>
        <p className="mt-2 text-sm text-zinc-800 dark:text-zinc-200">
          Each new profile is created with a{" "}
          <span className="font-medium">random</span> OS (Windows / macOS /
          Linux), Chrome minor version, CPU/RAM, Canvas &amp; WebGL noise, Do
          Not Track, and Dolphin fingerprint API values. You only need matching
          names and proxies; nothing to pick here.
        </p>
      </div>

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
