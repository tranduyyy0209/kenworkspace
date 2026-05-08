"use client";

import { useState } from "react";
import {
  BROWSER_VERSIONS,
  PLATFORMS,
} from "@/lib/dolphin/constants";
import type {
  BulkCreateFormValues,
  DolphinBrowserVersion,
  DolphinPlatform,
} from "@/lib/dolphin/types";
import { Checkbox } from "@/components/dolphin/shared/checkbox";
import { DOLPHIN_INPUT_CLASS, Field } from "@/components/dolphin/shared/field";

/** Toggle to true to expose name-prefix/index/platform/version/tag/auto-fingerprint controls. */
const SHOW_ADVANCED_FIELDS = false;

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
    <div className="space-y-4">
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-700 dark:bg-zinc-900/40">
        <Checkbox
          label="Use existing profile IDs (skip create; open+login only)"
          checked={values.useExistingProfiles}
          onChange={(v) => set("useExistingProfiles", v)}
          disabled={disabled}
        />
        <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
          When enabled, paste Dolphin <span className="font-mono">profileId</span>s
          in “Profile names”. Proxy list is ignored.
        </p>
      </div>
      {SHOW_ADVANCED_FIELDS ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name prefix" htmlFor="dolphin-prefix">
            <input
              id="dolphin-prefix"
              type="text"
              value={values.namePrefix}
              onChange={(e) => set("namePrefix", e.target.value)}
              disabled={disabled}
              className={DOLPHIN_INPUT_CLASS}
            />
          </Field>
          <Field label="Start index" htmlFor="dolphin-start">
            <input
              id="dolphin-start"
              type="number"
              min={0}
              value={values.startIndex}
              onChange={(e) =>
                set("startIndex", Number.parseInt(e.target.value, 10) || 0)
              }
              disabled={disabled}
              className={DOLPHIN_INPUT_CLASS}
            />
          </Field>
          <Field label="Platform" htmlFor="dolphin-platform">
            <select
              id="dolphin-platform"
              value={values.platform}
              onChange={(e) =>
                set("platform", e.target.value as DolphinPlatform)
              }
              disabled={disabled}
              className={DOLPHIN_INPUT_CLASS}
            >
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Browser version" htmlFor="dolphin-version">
            <select
              id="dolphin-version"
              value={values.browserVersion}
              onChange={(e) =>
                set(
                  "browserVersion",
                  e.target.value as DolphinBrowserVersion,
                )
              }
              disabled={disabled}
              className={DOLPHIN_INPUT_CLASS}
            >
              {BROWSER_VERSIONS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Tag (optional)"
            htmlFor="dolphin-tag"
            className="sm:col-span-2"
          >
            <input
              id="dolphin-tag"
              type="text"
              value={values.tag}
              onChange={(e) => set("tag", e.target.value)}
              disabled={disabled}
              className={DOLPHIN_INPUT_CLASS}
            />
          </Field>
          <div className="sm:col-span-2">
            <Checkbox
              label="Auto-generate fingerprint (useragent + WebGL)"
              checked={values.autoFingerprint}
              onChange={(v) => set("autoFingerprint", v)}
              disabled={disabled}
            />
          </div>
        </div>
      ) : null}

      <Field label="Profile names" htmlFor="dolphin-names">
        <textarea
          id="dolphin-names"
          value={values.profileNamesText}
          onChange={(e) => set("profileNamesText", e.target.value)}
          disabled={disabled}
          rows={6}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          data-1p-ignore="true"
          data-lpignore="true"
          data-form-type="other"
          placeholder={
            values.useExistingProfiles ? "0b8f...-uuid\n1a2b...-uuid" : "acc_1\nacc_2"
          }
          className={`${DOLPHIN_INPUT_CLASS} font-mono`}
        />
      </Field>

      {!values.useExistingProfiles ? (
        <Field label="Proxy list" htmlFor="dolphin-proxies">
          <div className="mb-2 flex flex-wrap items-end gap-2">
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Qty
                </label>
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
                  className={DOLPHIN_INPUT_CLASS}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Days
                </label>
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
                  className={DOLPHIN_INPUT_CLASS}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => void fetchProxyVn()}
              disabled={disabled || proxyFetchLoading}
              className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-60"
            >
              {proxyFetchLoading ? "Fetching..." : `Fetch ${proxyvn.qty} proxies`}
            </button>
          </div>
          {proxyFetchError ? (
            <p className="mb-2 text-xs text-red-600 dark:text-red-400">
              {proxyFetchError}
            </p>
          ) : null}
          <textarea
            id="dolphin-proxies"
            value={values.proxiesText}
            onChange={(e) => set("proxiesText", e.target.value)}
            disabled={disabled}
            rows={8}
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            data-1p-ignore="true"
            data-lpignore="true"
            data-form-type="other"
            placeholder="http://160.22.174.193:27524:frfKgL:AeGtNW"
            className={`${DOLPHIN_INPUT_CLASS} font-mono`}
          />
        </Field>
      ) : null}

      <Field label="Preply ref links (optional, 1 per profile line)" htmlFor="dolphin-preply-links">
        <textarea
          id="dolphin-preply-links"
          value={values.preplyRefLinksText}
          onChange={(e) => set("preplyRefLinksText", e.target.value)}
          disabled={disabled}
          rows={6}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          data-1p-ignore="true"
          data-lpignore="true"
          data-form-type="other"
          placeholder="https://preply.com/en/...\nhttps://preply.com/en/..."
          className={`${DOLPHIN_INPUT_CLASS} font-mono`}
        />
        <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-400">
          When set (same count as profiles): after Google login, automation opens a{" "}
          <span className="font-medium text-zinc-800 dark:text-zinc-200">
            second tab
          </span>
          — ref → Log in → Sign up as a student → form. Notes optional 5th field for
          display name; otherwise the server picks a random name.
        </p>
      </Field>

      <Field label="Notes (optional)" htmlFor="dolphin-notes">
        <textarea
          id="dolphin-notes"
          value={values.notesText}
          onChange={(e) => set("notesText", e.target.value)}
          disabled={disabled}
          rows={8}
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
