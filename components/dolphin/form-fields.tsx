"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
  step = "all",
}: {
  values: BulkCreateFormValues;
  onChange: (v: BulkCreateFormValues) => void;
  disabled: boolean;
  onSubjectChange?: (subject: string | undefined) => void;
  dolphinProfiles?: DolphinProfileOption[] | null;
  profilesLoading?: boolean;
  /** Book lesson 1 wizard: payment (profile+card), tutor, or all (legacy bulk form). */
  step?: BookLesson1FormStep;
}) {
  const { t } = useI18n();
  const [cardPoolCount, setCardPoolCount] = useState<number | null>(null);
  const [cardPoolMsg, setCardPoolMsg] = useState<string | null>(null);

  const allProfiles = useMemo(() => {
    return [...(dolphinProfiles ?? [])].sort((a, b) =>
      a.profileName.localeCompare(b.profileName, undefined, {
        sensitivity: "base",
      }),
    );
  }, [dolphinProfiles]);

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
      .catch(() => {
        if (!cancelled) setCardPoolCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, []);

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
        setCardPoolMsg("Filled (removed from pool).");
        window.setTimeout(() => setCardPoolMsg(null), 1600);
      })
      .catch(() => {
        setCardPoolMsg("Failed to draw.");
        window.setTimeout(() => setCardPoolMsg(null), 2000);
      });
  }, [values, onChange]);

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
        <div className={DOLPHIN_TOOL_SELECT_ROW_CLASS}>
          {profileField}
          {tutorField}
        </div>
      ) : null}

      {step === "payment" ? profileField : null}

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
          title={`Shared card pool (all accounts): ${cardPoolCount ?? "…"}`}
        >
          Card
        </span>
        <span className="flex h-11 shrink-0 items-center text-sm text-zinc-400 dark:text-zinc-500">
          Pool: {cardPoolCount == null ? "…" : cardPoolCount}
        </span>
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
          title="Clear shared card pool"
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
      </>
      ) : null}
    </div>
  );
}
