import type { ReactNode } from "react";

export function Field({
  label,
  htmlFor,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-1.5 ${className ?? ""}`}>
      <label
        htmlFor={htmlFor}
        className="text-sm font-semibold text-zinc-700 dark:text-zinc-300"
      >
        {label}
      </label>
      {children}
    </div>
  );
}

/** Shared control height — inputs, selects, inline buttons align on one row. */
export const DOLPHIN_CONTROL_HEIGHT_CLASS = "h-11";

export const DOLPHIN_FIELD_SURFACE =
  "rounded-xl border border-zinc-200/90 bg-zinc-50/90 text-sm text-zinc-900 shadow-sm ring-1 ring-inset ring-zinc-950/[0.04] transition placeholder:text-zinc-400 focus:border-sky-400/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/15 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-600/80 dark:bg-zinc-800/60 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:ring-white/[0.06] dark:focus:border-sky-400/60 dark:focus:bg-zinc-900 dark:focus:ring-sky-400/20";

export const DOLPHIN_INPUT_CLASS = `w-full ${DOLPHIN_CONTROL_HEIGHT_CLASS} ${DOLPHIN_FIELD_SURFACE} px-4 text-base`;

export const DOLPHIN_MONO_INPUT_CLASS = `${DOLPHIN_INPUT_CLASS} font-mono text-sm tracking-tight`;

export const DOLPHIN_TEXTAREA_MONO_CLASS = `w-full min-h-[5.5rem] ${DOLPHIN_FIELD_SURFACE} px-3.5 py-2.5 font-mono text-[12px] tracking-tight resize-y leading-relaxed`;

/** @deprecated Use DOLPHIN_INPUT_CLASS */
export const DOLPHIN_MAIL_INPUT_CLASS = DOLPHIN_INPUT_CLASS;

/** @deprecated Use DOLPHIN_MONO_INPUT_CLASS */
export const DOLPHIN_MAIL_MONO_INPUT_CLASS = DOLPHIN_MONO_INPUT_CLASS;

/** Inline selects (no w-full) — proxy type, etc. */
export const DOLPHIN_SELECT_COMPACT_CLASS = `w-auto min-w-[7.5rem] max-w-[12rem] shrink-0 ${DOLPHIN_CONTROL_HEIGHT_CLASS} ${DOLPHIN_FIELD_SURFACE} px-3 text-sm`;

/** Narrow days field — same height as other controls, small width. */
export const DOLPHIN_DAYS_INPUT_CLASS = `w-11 shrink-0 ${DOLPHIN_CONTROL_HEIGHT_CLASS} ${DOLPHIN_FIELD_SURFACE} px-1 text-center text-sm`;

/** Full-width Preply tool panels (Mail login, Preply sign up). */
export const DOLPHIN_TOOL_STACK_CLASS = "flex w-full flex-col gap-4";

export const DOLPHIN_TOOL_ROW_CLASS =
  "flex w-full min-w-0 flex-wrap items-stretch gap-3 sm:flex-nowrap";

export const DOLPHIN_TOOL_GROW_CLASS = `min-w-0 flex-1 ${DOLPHIN_INPUT_CLASS}`;

export const DOLPHIN_TOOL_GROW_MONO_CLASS = `min-w-0 flex-1 ${DOLPHIN_MONO_INPUT_CLASS}`;

/** Full-width tool selects — taller than text inputs for easier tap/read. */
export const DOLPHIN_TOOL_SELECT_CLASS = `w-full h-12 ${DOLPHIN_FIELD_SURFACE} px-4 text-base`;

/** Two equal profile/tutor columns on sm+. */
export const DOLPHIN_TOOL_SELECT_ROW_CLASS =
  "grid w-full grid-cols-1 gap-4 sm:grid-cols-2";

export const DOLPHIN_TOOL_POOL_BTN_CLASS =
  "inline-flex h-11 shrink-0 items-center rounded-xl bg-zinc-900 px-4 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white";

export const DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS =
  "inline-flex h-11 shrink-0 items-center rounded-xl border border-zinc-300 bg-white px-4 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700";

/** Secondary tool action — Get link, cancel beside CTA. */
export const DOLPHIN_TOOL_SECONDARY_BTN_CLASS =
  DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS;

/** Tertiary — Add, minor row actions. */
export const DOLPHIN_TOOL_TERTIARY_BTN_CLASS =
  "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-4 text-sm font-medium text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800/50 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-zinc-200";

/** Main CTA — Sign up, primary batch actions (emerald). */
export const DOLPHIN_TOOL_CTA_BTN_CLASS =
  "inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-400 disabled:shadow-none dark:bg-emerald-600 dark:hover:bg-emerald-500 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500";

export const DOLPHIN_TOOL_PRIMARY_BTN_CLASS =
  "inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 text-base font-semibold text-white shadow-sm transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white";

/** Primary action in toolbar — centered cell, capped width (not full-row stretch). */
export const DOLPHIN_TOOL_PRIMARY_BTN_INLINE_CLASS =
  "inline-flex h-12 w-full max-w-md items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 text-base font-semibold text-white shadow-sm transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white";

export const DOLPHIN_TOOL_ADD_SLOT_BTN_CLASS =
  "inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-zinc-300 bg-white text-zinc-700 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700";

/** + left, primary centered, empty right column for balance. */
export const DOLPHIN_TOOL_TOOLBAR_CLASS =
  "mb-6 grid grid-cols-[3rem_minmax(0,1fr)_3rem] items-stretch gap-x-2";

export const DOLPHIN_TOOL_TOOLBAR_PRIMARY_CELL_CLASS =
  "flex min-w-0 justify-center";

export const DOLPHIN_TOOL_ICON_BTN_CLASS =
  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-zinc-200 text-zinc-500 transition hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-600 dark:text-zinc-400 dark:hover:bg-zinc-800";

export const DOLPHIN_TOOL_ACTION_BTN_CLASS =
  "inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-zinc-900 px-5 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white";
