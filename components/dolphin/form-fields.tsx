"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { authFetch } from "@/lib/auth-context";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import {
  formatBulkTutorOptionLabel,
  type BulkTutorQueueEntry,
  uniqueBulkTutorQueueKeys,
} from "@/lib/dolphin/bulk-tutor-rotation";
import type { BulkCreateFormValues } from "@/lib/dolphin/types";
import {
  Field,
  DOLPHIN_TOOL_GROW_MONO_CLASS,
  DOLPHIN_TOOL_POOL_BTN_CLASS,
  DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS,
  DOLPHIN_TOOL_ROW_CLASS,
  DOLPHIN_TOOL_SELECT_CLASS,
  DOLPHIN_TOOL_SELECT_ROW_CLASS,
  DOLPHIN_TOOL_STACK_CLASS,
} from "@/components/dolphin/shared/field";

function formatCardLine(
  values: Pick<BulkCreateFormValues, "cardNumber" | "cardExpiryDate" | "cardCvv">,
): string {
  const { cardNumber, cardExpiryDate, cardCvv } = values;
  if (!cardNumber && !cardExpiryDate && !cardCvv) return "";
  return `${cardNumber}|${cardExpiryDate}|${cardCvv}`;
}

function parseCardLine(
  line: string,
): Pick<BulkCreateFormValues, "cardNumber" | "cardExpiryDate" | "cardCvv"> {
  const parts = line.split("|").map((s) => s.trim());
  return {
    cardNumber: parts[0] ?? "",
    cardExpiryDate: parts[1] ?? "",
    cardCvv: parts[2] ?? "",
  };
}

function isCompleteCardLine(
  values: Pick<BulkCreateFormValues, "cardNumber" | "cardExpiryDate" | "cardCvv">,
): boolean {
  return Boolean(
    values.cardNumber.trim() &&
      values.cardExpiryDate.trim() &&
      values.cardCvv.trim(),
  );
}

export type BookLesson1FormStep = "payment" | "tutor" | "all";

