"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { authFetch } from "@/lib/auth-context";
import {
  formatBulkTutorOptionLabel,
  type BulkTutorQueueEntry,
  uniqueBulkTutorQueueKeys,
} from "@/lib/dolphin/bulk-tutor-rotation";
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
import type { BulkCreateFormValues } from "@/lib/dolphin/types";
import {
  DOLPHIN_INPUT_CLASS,
  DOLPHIN_SELECT_COMPACT_CLASS,
  Field,
} from "@/components/dolphin/shared/field";

function normalizeLines(raw: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const line of raw.split(/\r?\n/)) {
    const v = line.trim();
    if (!v) continue;
    if (seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

export function FormFields({
  values,
  onChange,
  disabled,
}: {
  values: BulkCreateFormValues;
  onChange: (v: BulkCreateFormValues) => void;
  disabled: boolean;
}) {
  const [proxyvn, setProxyvn] = useState({ qty: 1, days: 1 });
  const [proxyFetchLoading, setProxyFetchLoading] = useState(false);
  const [proxyFetchError, setProxyFetchError] = useState<string | null>(null);
  const [loaiproxy, setLoaiproxy] = useState<ProxyVnLoaiproxy>(
    PROXYVN_DEFAULT_LOAIPROXY,
  );
  const [loaiproxyUndo, setLoaiproxyUndo] = useState<ProxyVnLoaiproxy | null>(
    null,
  );
  const proxiesTextUndoRef = useRef<string | null>(null);
  const [canUndoProxyFetch, setCanUndoProxyFetch] = useState(false);

  const [notesMailPoolCount, setNotesMailPoolCount] = useState<number | null>(
    null,
  );
  const [notesMailPoolDraft, setNotesMailPoolDraft] = useState("");
  const [notesMailPoolMsg, setNotesMailPoolMsg] = useState<string | null>(null);

  useEffect(() => {
    setLoaiproxy(loadSavedProxyLoaiproxy());
  }, []);

  useEffect(() => {
    let cancelled = false;
    setNotesMailPoolCount(null);
    void authFetch(`/api/dolphin/notes-mail-pool?provider=${values.notesMailProvider}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json().catch(() => null)) as { count?: number } | null;
      })
      .then((data) => {
        if (cancelled) return;
        setNotesMailPoolCount(
          typeof data?.count === "number" ? data.count : 0,
        );
      })
      .catch(() => {
        if (cancelled) return;
        setNotesMailPoolCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [values.notesMailProvider]);

  function selectLoaiproxy(next: ProxyVnLoaiproxy): void {
    setLoaiproxy((prev) => {
      if (prev !== next) setLoaiproxyUndo(prev);
      return next;
    });
    saveProxyLoaiproxy(next);
  }

  function undoLoaiproxySelection(): void {
    if (loaiproxyUndo == null) return;
    const prev = loaiproxyUndo;
    setLoaiproxy(prev);
    setLoaiproxyUndo(null);
    saveProxyLoaiproxy(prev);
  }

  function undoLastProxyFetch(): void {
    if (proxiesTextUndoRef.current === null) return;
    set("proxiesText", proxiesTextUndoRef.current);
    proxiesTextUndoRef.current = null;
    setCanUndoProxyFetch(false);
  }

  const set = <K extends keyof BulkCreateFormValues>(
    key: K,
    value: BulkCreateFormValues[K],
  ) => onChange({ ...values, [key]: value });

  const appendNotesLine = useCallback(
    (line: string) => {
      const next = values.notesText.trim()
        ? `${values.notesText.replace(/\s+$/g, "")}\n${line}`
        : line;
      set("notesText", next);
    },
    [set, values.notesText],
  );

  const addNotesMailPool = useCallback(() => {
    const incoming = normalizeLines(notesMailPoolDraft);
    if (incoming.length === 0) {
      setNotesMailPoolMsg("Paste some lines first.");
      return;
    }
    void authFetch("/api/dolphin/notes-mail-pool", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: values.notesMailProvider,
        lines: incoming,
      }),
      cache: "no-store",
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | { added?: number; count?: number; error?: string }
          | null;
        if (!res.ok) {
          setNotesMailPoolMsg(data?.error || "Failed to add to pool.");
          window.setTimeout(() => setNotesMailPoolMsg(null), 2000);
          return;
        }
        setNotesMailPoolDraft("");
        const added = typeof data?.added === "number" ? data.added : incoming.length;
        setNotesMailPoolMsg(`Added ${added}.`);
        if (typeof data?.count === "number") setNotesMailPoolCount(data.count);
        window.setTimeout(() => setNotesMailPoolMsg(null), 1600);
      })
      .catch(() => {
        setNotesMailPoolMsg("Failed to add to pool.");
        window.setTimeout(() => setNotesMailPoolMsg(null), 2000);
      });
  }, [notesMailPoolDraft, values.notesMailProvider]);

  const clearNotesMailPool = useCallback(() => {
    void authFetch(`/api/dolphin/notes-mail-pool?provider=${values.notesMailProvider}`, {
      method: "DELETE",
      cache: "no-store",
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | { ok?: boolean; count?: number; error?: string }
          | null;
        if (!res.ok) {
          setNotesMailPoolMsg(data?.error || "Failed to clear pool.");
          window.setTimeout(() => setNotesMailPoolMsg(null), 2000);
          return;
        }
        setNotesMailPoolCount(0);
        setNotesMailPoolMsg("Cleared.");
        window.setTimeout(() => setNotesMailPoolMsg(null), 1600);
      })
      .catch(() => {
        setNotesMailPoolMsg("Failed to clear pool.");
        window.setTimeout(() => setNotesMailPoolMsg(null), 2000);
      });
  }, [values.notesMailProvider]);

  const getRandomNotesMail = useCallback(() => {
    setNotesMailPoolMsg(null);
    void authFetch("/api/dolphin/notes-mail-pool/draw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: values.notesMailProvider }),
      cache: "no-store",
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | { line?: string | null; count?: number; error?: string }
          | null;
        if (!res.ok) {
          setNotesMailPoolMsg(data?.error || "Failed to draw.");
          window.setTimeout(() => setNotesMailPoolMsg(null), 2000);
          return;
        }
        const line = typeof data?.line === "string" ? data.line : null;
        if (!line) {
          setNotesMailPoolCount(0);
          setNotesMailPoolMsg("Pool is empty.");
          window.setTimeout(() => setNotesMailPoolMsg(null), 1600);
          return;
        }
        appendNotesLine(line);
        if (typeof data?.count === "number") setNotesMailPoolCount(data.count);
        setNotesMailPoolMsg("Added 1 to Notes (removed from pool).");
        window.setTimeout(() => setNotesMailPoolMsg(null), 1600);
      })
      .catch(() => {
        setNotesMailPoolMsg("Failed to draw.");
        window.setTimeout(() => setNotesMailPoolMsg(null), 2000);
      });
  }, [appendNotesLine, values.notesMailProvider]);

  const poolCountLabel = useMemo(() => {
    if (notesMailPoolCount == null) return "…";
    return String(notesMailPoolCount);
  }, [notesMailPoolCount]);

  async function fetchProxies(loaiproxyOverride?: ProxyVnLoaiproxy): Promise<void> {
    setProxyFetchError(null);
    setProxyFetchLoading(true);
    proxiesTextUndoRef.current = values.proxiesText;
    setCanUndoProxyFetch(true);
    const chosen = loaiproxyOverride ?? loaiproxy;
    try {
      const res = await fetch("/api/proxyvn/buy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          qty: proxyvn.qty,
          days: proxyvn.days,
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
      const merged = values.proxiesText.trim()
        ? `${values.proxiesText.trim()}\n${list.join("\n")}`
        : list.join("\n");
      set("proxiesText", merged);
    } catch (e) {
      setProxyFetchError(e instanceof Error ? e.message : "Fetch failed.");
    } finally {
      setProxyFetchLoading(false);
    }
  }

  const [tutorOptions, setTutorOptions] = useState<BulkTutorQueueEntry[]>([]);
  const [tutorListLoading, setTutorListLoading] = useState(false);
  const [tutorListError, setTutorListError] = useState<string | null>(null);

  const loadTutorOptions = useCallback(async () => {
    setTutorListError(null);
    setTutorListLoading(true);
    try {
      const res = await authFetch("/api/dolphin/list-tutor-profiles");
      const json = (await res.json().catch(() => null)) as
        | { ok: true; tutors: BulkTutorQueueEntry[] }
        | { ok: false; reason: string }
        | null;
      if (!res.ok || !json?.ok) {
        setTutorOptions([]);
        setTutorListError(
          json && "reason" in json ? json.reason : "Could not load tutors.",
        );
        return;
      }
      const sorted = [...json.tutors].sort((a, b) =>
        formatBulkTutorOptionLabel(a).localeCompare(
          formatBulkTutorOptionLabel(b),
          undefined,
          { sensitivity: "base" },
        ),
      );
      setTutorOptions(sorted);
    } catch (e) {
      setTutorOptions([]);
      setTutorListError(e instanceof Error ? e.message : "Could not load tutors.");
    } finally {
      setTutorListLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTutorOptions();
  }, [loadTutorOptions]);

  const uniqueTutorCount = uniqueBulkTutorQueueKeys(tutorOptions).length;

  return (
    <div className="space-y-5">
      <Field label="Tutor (optional)" htmlFor="dolphin-bulk-tutor">
        <select
          id="dolphin-bulk-tutor"
          value={values.selectedTutorProfileId}
          onChange={(e) => set("selectedTutorProfileId", e.target.value)}
          disabled={disabled || tutorListLoading}
          className={DOLPHIN_INPUT_CLASS}
        >
          <option value="">
            {tutorListLoading
              ? "Loading tutors…"
              : uniqueTutorCount > 0
                ? `Auto rotate (${uniqueTutorCount} tutors)`
                : "Auto rotate"}
          </option>
          {tutorOptions.map((t) => (
            <option key={t.profileId} value={t.profileId}>
              {formatBulkTutorOptionLabel(t)}
            </option>
          ))}
        </select>
        {tutorListError ? (
          <p className="text-xs text-rose-600 dark:text-rose-400">
            {tutorListError}{" "}
            <button
              type="button"
              onClick={() => void loadTutorOptions()}
              disabled={disabled || tutorListLoading}
              className="font-medium underline"
            >
              Retry
            </button>
          </p>
        ) : null}
      </Field>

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
          placeholder={
            "https://preply.com/en/?pref=…&id=…&ep=w1\n" +
            "https://preply.com/en/?pref=…&id=…&ep=w1"
          }
          className={`${DOLPHIN_INPUT_CLASS} font-mono`}
        />
      </Field>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Proxy (1 per account)
            </div>
            <label className="flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300">
              <span>Accounts</span>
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
                title="How many profiles — one random ISP proxy (FPT/VNPT/Viettel) per account"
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
            <label className="flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300">
              <span>Type</span>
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
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchProxies()}
              disabled={disabled || proxyFetchLoading}
              className="rounded-lg bg-zinc-900 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              {proxyFetchLoading ? "Fetching…" : "Fetch proxies"}
            </button>
            <button
              type="button"
              onClick={() =>
                void fetchProxies(pickRandomPreplyFallbackLoaiproxy())
              }
              disabled={disabled || proxyFetchLoading}
              title="Random FPT, VNPT, or Viettel"
              className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              Random ISP
            </button>
          </div>
        </div>
        {loaiproxyUndo != null || canUndoProxyFetch ? (
          <div className="flex flex-wrap items-center gap-2">
            {loaiproxyUndo != null ? (
              <button
                type="button"
                onClick={undoLoaiproxySelection}
                disabled={disabled || proxyFetchLoading}
                className="rounded-lg border border-zinc-300 bg-white px-2 py-1 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
              >
                Undo type → {proxyLoaiproxyLabel(loaiproxyUndo)}
              </button>
            ) : null}
            {canUndoProxyFetch ? (
              <button
                type="button"
                onClick={undoLastProxyFetch}
                disabled={disabled || proxyFetchLoading}
                className="rounded-lg border border-amber-300/80 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900 transition hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-950/70"
              >
                Undo last fetch
              </button>
            ) : null}
          </div>
        ) : null}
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
          rows={4}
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

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="dolphin-notes-mail-provider"
            className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
          >
            Notes mail
          </label>
          <select
            id="dolphin-notes-mail-provider"
            value={values.notesMailProvider}
            onChange={(e) =>
              set(
                "notesMailProvider",
                e.target.value === "hotmail" ? "hotmail" : "gmail",
              )
            }
            disabled={disabled}
            className={DOLPHIN_SELECT_COMPACT_CLASS}
            title="Gmail: Preply → Gmail login. Hotmail/Outlook: Preply → smail1s.com."
          >
            <option value="gmail">Gmail</option>
            <option value="hotmail">Hotmail / Outlook</option>
          </select>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-3 dark:border-zinc-700 dark:bg-zinc-800/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Mail pool ({poolCountLabel})
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={addNotesMailPool}
                disabled={disabled}
                className="rounded-lg bg-zinc-900 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
                title="Add all pasted lines into the pool (dedupe)"
              >
                Add to pool
              </button>
              <button
                type="button"
                onClick={getRandomNotesMail}
                disabled={disabled || (notesMailPoolCount ?? 0) === 0}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                title="Pick 1 random line, append to Notes, and remove it from the pool"
              >
                Get random
              </button>
              <button
                type="button"
                onClick={clearNotesMailPool}
                disabled={disabled || (notesMailPoolCount ?? 0) === 0}
                className="rounded-lg border border-rose-200/80 bg-white px-3 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-900/50 dark:bg-zinc-800 dark:text-rose-200 dark:hover:bg-rose-950/30"
                title="Clear the pool"
              >
                Clear
              </button>
            </div>
          </div>
          <textarea
            value={notesMailPoolDraft}
            onChange={(e) => setNotesMailPoolDraft(e.target.value)}
            disabled={disabled}
            rows={3}
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            data-1p-ignore="true"
            data-lpignore="true"
            data-form-type="other"
            placeholder={
              values.notesMailProvider === "hotmail"
                ? "Paste lines: email|pass|refresh_token|client_id"
                : "Paste lines: email|password|recovery|2fa"
            }
            className={`${DOLPHIN_INPUT_CLASS} mt-2 font-mono`}
          />
          {notesMailPoolMsg ? (
            <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-300">
              {notesMailPoolMsg}
            </p>
          ) : null}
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
            placeholder={
              values.notesMailProvider === "hotmail"
                ? "email|pass|refresh_token|client_id"
                : "email|password|recovery|2fa"
            }
            className={`${DOLPHIN_INPUT_CLASS} font-mono`}
          />
        </Field>
      </div>
    </div>
  );
}
