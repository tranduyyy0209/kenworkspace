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
  DOLPHIN_TOOL_COMPACT_BTN_PRIMARY_CLASS,
  DOLPHIN_TOOL_COMPACT_BTN_SECONDARY_CLASS,
  DOLPHIN_TOOL_COMPACT_DAYS_CLASS,
  DOLPHIN_TOOL_COMPACT_MONO_CLASS,
  DOLPHIN_TOOL_COMPACT_SELECT_CLASS,
  Field,
} from "@/components/dolphin/shared/field";
import { useI18n } from "@/components/i18n-provider";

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
  inputClassName = DOLPHIN_TOOL_COMPACT_MONO_CLASS,
}: {
  value: string;
  onChange: (line: string) => void;
  disabled?: boolean;
  inputId?: string;
  inputClassName?: string;
}) {
  const { t } = useI18n();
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
      const rawText = await res.text();
      let data: unknown = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = { message: rawText.slice(0, 300) || undefined };
      }
      if (!res.ok) {
        const rec =
          typeof data === "object" && data !== null
            ? (data as Record<string, unknown>)
            : {};
        const msg =
          (typeof rec.message === "string" && rec.message.trim()) ||
          (rec.error === "missing_env"
            ? t("mailLoginProxyMissingEnv")
            : typeof rec.error === "string" && rec.error) ||
          t("mailLoginProxyFetchFailed");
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
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <Field
          label={t("mailLoginProxyCountryLabel")}
          htmlFor={`${inputId}-country`}
          compact
          className="shrink-0"
        >
          <select
            id={`${inputId}-country`}
            value={loaiproxy}
            onChange={(e) =>
              selectLoaiproxy(e.target.value as ProxyVnLoaiproxy)
            }
            disabled={disabled || proxyFetchLoading}
            title="Proxy.vn line type"
            className={DOLPHIN_TOOL_COMPACT_SELECT_CLASS}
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
        </Field>
        <Field
          label={t("mailLoginProxyDaysLabel")}
          htmlFor={`${inputId}-days`}
          compact
          className="w-10 shrink-0"
        >
          <input
            id={`${inputId}-days`}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={proxyDaysText}
            onChange={(e) =>
              setProxyDaysText(e.target.value.replace(/\D/g, "").slice(0, 3))
            }
            disabled={disabled || proxyFetchLoading}
            className={DOLPHIN_TOOL_COMPACT_DAYS_CLASS}
          />
        </Field>
        <button
          type="button"
          onClick={() => void fetchProxies()}
          disabled={disabled || proxyFetchLoading}
          className={DOLPHIN_TOOL_COMPACT_BTN_PRIMARY_CLASS}
        >
          {proxyFetchLoading ? "…" : "Fetch"}
        </button>
        <button
          type="button"
          onClick={() =>
            void fetchProxies(pickRandomPreplyFallbackLoaiproxy())
          }
          disabled={disabled || proxyFetchLoading}
          title="Random FPT, VNPT, or Viettel"
          className={DOLPHIN_TOOL_COMPACT_BTN_SECONDARY_CLASS}
        >
          Random ISP
        </button>
      </div>

      {proxyFetchError ? (
        <p className="text-xs text-rose-600 dark:text-rose-400">
          {proxyFetchError}
        </p>
      ) : null}

      <Field
        label={t("mailLoginProxyLineLabel")}
        htmlFor={inputId}
        compact
      >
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
          placeholder={t("mailLoginProxyLinePlaceholder")}
          className={inputClassName}
        />
      </Field>
    </div>
  );
}