export function FormFields({
  values,
  onChange,
  disabled,
  onSubjectChange,
  dolphinProfiles,
  profilesLoading = false,
  profilesError = null,
  onRetryProfiles,
  step = "all",
}: {
  values: BulkCreateFormValues;
  onChange: (v: BulkCreateFormValues) => void;
  disabled: boolean;
  onSubjectChange?: (subject: string | undefined) => void;
  dolphinProfiles?: DolphinProfileOption[] | null;
  profilesLoading?: boolean;
  profilesError?: string | null;
  onRetryProfiles?: () => void;
  /** Book lesson 1 wizard: payment (profile+card), tutor, or all (legacy bulk form). */
  step?: BookLesson1FormStep;
}) {
  const { t } = useI18n();
  const [cardPoolCount, setCardPoolCount] = useState<number | null>(null);
  const [cardPoolLines, setCardPoolLines] = useState<string[]>([]);
  const [cardPoolMsg, setCardPoolMsg] = useState<string | null>(null);
  const [savedCardMsg, setSavedCardMsg] = useState<string | null>(null);
  const [savedProfileCards, setSavedProfileCards] = useState<
    Array<{
      profileId: string;
      profileName: string | null;
      cardLine: string;
    }>
  >([]);
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const allProfiles = useMemo(() => {
    return [...(dolphinProfiles ?? [])].sort((a, b) =>
      a.profileName.localeCompare(b.profileName, undefined, {
        sensitivity: "base",
      }),
    );
  }, [dolphinProfiles]);

  const refreshCardPool = useCallback(() => {
    setCardPoolCount(null);
    void authFetch("/api/dolphin/card-pool", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json().catch(() => null)) as
          | { count?: number; lines?: string[] }
          | null;
      })
      .then((data) => {
        setCardPoolCount(typeof data?.count === "number" ? data.count : 0);
        setCardPoolLines(
          Array.isArray(data?.lines)
            ? data.lines.filter((l): l is string => typeof l === "string")
            : [],
        );
      })
      .catch(() => {
        setCardPoolCount(0);
        setCardPoolLines([]);
      });
  }, []);

  const refreshSavedProfileCards = useCallback(() => {
    void authFetch("/api/dolphin/profile-payment-card", { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | {
              ok?: boolean;
              cards?: Array<{
                profileId: string;
                profileName: string | null;
                cardLine: string;
              }>;
            }
          | null;
        if (!res.ok || !data?.ok || !Array.isArray(data.cards)) {
          setSavedProfileCards([]);
          return;
        }
        setSavedProfileCards(data.cards);
      })
      .catch(() => setSavedProfileCards([]));
  }, []);

  useEffect(() => {
    refreshCardPool();
    refreshSavedProfileCards();
  }, [refreshCardPool, refreshSavedProfileCards]);

  const paymentFieldsComplete = isCompleteCardLine(values);

  useEffect(() => {
    const profileId = values.studentProfileId.trim();
    if (!profileId) {
      setSavedCardMsg(null);
      return;
    }
    let cancelled = false;
    setSavedCardMsg(null);
    void authFetch(
      `/api/dolphin/profile-payment-card?profileId=${encodeURIComponent(profileId)}`,
      { cache: "no-store" },
    )
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | {
              ok?: boolean;
              reason?: string;
              card?: {
                cardNumber: string;
                cardExpiryDate: string;
                cardCvv: string;
              } | null;
            }
          | null;
        if (cancelled) return;
        if (!res.ok || !data?.ok) {
          const reason = data?.reason ?? "";
          if (/dolphin_profile_payment_card/i.test(reason)) {
            setSavedCardMsg(t("dolphinBookLesson1CardDbMissing"));
          }
          return;
        }
        const card = data.card;
        if (!card) {
          setSavedCardMsg(t("dolphinBookLesson1CardNoneSaved"));
          return;
        }
        onChangeRef.current({
          ...valuesRef.current,
          cardNumber: card.cardNumber,
          cardExpiryDate: card.cardExpiryDate,
          cardCvv: card.cardCvv,
        });
        setSavedCardMsg(t("dolphinBookLesson1CardLoaded"));
      })
      .catch(() => {
        if (!cancelled) setSavedCardMsg(t("dolphinBookLesson1CardLoadFailed"));
      });
    return () => {
      cancelled = true;
    };
  }, [t, values.studentProfileId]);

  useEffect(() => {
    const profileId = values.studentProfileId.trim();
    if (!profileId || !paymentFieldsComplete || step === "tutor") return;
    const profileName =
      allProfiles.find((p) => p.profileId === profileId)?.profileName ?? "";
    const timer = window.setTimeout(() => {
      void authFetch("/api/dolphin/profile-payment-card", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId,
          profileName,
          cardNumber: valuesRef.current.cardNumber.trim(),
          cardExpiryDate: valuesRef.current.cardExpiryDate.trim(),
          cardCvv: valuesRef.current.cardCvv.trim(),
        }),
      })
        .then(async (res) => {
          const data = (await res.json().catch(() => null)) as
            | { ok?: boolean; reason?: string }
            | null;
          if (res.ok && data?.ok) {
            setSavedCardMsg(t("dolphinBookLesson1CardSaved"));
            refreshSavedProfileCards();
            return;
          }
          const reason = data?.reason ?? "";
          if (/dolphin_profile_payment_card/i.test(reason)) {
            setSavedCardMsg(t("dolphinBookLesson1CardDbMissing"));
          }
        })
        .catch(() => {});
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    allProfiles,
    paymentFieldsComplete,
    step,
    t,
    values.cardCvv,
    values.cardExpiryDate,
    values.cardNumber,
    values.studentProfileId,
    refreshSavedProfileCards,
  ]);

  const set = <K extends keyof BulkCreateFormValues>(
    key: K,
    value: BulkCreateFormValues[K],
  ) => onChange({ ...values, [key]: value });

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
          | { added?: number; count?: number; lines?: string[]; error?: string }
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
        if (Array.isArray(data?.lines)) setCardPoolLines(data.lines);
        else refreshCardPool();
        window.setTimeout(() => setCardPoolMsg(null), 1600);
      })
      .catch(() => {
        setCardPoolMsg("Failed to add to pool.");
        window.setTimeout(() => setCardPoolMsg(null), 2000);
      });
  }, [values, onChange, refreshCardPool]);

  const removeCardPoolLine = useCallback(
    (line: string) => {
      setCardPoolMsg(null);
      void authFetch(
        `/api/dolphin/card-pool?line=${encodeURIComponent(line)}`,
        { method: "DELETE", cache: "no-store" },
      )
        .then(async (res) => {
          const data = (await res.json().catch(() => null)) as
            | { count?: number; lines?: string[]; error?: string }
            | null;
          if (!res.ok) {
            setCardPoolMsg(data?.error ?? "Failed to remove.");
            window.setTimeout(() => setCardPoolMsg(null), 2000);
            return;
          }
          if (typeof data?.count === "number") setCardPoolCount(data.count);
          if (Array.isArray(data?.lines)) setCardPoolLines(data.lines);
          else refreshCardPool();
        })
        .catch(() => {
          setCardPoolMsg("Failed to remove.");
          window.setTimeout(() => setCardPoolMsg(null), 2000);
        });
    },
    [refreshCardPool],
  );

  const clearCardPool = useCallback(() => {
    setCardPoolMsg(null);
    void authFetch("/api/dolphin/card-pool", { method: "DELETE", cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          setCardPoolMsg("Failed to clear pool.");
          window.setTimeout(() => setCardPoolMsg(null), 2000);
          return;
        }
        setCardPoolCount(0);
        setCardPoolLines([]);
        setCardPoolMsg("Pool cleared.");
        window.setTimeout(() => setCardPoolMsg(null), 1600);
      })
      .catch(() => {
        setCardPoolMsg("Failed to clear pool.");
        window.setTimeout(() => setCardPoolMsg(null), 2000);
      });
  }, []);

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
          setCardPoolLines([]);
          setCardPoolMsg("Pool is empty.");
          window.setTimeout(() => setCardPoolMsg(null), 1600);
          return;
        }
        const parts = line.split("|").map((s) => s.trim());
        onChange({
          ...values,
          cardNumber: parts[0] ?? "",
          cardExpiryDate: parts[1] ?? "",
          cardCvv: parts[2] ?? "",
        });
        if (typeof data?.count === "number") setCardPoolCount(data.count);
        setCardPoolMsg("Filled from pool.");
        window.setTimeout(() => setCardPoolMsg(null), 1600);
      })
      .catch(() => {
        setCardPoolMsg("Failed to draw.");
        window.setTimeout(() => setCardPoolMsg(null), 2000);
      });
  }, [values, onChange, refreshCardPool]);

  const applyCardLine = useCallback(
    (line: string) => {
      onChange({ ...valuesRef.current, ...parseCardLine(line) });
    },
    [],
  );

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
      const picked = sorted.find(
        (t) => t.profileId === values.selectedTutorProfileId,
      );
      onSubjectChange?.(picked?.subject);
    } catch (e) {
      setTutorOptions([]);
      setTutorListError(
        e instanceof Error ? e.message : "Could not load tutors.",
      );
    } finally {
      setTutorListLoading(false);
    }
  }, [onSubjectChange, values.selectedTutorProfileId]);

  const showPayment = step === "all" || step === "payment";
  const showTutor = step === "all" || step === "tutor";

  useEffect(() => {
    if (!showTutor) return;
    void loadTutorOptions();
  }, [loadTutorOptions, showTutor]);

  const uniqueTutorCount = uniqueBulkTutorQueueKeys(tutorOptions).length;

  const profileField = (
    <Field
      label={t("dolphinBookLesson1ProfileLabel")}
      htmlFor="dolphin-book-profile"
      className="min-w-0"
    >
      <select
        id="dolphin-book-profile"
        value={values.studentProfileId}
        onChange={(e) =>
          onChange({
            ...values,
            studentProfileId: e.target.value,
            notesText: "",
          })
        }
        disabled={disabled || profilesLoading}
        className={DOLPHIN_TOOL_SELECT_CLASS}
      >
        <option value="">
          {profilesLoading ? "Loading…" : "— Profile —"}
        </option>
        {allProfiles.map((p) => (
          <option key={p.profileId} value={p.profileId}>
            {p.profileName}
          </option>
        ))}
      </select>
    </Field>
  );

  const tutorField = (
    <Field label="Tutor" htmlFor="dolphin-bulk-tutor" className="min-w-0">
      <select
        id="dolphin-bulk-tutor"
        value={values.selectedTutorProfileId}
        onChange={(e) => {
          set("selectedTutorProfileId", e.target.value);
          const picked = tutorOptions.find(
            (t) => t.profileId === e.target.value,
          );
          onSubjectChange?.(picked?.subject);
        }}
        disabled={disabled || tutorListLoading}
        className={DOLPHIN_TOOL_SELECT_CLASS}
      >
        <option value="">
          {tutorListLoading
            ? "Loading…"
            : uniqueTutorCount > 0
              ? `— Tutor (${uniqueTutorCount}) —`
              : "— Tutor —"}
        </option>
        {tutorOptions.map((tutor) => (
          <option key={tutor.profileId} value={tutor.profileId}>
            {formatBulkTutorOptionLabel(tutor)}
          </option>
        ))}
      </select>
    </Field>
  );

  const tutorError = tutorListError ? (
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
  ) : null;

  return (
    <div className={DOLPHIN_TOOL_STACK_CLASS}>
      {step === "all" ? (
        <>
          <div className={DOLPHIN_TOOL_SELECT_ROW_CLASS}>
            {profileField}
            {tutorField}
          </div>
          <Field
            label={t("dolphinProfileGeoLabel")}
            htmlFor="dolphin-profile-geo"
            className="min-w-0"
          >
            <select
              id="dolphin-profile-geo"
              value={values.profileGeoRegion}
              onChange={(e) =>
                set(
                  "profileGeoRegion",
                  e.target.value as BulkCreateFormValues["profileGeoRegion"],
                )
              }
              disabled={disabled}
              className={DOLPHIN_TOOL_SELECT_CLASS}
            >
              <option value="vn">{t("dolphinProfileGeoVn")}</option>
              <option value="us">{t("dolphinProfileGeoUs")}</option>
              <option value="random">{t("dolphinProfileGeoRandom")}</option>
            </select>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              {t("dolphinProfileGeoHint")}
            </p>
          </Field>
        </>
      ) : null}

      {step === "payment" ? (
        <>
          {profileField}
          {profilesError ? (
            <p className="text-xs text-red-600 dark:text-red-400">
              {profilesError}
              {onRetryProfiles ? (
                <>
                  {" "}
                  <button
                    type="button"
                    onClick={onRetryProfiles}
                    className="underline hover:no-underline"
                  >
                    {t("dolphinBookLesson1RetryProfiles")}
                  </button>
                </>
              ) : null}
            </p>
          ) : null}
          {!profilesLoading &&
          !profilesError &&
          allProfiles.length > 0 &&
          values.studentProfileId ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t("dolphinBookLesson1ProfilesCount").replace(
                "{count}",
                String(allProfiles.length),
              )}
            </p>
          ) : null}
        </>
      ) : null}

      {step === "tutor" ? (
        <>
          {tutorField}
          {tutorError}
        </>
      ) : null}

      {step === "all" ? tutorError : null}

      {showPayment ? (
      <>
      <div className={DOLPHIN_TOOL_ROW_CLASS}>
        <span
          className="flex h-11 shrink-0 items-center text-sm font-semibold text-zinc-600 dark:text-zinc-300"
          title={`Card pool: ${cardPoolCount ?? "…"}`}
        >
          Card
        </span>
        <button
          type="button"
          onClick={refreshCardPool}
          disabled={disabled}
          title="Refresh card pool"
          className="flex h-11 shrink-0 items-center text-sm text-zinc-400 transition hover:text-zinc-600 disabled:opacity-40 dark:text-zinc-500 dark:hover:text-zinc-300"
        >
          Pool: {cardPoolCount == null ? "…" : cardPoolCount}
        </button>
        <button
          type="button"
          onClick={addCardPool}
          disabled={disabled}
          className={DOLPHIN_TOOL_POOL_BTN_CLASS}
        >
          Add
        </button>
        <button
          type="button"
          onClick={getRandomCard}
          disabled={disabled || (cardPoolCount ?? 0) === 0}
          className={DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS}
        >
          Random
        </button>
        <button
          type="button"
          onClick={clearCardPool}
          disabled={disabled || (cardPoolCount ?? 0) === 0}
          className={DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS}
          title="Clear card pool"
        >
          Clear
        </button>
        <input
          id="dolphin-card"
          type="text"
          value={formatCardLine(values)}
          onChange={(e) =>
            onChange({ ...values, ...parseCardLine(e.target.value) })
          }
          disabled={disabled}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          data-1p-ignore="true"
          data-lpignore="true"
          data-form-type="other"
          placeholder="4242…|12/26|123"
          aria-label="Card"
          className={DOLPHIN_TOOL_GROW_MONO_CLASS}
        />
      </div>

      {cardPoolMsg ? (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{cardPoolMsg}</p>
      ) : null}
      {cardPoolLines.length > 0 ? (
        <ul
          className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-zinc-200 bg-zinc-50/80 px-3 py-2 text-xs font-mono text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900/50 dark:text-zinc-300"
          aria-label="Card pool"
        >
          {cardPoolLines.map((line) => (
            <li key={line} className="flex items-center gap-2">
              <button
                type="button"
                disabled={disabled}
                onClick={() => applyCardLine(line)}
                className="min-w-0 flex-1 truncate text-left hover:text-sky-700 disabled:opacity-50 dark:hover:text-sky-300"
                title="Click to fill card field"
              >
                {line}
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => removeCardPoolLine(line)}
                className="shrink-0 text-zinc-400 transition hover:text-red-600 disabled:opacity-50 dark:text-zinc-500 dark:hover:text-red-400"
                title="Remove from pool"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : cardPoolCount === 0 ? (
        <p className="text-xs text-zinc-400 dark:text-zinc-500">
          Pool is empty — paste a card line and Add.
        </p>
      ) : null}
      {savedProfileCards.length > 0 ? (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
            Saved per profile ({savedProfileCards.length})
          </p>
          <ul className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-zinc-200 bg-zinc-50/80 px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-900/50">
            {savedProfileCards.map((row) => {
              const label =
                row.profileName?.trim() ||
                allProfiles.find((p) => p.profileId === row.profileId)
                  ?.profileName ||
                row.profileId;
              return (
                <li key={row.profileId}>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      onChange({
                        ...values,
                        studentProfileId: row.profileId,
                        ...parseCardLine(row.cardLine),
                      });
                    }}
                    className="w-full text-left hover:text-sky-700 disabled:opacity-50 dark:hover:text-sky-300"
                    title="Load profile and card"
                  >
                    <span className="font-medium text-zinc-800 dark:text-zinc-200">
                      {label}
                    </span>
                    <span className="ml-2 font-mono text-zinc-500 dark:text-zinc-400">
                      {row.cardLine}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {savedCardMsg && showPayment ? (
        <p className="text-xs text-sky-700 dark:text-sky-300">{savedCardMsg}</p>
      ) : null}
      </>
      ) : null}
    </div>
  );
}
