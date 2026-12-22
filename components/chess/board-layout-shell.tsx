"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

// ─── Layout constants ────────────────────────────────────────────────────────
//
// All chess board pages (puzzle solve, endgame trainer, opening trainer, etc.)
// share the same outer chrome — left aside, board, right aside, flush against
// each other inside a centered shell. Constants and the sizing hook live here
// so a single change updates every page.

// Unified sidebar widths. LEFT === RIGHT so every chess page is visually
// symmetrical — no more "wide left + narrow right" asymmetry. Changing the
// value here updates every page that uses BoardLayoutShell.
export const BOARD_SHELL_LEFT_W = 260;
export const BOARD_SHELL_RIGHT_W = 260;
/** Inner padding around the board on all four sides — gives breathing room. */
export const BOARD_SHELL_BOARD_PAD = 20;
/** Stacked mobile layout: tight gutter so the board spans nearly full width. */
export const BOARD_SHELL_STACKED_PAD = 8;
/** Max combined shell width — matches the project-wide chess "board page" rule. */
export const BOARD_SHELL_COMBO_MAX = 1200;
export const BOARD_SHELL_BOARD_MAX =
  BOARD_SHELL_COMBO_MAX -
  BOARD_SHELL_LEFT_W -
  BOARD_SHELL_RIGHT_W -
  BOARD_SHELL_BOARD_PAD * 2; // 640
export const BOARD_SHELL_BOARD_MIN = 280;
/** Left + right asides + horizontal board padding — fixed chrome width. */
export const BOARD_SHELL_CHROME_W =
  BOARD_SHELL_LEFT_W + BOARD_SHELL_RIGHT_W + BOARD_SHELL_BOARD_PAD * 2;
export const BOARD_SHELL_DESKTOP_MIN_W =
  BOARD_SHELL_CHROME_W + BOARD_SHELL_BOARD_MIN;

type Props = {
  /** Left aside content. The aside is 280px wide; consumer manages padding. */
  left: ReactNode;
  /** Right aside content. Omit for a single-panel page (no right aside, no
   *  Controls/Info tabs on small screens). */
  right?: ReactNode;
  /** Optional tab labels for small screens. */
  leftLabel?: string;
  rightLabel?: string;
  /**
   * Render-prop receiving the computed square `boardEdge`. Pass it to your
   * `<ChessBoardWrapper forcedBoardWidth={edge}>` so the board fills the row.
   */
  children: (boardEdge: number) => ReactNode;
  /**
   * Optional strip left of the board (e.g. an eval bar). Its width (strip +
   * gap) is taken out of the board's space so nothing overlaps.
   */
  boardLeft?: {
    width: { desktop: number; stacked: number };
    render: (boardEdge: number, mode: "desktop" | "stacked") => ReactNode;
  };
};

/**
 * Shared 3-column shell for chess board pages: [left aside | board | right aside].
 *
 * - Centered on the page (excludes the app sidebar via `min-w-0` parent flex)
 * - White / dark-zinc asides flush against the board (no gap, no individual borders)
 * - Single rounded outer card with shadow + ring
 * - Row height = boardEdge so all three columns share the same height
 * - boardEdge measured from the stage container (parent main column), not window
 */
