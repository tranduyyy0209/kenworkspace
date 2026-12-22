

// ─── Design system tokens ────────────────────────────────────────────────────
//
// Semantic Tailwind class bundles used by the chess section so every page
// renders the same way. Import these instead of hand-rolling button/card/label
// classes in each component — when you want to change the brand, edit here.

/** Section-label eyebrow ("PUZZLE", "OPENING", "SCORE", etc.). */
export const CHESS_LABEL_CLS =
  "text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500";

/** Page title inside a sidebar ("Italian Game", "Puzzle #00mJY"). */
export const CHESS_SIDEBAR_TITLE_CLS =
  "text-lg font-black tracking-tight leading-tight text-zinc-900 dark:text-zinc-50";

/** Primary action button — solid chess-green. */
export const CHESS_BTN_PRIMARY_CLS =
  "flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2.5 text-[13px] font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60 dark:bg-emerald-500 dark:hover:bg-emerald-400";

/** Secondary action button — bordered neutral. */
export const CHESS_BTN_SECONDARY_CLS =
  "flex items-center justify-center gap-2 rounded-lg border border-zinc-300/70 bg-zinc-100/80 px-3 py-2.5 text-[13px] font-semibold text-zinc-700 transition hover:bg-zinc-200/80 dark:border-zinc-600 dark:bg-zinc-800/80 dark:text-zinc-200 dark:hover:bg-zinc-700";

/** Ghost (tertiary) button — transparent with border. */
export const CHESS_BTN_GHOST_CLS =
  "flex items-center justify-center gap-2 rounded-lg border border-zinc-300/70 bg-transparent px-3 py-2.5 text-[13px] font-semibold text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-800 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800";
