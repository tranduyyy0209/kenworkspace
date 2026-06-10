"use client";

import { useEffect, useState } from "react";
import { pickRandomPreplyFallbackLoaiproxy } from "@/lib/dolphin/proxyvn-fallback";
import {
  PROXYVN_DEFAULT_LOAIPROXY,
  type ProxyVnLoaiproxy,
} from "@/lib/dolphin/proxyvn";
import {
  loadSavedProxyLoaiproxy,
  PROXYVN_LOAIPROXY_GROUPS,
  proxyLoaiproxyLabel,
  saveProxyLoaiproxy,
} from "@/lib/dolphin/proxyvn-ui";
import {
  DOLPHIN_DAYS_INPUT_CLASS,
  DOLPHIN_INPUT_CLASS,
  DOLPHIN_SELECT_COMPACT_CLASS,
  DOLPHIN_TOOL_POOL_BTN_CLASS,
  DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS,
} from "@/components/dolphin/shared/field";

function parseProxyDaysInput(raw: string): number {
  const n = Number.parseInt(raw.trim(), 10);
  if (!Number.isInteger(n) || n < 1) return 1;
  return Math.min(n, 365);
}

export function DolphinProxyFetchRow({
  value,
  onChange,
  disabled = false,
  inputId = "dolphin-proxy-line",
  inputClassName = DOLPHIN_INPUT_CLASS,
}: {
  value: string;
  onChange: (line: string) => void;
  disabled?: boolean;
  inputId?: string;
  inputClassName?: string;
}) {
  const [proxyDaysText, setProxyDaysText] = useState("1");
  const [proxyFetchLoading, setProxyFetchLoading] = useState(false);
  const [proxyFetchError, setProxyFetchError] = useState<string | null>(null);
  const [loaiproxy, setLoaiproxy] = useState<ProxyVnLoaiproxy>(
    PROXYVN_DEFAULT_LOAIPROXY,
  );

  useEffect(() => {
    setLoaiproxy(loadSavedProxyLoaiproxy());
  }, []);

  function selectLoaiproxy(next: ProxyVnLoaiproxy): void {
    setLoaiproxy(next);
    saveProxyLoaiproxy(next);
  }

  async function fetchProxies(loaiproxyOverride?: ProxyVnLoaiproxy): Promise<void> {
    setProxyFetchError(null);
    setProxyFetchLoading(true);
    const chosen = loaiproxyOverride ?? loaiproxy;
    const days = parseProxyDaysInput(proxyDaysText);
    try {
      const res = await fetch("/api/proxyvn/buy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          qty: 1,
          days,
          loaiproxy: chosen,
        }),
      });
      const data: unknown = await res.json().catch(() => ({}));
      if (!res.ok) {
        const rec =
          typeof data === "object" && data !== null
            ? (data as Record<string, unknown>)
            : {};
        const msg =
          (typeof rec.message === "string" && rec.message) ||
          (typeof rec.error === "string" && rec.error) ||
          "Failed to fetch proxies.";
        setProxyFetchError(String(msg));
        return;
      }
      const rec =
        typeof data === "object" && data !== null
          ? (data as Record<string, unknown>)
          : {};
      const rawProxies = rec.proxies;
      const list = Array.isArray(rawProxies)
        ? rawProxies.filter(
            (p): p is string => typeof p === "string" && p.length > 0,
          )
        : [];
      if (list.length === 0) {
        setProxyFetchError("Proxy.vn returned no proxies.");
        return;
      }
      onChange(list[0] ?? "");
    } catch (e) {
      setProxyFetchError(e instanceof Error ? e.message : "Fetch failed.");
    } finally {
      setProxyFetchLoading(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-11 shrink-0 items-center text-sm font-semibold text-zinc-600 dark:text-zinc-300">
          Proxy
        </span>
        <select
          value={loaiproxy}
          onChange={(e) =>
            selectLoaiproxy(e.target.value as ProxyVnLoaiproxy)
          }
          disabled={disabled || proxyFetchLoading}
          title="Proxy.vn line type"
          className={DOLPHIN_SELECT_COMPACT_CLASS}
        >
          {PROXYVN_LOAIPROXY_GROUPS.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.types.map((type) => (
                <option key={type} value={type}>
                  {proxyLoaiproxyLabel(type)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <label className="flex h-11 shrink-0 items-center gap-2 text-sm font-medium text-zinc-600 dark:text-zinc-300">
          <span>Days</span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={proxyDaysText}
            onChange={(e) =>
              setProxyDaysText(e.target.value.replace(/\D/g, "").slice(0, 3))
            }
            disabled={disabled || proxyFetchLoading}
            className={DOLPHIN_DAYS_INPUT_CLASS}
          />
        </label>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchProxies()}
            disabled={disabled || proxyFetchLoading}
            className={DOLPHIN_TOOL_POOL_BTN_CLASS}
          >
            {proxyFetchLoading ? "Fetching…" : "Fetch proxy"}
          </button>
          <button
            type="button"
            onClick={() =>
              void fetchProxies(pickRandomPreplyFallbackLoaiproxy())
            }
            disabled={disabled || proxyFetchLoading}
            title="Random FPT, VNPT, or Viettel"
            className={DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS}
          >
            Random ISP
          </button>
        </div>
      </div>
      {proxyFetchError ? (
        <p className="text-xs text-rose-600 dark:text-rose-400">
          {proxyFetchError}
        </p>
      ) : null}

      <input
        id={inputId}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value.trim())}
        disabled={disabled}
        spellCheck={false}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        data-1p-ignore="true"
        data-lpignore="true"
        data-form-type="other"
        placeholder="label|host:port:user:pass"
        className={`${inputClassName} w-full font-mono`}
      />
    </div>
  );
}
