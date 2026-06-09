"use client";

import { useState } from "react";
import {
  filterDolphinProfilesByRoleHint,
  formatDolphinProfileOptionLabel,
  type DolphinProfileRoleRow,
} from "@/lib/dolphin/dolphin-profile-role-hints";

const defaultInputClass =
  "w-full max-w-md rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm outline-none transition focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200/80 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-zinc-500 dark:focus:ring-zinc-700/60";

export type DolphinProfileOption = {
  profileId: string;
  profileName: string;
};

function toRows(options: DolphinProfileOption[]): DolphinProfileRoleRow[] {
  return options.map((p) => ({
    id: p.profileId,
    name: p.profileName,
    tags: [],
  }));
}

export function DolphinProfileIdSelect({
  id,
  value,
  onChange,
  disabled,
  profiles,
  loading,
  error,
  roleHint = "any",
  pickLabel,
  pickFromListLabel,
  manualPlaceholder,
  onRetry,
  retryLabel,
  inputClassName = defaultInputClass,
  selectOnly = false,
}: {
  id: string;
  value: string;
  onChange: (profileId: string) => void;
  disabled?: boolean;
  profiles: DolphinProfileOption[] | null;
  loading?: boolean;
  error?: string | null;
  roleHint?: "tutor" | "student" | "any";
  pickLabel: string;
  pickFromListLabel: string;
  manualPlaceholder: string;
  onRetry?: () => void;
  retryLabel?: string;
  inputClassName?: string;
  /** When true, never fall back to manual profile id input — dropdown only. */
  selectOnly?: boolean;
}) {
  const [manual, setManual] = useState(() => {
    if (!value.trim() || !profiles?.length) return false;
    return !profiles.some((p) => p.profileId === value.trim());
  });

  const filtered =
    profiles && roleHint !== "any"
      ? filterDolphinProfilesByRoleHint(toRows(profiles), roleHint).map((r) => ({
          profileId: r.id,
          profileName: r.name,
        }))
      : profiles;

  const useSelect =
    !manual && Boolean(filtered?.length) && !loading && !error;

  if (!useSelect) {
    if (selectOnly) {
      return (
        <div className="space-y-1.5">
          <select
            id={id}
            value=""
            disabled
            className={inputClassName}
          >
            <option value="">
              {loading ? `${pickLabel}…` : pickLabel}
            </option>
          </select>
          {loading ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {pickLabel}…
            </p>
          ) : null}
          {error ? (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              {error}
              {onRetry && retryLabel ? (
                <>
                  {" "}
                  <button
                    type="button"
                    disabled={disabled || loading}
                    onClick={onRetry}
                    className="font-medium underline-offset-2 hover:underline disabled:opacity-50"
                  >
                    {retryLabel}
                  </button>
                </>
              ) : null}
            </p>
          ) : null}
        </div>
      );
    }
    return (
      <div className="space-y-1.5">
        <input
          id={id}
          type="text"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={manualPlaceholder}
          disabled={disabled || loading}
          className={inputClassName}
        />
        {filtered?.length ? (
          <button
            type="button"
            disabled={disabled || loading}
            onClick={() => setManual(false)}
            className="text-xs font-medium text-zinc-500 underline-offset-2 hover:text-zinc-800 hover:underline disabled:opacity-50 dark:text-zinc-400 dark:hover:text-zinc-200"
          >
            {pickFromListLabel}
          </button>
        ) : null}
        {loading ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">{pickLabel}…</p>
        ) : null}
        {error ? (
          <p className="text-xs text-amber-700 dark:text-amber-400">
            {error}
            {onRetry && retryLabel ? (
              <>
                {" "}
                <button
                  type="button"
                  disabled={disabled || loading}
                  onClick={onRetry}
                  className="font-medium underline-offset-2 hover:underline disabled:opacity-50"
                >
                  {retryLabel}
                </button>
              </>
            ) : null}
          </p>
        ) : null}
      </div>
    );
  }

  const options = filtered!;
  const current = value.trim();

  return (
    <div className="space-y-1.5">
      <select
        id={id}
        value={current}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className={inputClassName}
      >
        <option value="">{pickLabel}</option>
        {current && !options.some((p) => p.profileId === current) ? (
          <option value={current}>{current}</option>
        ) : null}
        {options.map((p) => (
          <option key={p.profileId} value={p.profileId}>
            {formatDolphinProfileOptionLabel({
              id: p.profileId,
              name: p.profileName,
            })}
          </option>
        ))}
      </select>
    </div>
  );
}
