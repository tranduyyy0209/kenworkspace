"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Link, Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import { useI18n } from "@/components/i18n-provider";
import { authFetch } from "@/lib/auth-context";
import {
  readCachedDolphinWsEndpoint,
  writeCachedDolphinWsEndpoint,
} from "@/lib/dolphin/dolphin-ws-session-cache";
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
import {
  formatDatetimeLocalValue,
  formatDatetimeLocalValueExact,
  roundTo30MinuteBoundary,
  parseDatetimeLocalInput,
} from "@/lib/dolphin/pretrial-send-schedule";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import { parsePreplyRefLinkList } from "@/lib/dolphin/parsers";
import type { BulkCreateFormValues } from "@/lib/dolphin/types";
import {
  DOLPHIN_INPUT_CLASS,
  DOLPHIN_SELECT_COMPACT_CLASS,
  Field,
} from "@/components/dolphin/shared/field";

function formatCardLine(values: Pick<BulkCreateFormValues, "cardNumber" | "cardExpiryDate" | "cardCvv">): string {
  const { cardNumber, cardExpiryDate, cardCvv } = values;
  if (!cardNumber && !cardExpiryDate && !cardCvv) return "";
  return `${cardNumber}|${cardExpiryDate}|${cardCvv}`;
}

function parseCardLine(line: string): Pick<BulkCreateFormValues, "cardNumber" | "cardExpiryDate" | "cardCvv"> {
  const parts = line.split("|").map((s) => s.trim());
  return {
    cardNumber: parts[0] ?? "",
    cardExpiryDate: parts[1] ?? "",
    cardCvv: parts[2] ?? "",
  };
}

function isCompleteCardLine(values: Pick<BulkCreateFormValues, "cardNumber" | "cardExpiryDate" | "cardCvv">): boolean {
  return Boolean(
    values.cardNumber.trim() &&
      values.cardExpiryDate.trim() &&
      values.cardCvv.trim(),
  );
}

