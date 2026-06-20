"use client";

import type { ReactNode } from "react";
import { Tooltip } from "@/components/ui/Tooltip";

export const selectionBubbleShellClassName =
  "flex items-center gap-0.5 rounded-full border border-zinc-200/90 bg-white px-1.5 py-1 shadow-[0_6px_24px_-6px_rgba(15,23,42,0.18)] ring-1 ring-black/[0.04] backdrop-blur-sm dark:border-zinc-600/90 dark:bg-zinc-800/95 dark:ring-white/10";

export function SelectionBubbleAnchor() {
  return (
    <div
      className="pointer-events-none absolute -top-1.5 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-rose-400 shadow-sm ring-2 ring-white dark:ring-zinc-900"
      aria-hidden
    />
  );
}

export function SelectionBubbleKbd({ children }: { children: string }) {
  return (
    <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-zinc-500 dark:bg-zinc-700/80 dark:text-zinc-300">
      {children}
    </span>
  );
}

type BubbleActionProps = {
  title: string;
  kbd?: string;
  onClick?: () => void;
  disabled?: boolean;
  children: ReactNode;
  hoverClassName?: string;
  onMouseDown?: (e: React.MouseEvent) => void;
};

export function SelectionBubbleAction({
  title,
  kbd,
  onClick,
  disabled,
  children,
  hoverClassName = "hover:bg-zinc-100 dark:hover:bg-zinc-700/60",
  onMouseDown,
}: BubbleActionProps) {
  const tooltip = kbd ? `${title} (${kbd})` : title;
  return (
    <Tooltip content={tooltip}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        onMouseDown={onMouseDown ?? ((e) => e.preventDefault())}
        className={`flex cursor-pointer items-center gap-1 rounded-lg px-1 py-0.5 transition disabled:cursor-not-allowed disabled:opacity-40 ${hoverClassName}`}
      >
        {children}
        {kbd ? <SelectionBubbleKbd>{kbd}</SelectionBubbleKbd> : null}
      </button>
    </Tooltip>
  );
}

type BubbleShellProps = {
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
  /** When set, positions the whole bubble (e.g. fixed above selection). */
  fixedStyle?: React.CSSProperties;
  showAnchor?: boolean;
  onMouseDown?: (e: React.MouseEvent) => void;
};

export function SelectionBubbleShell({
  children,
  className = "",
  style,
  fixedStyle,
  showAnchor = true,
  onMouseDown,
}: BubbleShellProps) {
  return (
    <div
      className={`relative ${fixedStyle ? "z-50 -translate-x-1/2 -translate-y-full" : ""}`}
      style={fixedStyle}
      data-lookup-ui="toolbar"
    >
      {showAnchor ? <SelectionBubbleAnchor /> : null}
      <div
        className={`${selectionBubbleShellClassName} ${className}`}
        style={style}
        onMouseDown={onMouseDown}
      >
        {children}
      </div>
    </div>
  );
}
