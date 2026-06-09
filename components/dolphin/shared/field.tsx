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
        className="text-sm font-medium text-zinc-700 dark:text-zinc-300"
      >
        {label}
      </label>
      {children}
    </div>
  );
}

/** Shared control height — inputs, selects, inline buttons align on one row. */
export const DOLPHIN_CONTROL_HEIGHT_CLASS = "h-9";

const DOLPHIN_FIELD_SURFACE =
  "rounded-xl border border-zinc-200/90 bg-zinc-50/90 text-sm text-zinc-900 shadow-sm ring-1 ring-inset ring-zinc-950/[0.04] transition placeholder:text-zinc-400 focus:border-sky-400/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/15 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-600/80 dark:bg-zinc-800/60 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:ring-white/[0.06] dark:focus:border-sky-400/60 dark:focus:bg-zinc-900 dark:focus:ring-sky-400/20";

export const DOLPHIN_INPUT_CLASS = `w-full ${DOLPHIN_CONTROL_HEIGHT_CLASS} ${DOLPHIN_FIELD_SURFACE} px-3.5`;

export const DOLPHIN_MONO_INPUT_CLASS = `${DOLPHIN_INPUT_CLASS} font-mono text-[12px] tracking-tight`;

export const DOLPHIN_TEXTAREA_MONO_CLASS = `w-full min-h-[5.5rem] ${DOLPHIN_FIELD_SURFACE} px-3.5 py-2.5 font-mono text-[12px] tracking-tight resize-y leading-relaxed`;

/** @deprecated Use DOLPHIN_INPUT_CLASS */
export const DOLPHIN_MAIL_INPUT_CLASS = DOLPHIN_INPUT_CLASS;

/** @deprecated Use DOLPHIN_MONO_INPUT_CLASS */
export const DOLPHIN_MAIL_MONO_INPUT_CLASS = DOLPHIN_MONO_INPUT_CLASS;

/** Inline selects (no w-full) — proxy type, etc. */
export const DOLPHIN_SELECT_COMPACT_CLASS = `w-auto max-w-[9.5rem] shrink-0 ${DOLPHIN_CONTROL_HEIGHT_CLASS} ${DOLPHIN_FIELD_SURFACE} px-2 text-xs`;

/** Narrow days field — same height as other controls, small width. */
export const DOLPHIN_DAYS_INPUT_CLASS = `w-9 shrink-0 ${DOLPHIN_CONTROL_HEIGHT_CLASS} ${DOLPHIN_FIELD_SURFACE} px-1 text-center text-xs`;