function firstNonEmptyLine(text: string): string {
  return text.split(/\r?\n/).map((s) => s.trim()).find(Boolean) ?? "";
}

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
  onSubjectChange,
  dolphinProfiles,
}: {
  values: BulkCreateFormValues;
  onChange: (v: BulkCreateFormValues) => void;
  disabled: boolean;
  onSubjectChange?: (subject: string | undefined) => void;
  dolphinProfiles?: DolphinProfileOption[] | null;
}) {
  const { t } = useI18n();
  const [proxyDays, setProxyDays] = useState(1);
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
  const [notesMailPoolMsg, setNotesMailPoolMsg] = useState<string | null>(null);

  const [cardPoolCount, setCardPoolCount] = useState<number | null>(null);
  const [cardPoolMsg, setCardPoolMsg] = useState<string | null>(null);

  // Preply ref link — fetched automatically when "Create N profiles" is clicked (not here)
  const [farmProfiles, setFarmProfiles] = useState<DolphinProfileOption[] | null>(null);
  const [farmProfilesLoading, setFarmProfilesLoading] = useState(false);
  // selectedFarmId lives in values so it survives re-renders and page reloads
  const selectedFarmId = values.selectedFarmProfileId;
  const refLinkReady = useMemo(() => {
    const { parsed, errors } = parsePreplyRefLinkList(values.preplyRefLinksText);
    return parsed.length > 0 && errors.length === 0;
  }, [values.preplyRefLinksText]);
  const [farmRefLoading, setFarmRefLoading] = useState(false);
  const [farmRefError, setFarmRefError] = useState<string | null>(null);
  const farmRefAbortRef = useRef<AbortController | null>(null);

  // Derived Buff info from selected Farm
  const derivedBuffName = useMemo(() => {
    if (!selectedFarmId || !farmProfiles) return null;
    const farm = farmProfiles.find((p) => p.profileId === selectedFarmId);
    return farm ? farm.profileName.replace(/^Farm/i, "Buff") : null;
  }, [selectedFarmId, farmProfiles]);

  const derivedBuffProfile = useMemo(() => {
    if (!derivedBuffName || !dolphinProfiles) return null;
    return dolphinProfiles.find(
      (p) => p.profileName.toLowerCase() === derivedBuffName.toLowerCase(),
    ) ?? null;
  }, [derivedBuffName, dolphinProfiles]);

  // Sync studentProfileId when dolphinProfiles loads after Farm was already selected
  useEffect(() => {
    if (!derivedBuffProfile) return;
    if (derivedBuffProfile.profileId === values.studentProfileId) return;
    onChange({ ...values, studentProfileId: derivedBuffProfile.profileId });
  // Only run when derived profile changes, not on every values change
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [derivedBuffProfile]);

  useEffect(() => {
    if (!values.proxiesText.includes("\n")) return;
    const single = firstNonEmptyLine(values.proxiesText);
    if (single !== values.proxiesText) {
      onChange({ ...values, proxiesText: single });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values.proxiesText]);

  const loadFarmProfiles = useCallback(async () => {
    setFarmProfilesLoading(true);
    try {
      const res = await authFetch("/api/dolphin/list-profiles");
      const json = (await res.json().catch(() => null)) as
        | { ok: true; profiles: DolphinProfileOption[] }
        | { ok: false; reason: string }
        | null;
      if (res.ok && json?.ok) {
        setFarmProfiles(json.profiles.filter((p) => /^farm/i.test(p.profileName)));
      }
    } catch { /* ignore */ } finally {
      setFarmProfilesLoading(false);
    }
  }, []);

  useEffect(() => { void loadFarmProfiles(); }, [loadFarmProfiles]);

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

  useEffect(() => {
    let cancelled = false;
    setCardPoolCount(null);
    void authFetch("/api/dolphin/card-pool", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json().catch(() => null)) as { count?: number } | null;
      })
      .then((data) => {
        if (cancelled) return;
        setCardPoolCount(typeof data?.count === "number" ? data.count : 0);
      })
      .catch(() => { if (!cancelled) setCardPoolCount(0); });
    return () => { cancelled = true; };
  }, []);

  const addCardPool = useCallback(() => {
    const line = formatCardLine(values).trim();
    if (!isCompleteCardLine(values)) {
      setCardPoolMsg("Paste card line first (number|MM/YY|cvv).");
      return;
    }
    void authFetch("/api/dolphin/card-pool", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lines: [line] }),
      cache: "no-store",
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | { added?: number; count?: number; error?: string }
          | null;
        if (!res.ok) {
          setCardPoolMsg(data?.error ?? "Failed to add to pool.");
          window.setTimeout(() => setCardPoolMsg(null), 2000);
          return;
        }
        onChange({ ...values, cardNumber: "", cardExpiryDate: "", cardCvv: "" });
        const added = typeof data?.added === "number" ? data.added : 1;
        setCardPoolMsg(`Added ${added}.`);
        if (typeof data?.count === "number") setCardPoolCount(data.count);
        window.setTimeout(() => setCardPoolMsg(null), 1600);
      })
      .catch(() => {
        setCardPoolMsg("Failed to add to pool.");
        window.setTimeout(() => setCardPoolMsg(null), 2000);
      });
  }, [values, onChange]);

  const getRandomCard = useCallback(() => {
    setCardPoolMsg(null);
    void authFetch("/api/dolphin/card-pool/draw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
      cache: "no-store",
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | { line?: string | null; count?: number; error?: string }
          | null;
        if (!res.ok) {
          setCardPoolMsg(data?.error ?? "Failed to draw.");
          window.setTimeout(() => setCardPoolMsg(null), 2000);
          return;
        }
        const line = typeof data?.line === "string" ? data.line : null;
        if (!line) {
          setCardPoolCount(0);
          setCardPoolMsg("Pool is empty.");
          window.setTimeout(() => setCardPoolMsg(null), 1600);
          return;
        }
        // Parse: card_number|expiry_date|cvv
        const parts = line.split("|").map((s) => s.trim());
        onChange({
          ...values,
          cardNumber: parts[0] ?? "",
          cardExpiryDate: parts[1] ?? "",
          cardCvv: parts[2] ?? "",
        });
        if (typeof data?.count === "number") setCardPoolCount(data.count);
        setCardPoolMsg("Filled (removed from pool).");
        window.setTimeout(() => setCardPoolMsg(null), 1600);
      })
      .catch(() => {
        setCardPoolMsg("Failed to draw.");
        window.setTimeout(() => setCardPoolMsg(null), 2000);
      });
  }, [values, onChange]);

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

  const countNonEmptyLines = useCallback((raw: string): number => {
    return raw
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean).length;
  }, []);

  const autoFetchFarmReferralLink = useCallback(
    async (farmId: string): Promise<void> => {
      if (disabled) return;
      const id = farmId.trim();
      if (!id) return;

      if (farmRefAbortRef.current) {
        farmRefAbortRef.current.abort();
      }
      const ac = new AbortController();
      farmRefAbortRef.current = ac;

      setFarmRefLoading(true);
      setFarmRefError(null);

      try {
        const knownWs = readCachedDolphinWsEndpoint(id);
        const res = await authFetch("/api/dolphin/preply-referral-link", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            profileId: id,
            ...(knownWs ? { knownWsEndpoint: knownWs } : {}),
          }),
          signal: ac.signal,
        });
        const json = (await res.json().catch(() => null)) as
          | { ok: true; referralLink: string; wsEndpoint?: string }
          | { ok: false; reason: string }
          | null;
        if (!res.ok || !json?.ok || !json.referralLink?.trim()) {
          const reason =
            json && "reason" in json ? String(json.reason) : "Failed to get link.";
          toast.error(reason);
          setFarmRefError(reason);
          return;
        }
        if (json.wsEndpoint) writeCachedDolphinWsEndpoint(id, json.wsEndpoint);

        const link = json.referralLink.trim();
        const n = Math.max(1, countNonEmptyLines(values.profileNamesText));
        const lines = Array.from({ length: n }, () => link).join("\n");
        set("preplyRefLinksText", lines);
        setFarmRefError(null);
      } catch (e) {
        if (ac.signal.aborted) return;
        const msg = e instanceof Error ? e.message : "Fetch ref link failed.";
        toast.error(msg);
        setFarmRefError(msg);
      } finally {
        if (farmRefAbortRef.current === ac) {
          farmRefAbortRef.current = null;
        }
        setFarmRefLoading(false);
      }
    },
    [disabled, values.profileNamesText, countNonEmptyLines, set],
  );

  const fetchFarmReferralLink = useCallback(() => {
    if (!selectedFarmId?.trim()) return;
    void autoFetchFarmReferralLink(selectedFarmId);
  }, [autoFetchFarmReferralLink, selectedFarmId]);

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
    const incoming = normalizeLines(values.notesText);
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
        set("notesText", "");
        const added = typeof data?.added === "number" ? data.added : incoming.length;
        setNotesMailPoolMsg(`Added ${added}.`);
        if (typeof data?.count === "number") setNotesMailPoolCount(data.count);
        window.setTimeout(() => setNotesMailPoolMsg(null), 1600);
      })
      .catch(() => {
        setNotesMailPoolMsg("Failed to add to pool.");
        window.setTimeout(() => setNotesMailPoolMsg(null), 2000);
      });
  }, [values.notesText, values.notesMailProvider]);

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
          qty: 1,
          days: proxyDays,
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
      set("proxiesText", list[0] ?? "");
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
      const picked = sorted.find((t) => t.profileId === values.selectedTutorProfileId);
      onSubjectChange?.(picked?.subject);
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
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-start">
        <Field label="Tutor (optional)" htmlFor="dolphin-bulk-tutor">
          <select
            id="dolphin-bulk-tutor"
            value={values.selectedTutorProfileId}
            onChange={(e) => {
              set("selectedTutorProfileId", e.target.value);
              const picked = tutorOptions.find((t) => t.profileId === e.target.value);
              onSubjectChange?.(picked?.subject);
            }}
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

        <Field label="Farm profile">
          <div className="flex items-center gap-2">
            <select
              value={selectedFarmId}
              onChange={(e) => {
                const id = e.target.value;
                if (farmRefAbortRef.current) {
                  farmRefAbortRef.current.abort();
                  farmRefAbortRef.current = null;
                }
                setFarmRefLoading(false);
                setFarmRefError(null);
                if (id) {
                  const profile = (farmProfiles ?? []).find((p) => p.profileId === id);
                  if (profile) {
                    const buffName = profile.profileName.replace(/^Farm/i, "Buff");
                    const buffProfile = (dolphinProfiles ?? []).find(
                      (p) => p.profileName.toLowerCase() === buffName.toLowerCase(),
                    );
                    onChange({
                      ...values,
                      selectedFarmProfileId: id,
                      profileNamesText: buffName,
                      studentProfileId: buffProfile?.profileId ?? "",
                      preplyRefLinksText: "",
                    });
                  } else {
                    onChange({ ...values, selectedFarmProfileId: id, preplyRefLinksText: "" });
                  }
                } else {
                  onChange({
                    ...values,
                    selectedFarmProfileId: "",
                    profileNamesText: "",
                    studentProfileId: "",
                    preplyRefLinksText: "",
                  });
                }
              }}
              disabled={disabled || farmProfilesLoading}
              className={`${DOLPHIN_INPUT_CLASS} min-w-0 flex-1`}
            >
              <option value="">
                {farmProfilesLoading ? "Loading…" : farmProfiles?.length === 0 ? "No Farm profiles" : "— Farm profile —"}
              </option>
              {(farmProfiles ?? []).map((p) => (
                <option key={p.profileId} value={p.profileId}>{p.profileName}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={fetchFarmReferralLink}
              disabled={disabled || !selectedFarmId || farmRefLoading || farmProfilesLoading}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-semibold text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              {farmRefLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Link className="h-4 w-4" />
              )}
              {farmRefLoading ? t("dolphinBulkGettingLink") : t("dolphinBulkGetLink")}
            </button>
            {refLinkReady && !farmRefLoading ? (
              <span
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:ring-emerald-800/50"
                title={t("dolphinBulkRefLinkReady")}
                aria-label={t("dolphinBulkRefLinkReady")}
              >
                <Check className="h-4 w-4" strokeWidth={2.5} aria-hidden />
              </span>
            ) : null}
          </div>
          {farmRefError ? (
            <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">{farmRefError}</p>
          ) : selectedFarmId && !refLinkReady && !farmRefLoading ? (
            <p className="mt-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
              {t("dolphinBulkFarmGetLinkHint")}
            </p>
          ) : null}
        </Field>

        <Field label={t("dolphinBulkRefLinkLabel")}>
          <textarea
            value={values.preplyRefLinksText}
            onChange={(e) => {
              setFarmRefError(null);
              set("preplyRefLinksText", e.target.value);
            }}
            disabled={disabled}
            rows={2}
            placeholder={t("dolphinBulkRefLinkPlaceholder")}
            className={`${DOLPHIN_INPUT_CLASS} font-mono text-xs`}
          />
          <p className="mt-1 text-[10px] text-zinc-500 dark:text-zinc-400">
            {t("dolphinBulkRefLinkHint")}
          </p>
        </Field>
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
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
          <label className="flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300">
            <span>Days</span>
            <input
              type="number"
              min={1}
              max={365}
              value={proxyDays}
              onChange={(e) =>
                setProxyDays(Number.parseInt(e.target.value, 10) || 1)
              }
              disabled={disabled || proxyFetchLoading}
              className={`${DOLPHIN_INPUT_CLASS} w-16 rounded-lg px-2 py-1 text-xs`}
            />
          </label>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void fetchProxies()}
              disabled={disabled || proxyFetchLoading}
              className="rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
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
              className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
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

        <input
          id="dolphin-proxies"
          type="text"
          value={firstNonEmptyLine(values.proxiesText)}
          onChange={(e) => set("proxiesText", firstNonEmptyLine(e.target.value))}
          disabled={disabled}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          data-1p-ignore="true"
          data-lpignore="true"
          data-form-type="other"
          placeholder="label|host:port:user:pass"
          className={`${DOLPHIN_INPUT_CLASS} w-full font-mono`}
        />
        </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="dolphin-notes-mail-provider"
              className="shrink-0 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
            >
              Mail
            </label>
            <span className="text-xs text-zinc-400 dark:text-zinc-500">
              Pool: {poolCountLabel}
            </span>
          </div>
          <div className="flex min-h-8 flex-nowrap items-center gap-1 overflow-x-auto">
            <select
              id="dolphin-notes-mail-provider"
              value={values.notesMailProvider}
              onChange={(e) =>
                set("notesMailProvider", e.target.value === "hotmail" ? "hotmail" : "gmail")
              }
              disabled={disabled}
              className={`${DOLPHIN_SELECT_COMPACT_CLASS} max-w-[6.75rem]`}
            >
              <option value="gmail">Gmail</option>
              <option value="hotmail">Hotmail</option>
            </select>
            <button
              type="button"
              onClick={addNotesMailPool}
              disabled={disabled}
              title="Add pasted lines into the pool"
              className="shrink-0 rounded-lg bg-zinc-900 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              Add
            </button>
            <button
              type="button"
              onClick={getRandomNotesMail}
              disabled={disabled || (notesMailPoolCount ?? 0) === 0}
              title="Pick 1 random, append to Notes, remove from pool"
              className="shrink-0 rounded-lg border border-zinc-300 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
            >
              Random
            </button>
          </div>

          <textarea
            id="dolphin-notes"
            value={values.notesText}
            onChange={(e) => set("notesText", e.target.value)}
            disabled={disabled}
            rows={2}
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
                : "email|password|totp_secret"
            }
            className={`${DOLPHIN_INPUT_CLASS} w-full font-mono`}
          />
          {notesMailPoolMsg ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">{notesMailPoolMsg}</p>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Card
            </span>
            <span className="text-xs text-zinc-400 dark:text-zinc-500">
              Pool: {cardPoolCount == null ? "…" : cardPoolCount}
            </span>
          </div>
          <div className="flex min-h-8 flex-nowrap items-center gap-1 overflow-x-auto">
            <button
              type="button"
              onClick={addCardPool}
              disabled={disabled}
              title="Add pasted lines into the card pool"
              className="shrink-0 rounded-lg bg-zinc-900 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              Add
            </button>
            <button
              type="button"
              onClick={getRandomCard}
              disabled={disabled || (cardPoolCount ?? 0) === 0}
              title="Pick 1 random card, fill field, remove from pool"
              className="shrink-0 rounded-lg border border-zinc-300 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
            >
              Random
            </button>
          </div>

          <textarea
            id="dolphin-card"
            value={formatCardLine(values)}
            onChange={(e) => onChange({ ...values, ...parseCardLine(e.target.value) })}
            disabled={disabled}
            rows={2}
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            data-1p-ignore="true"
            data-lpignore="true"
            data-form-type="other"
            placeholder="4242424242424242|12/26|123"
            className={`${DOLPHIN_INPUT_CLASS} w-full font-mono`}
          />

          {cardPoolMsg ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">{cardPoolMsg}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