export function BoardLayoutShell({
  left,
  right,
  leftLabel = "Controls",
  rightLabel = "Info",
  children,
  boardLeft,
}: Props) {
  const leftW = { desktop: boardLeft?.width.desktop ?? 0, stacked: boardLeft?.width.stacked ?? 0 };
  const leftWRef = useRef(leftW);
  const hasRight = right != null;
  const rightW = hasRight ? BOARD_SHELL_RIGHT_W : 0;
  const rightWRef = useRef(rightW);
  useLayoutEffect(() => {
    leftWRef.current = leftW;
    rightWRef.current = rightW;
  });
  const stageRef = useRef<HTMLDivElement>(null);
  const mobileBoardRef = useRef<HTMLDivElement>(null);
  const [boardEdge, setBoardEdge] = useState(0);
  const [mode, setMode] = useState<"desktop" | "stacked">("desktop");
  const [tab, setTab] = useState<"left" | "right">("left");

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const getNextMode = () => {
      const contentW = el.clientWidth;
      const wideViewport = window.innerWidth >= 1024;
      const chrome = BOARD_SHELL_CHROME_W - BOARD_SHELL_RIGHT_W + rightWRef.current;
      const fitsDesktop =
        contentW >= chrome + BOARD_SHELL_BOARD_MIN &&
        contentW >= chrome + 200;
      return wideViewport && fitsDesktop ? "desktop" : "stacked";
    };

    const syncMode = () => {
      const next = getNextMode();
      setMode(next);
    };

    const syncBoard = () => {
      const curMode = getNextMode();
      const boardHost = curMode === "desktop" ? stageRef.current : mobileBoardRef.current;
      if (!boardHost) return;
      const contentW = boardHost.clientWidth;
      const contentH = boardHost.clientHeight;
      // Stacked sizes from width only; its host can be 0px tall until the
      // board renders (no padding on single-panel pages).
      if (contentW <= 0 || (curMode === "desktop" && contentH <= 0)) return;

      if (curMode === "desktop") {
        const chromeW =
          BOARD_SHELL_CHROME_W - BOARD_SHELL_RIGHT_W + rightWRef.current + leftWRef.current.desktop;
        const maxEdgeByWidth = contentW - chromeW;
        if (maxEdgeByWidth < BOARD_SHELL_BOARD_MIN) {
          setBoardEdge(0);
          return;
        }
        const availW = maxEdgeByWidth;
        const availH = contentH - BOARD_SHELL_BOARD_PAD * 2;
        const edge = Math.max(
          BOARD_SHELL_BOARD_MIN,
          Math.floor(
            Math.min(
              Math.max(0, availW),
              Math.max(0, availH),
              BOARD_SHELL_BOARD_MAX,
            ),
          ),
        );
        setBoardEdge(edge);
        return;
      }

      // Stacked layout: board above the tab panel. The flex slot is often SHORT in
      // portrait (controls reserve ~40vh), so min(width,height) made the square tiny
      // with large side gutters. Size from width instead; host scrolls vertically if needed.
      // Single-panel pages run the board edge to edge on phones.
      const pad = rightWRef.current === 0 ? 0 : BOARD_SHELL_STACKED_PAD;
      const availW = Math.max(0, contentW - pad * 2 - leftWRef.current.stacked);
      const edge = Math.max(
        BOARD_SHELL_BOARD_MIN,
        Math.min(Math.floor(availW), BOARD_SHELL_BOARD_MAX),
      );
      setBoardEdge(edge);
    };

    sync();

    // Back-compat: keep initial behavior with a single call.
    function sync() {
      syncMode();
      syncBoard();
    }

    const ro = new ResizeObserver(sync);
    ro.observe(el);
    if (mobileBoardRef.current) ro.observe(mobileBoardRef.current);
    window.visualViewport?.addEventListener("resize", sync);
    window.addEventListener("resize", sync);
    return () => {
      ro.disconnect();
      window.visualViewport?.removeEventListener("resize", sync);
      window.removeEventListener("resize", sync);
    };
    // Re-run on mode change: the stacked board host only exists after the
    // switch, so it must be measured (and observed) once it has rendered.
  }, [mode]);

  return (
    <div
      ref={stageRef}
      className="flex h-full min-h-0 w-full min-w-0 flex-1 items-center justify-center overflow-x-auto overflow-y-hidden bg-zinc-100 dark:bg-[#1e1e1e]"
    >
      {mode === "desktop" ? (
        <div
          className="flex max-h-full shrink-0 flex-row overflow-hidden rounded-lg shadow-xl ring-1 ring-black/10 dark:shadow-2xl dark:ring-white/5"
          style={{
            width:
              boardEdge > 0
                ? BOARD_SHELL_CHROME_W - BOARD_SHELL_RIGHT_W + rightW + leftW.desktop + boardEdge
                : undefined,
            height: boardEdge > 0 ? boardEdge + BOARD_SHELL_BOARD_PAD * 2 : undefined,
            maxWidth: "100%",
          }}
        >
          <aside
            className="flex h-full min-h-0 shrink-0 flex-col overflow-hidden bg-white dark:bg-[#262421]"
            style={{ width: BOARD_SHELL_LEFT_W }}
          >
            {left}
          </aside>

          <div
            className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center"
            style={{ padding: BOARD_SHELL_BOARD_PAD }}
          >
            {boardLeft ? (
              <div className="flex shrink-0 items-center self-stretch" style={{ width: leftW.desktop }}>
                {boardLeft.render(boardEdge, "desktop")}
              </div>
            ) : null}
            {children(boardEdge)}
          </div>

          {hasRight ? (
            <aside
              className="flex h-full min-h-0 shrink-0 flex-col overflow-hidden bg-white dark:bg-[#262421]"
              style={{
                width: BOARD_SHELL_RIGHT_W,
                minWidth: BOARD_SHELL_RIGHT_W,
                padding: 16,
              }}
            >
              {right}
            </aside>
          ) : null}
        </div>
      ) : !hasRight ? (
        // Single panel: board and controls share one scroll column, so nothing
        // is clipped inside a fixed-height drawer.
        // self-stretch (not h-full): the stage centres its child, and a
        // content-sized column would re-centre — and jump — on every change.
        <div className="min-h-0 w-full min-w-0 self-stretch overflow-y-auto overflow-x-hidden overscroll-y-contain">
          <div ref={mobileBoardRef} className="relative flex items-start justify-center">
            {boardLeft ? (
              <div className="flex shrink-0 items-start" style={{ width: leftW.stacked }}>
                {boardLeft.render(boardEdge, "stacked")}
              </div>
            ) : null}
            {children(boardEdge)}
          </div>
          <div className="border-t border-zinc-200/70 bg-white pb-[env(safe-area-inset-bottom)] dark:border-zinc-700/50 dark:bg-[#262421]">
            {left}
          </div>
        </div>
      ) : (
        <div className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden">
          <div
            ref={mobileBoardRef}
            className="flex min-h-0 flex-1 items-start justify-center overflow-y-auto overflow-x-hidden overscroll-y-contain"
            style={{ padding: BOARD_SHELL_STACKED_PAD }}
          >
            {boardLeft ? (
              <div className="flex shrink-0 items-start" style={{ width: leftW.stacked }}>
                {boardLeft.render(boardEdge, "stacked")}
              </div>
            ) : null}
            {children(boardEdge)}
          </div>

          <div className="shrink-0 border-t border-zinc-200/70 bg-white dark:border-zinc-700/50 dark:bg-[#262421]">
            {hasRight ? (
            <div className="flex items-center gap-2 px-3 py-2">
              <button
                type="button"
                onClick={() => setTab("left")}
                className={`flex-1 rounded-lg px-3 py-2 text-[13px] font-semibold transition ${
                  tab === "left"
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                }`}
              >
                {leftLabel}
              </button>
              <button
                type="button"
                onClick={() => setTab("right")}
                className={`flex-1 rounded-lg px-3 py-2 text-[13px] font-semibold transition ${
                  tab === "right"
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                }`}
              >
                {rightLabel}
              </button>
            </div>
            ) : null}

            {/* Single scroll region — avoid overflow-hidden clipping Hint / Reset / Next. */}
            <div className="h-[40vh] min-h-[180px] max-h-[420px] overflow-y-auto overflow-x-hidden overscroll-y-contain sm:h-[36vh]">
              <div className={!hasRight || tab === "left" ? "block min-h-0" : "hidden"}>{left}</div>
              {hasRight ? (
                <div className={tab === "right" ? "block min-h-0 p-4" : "hidden"}>{right}</div>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
