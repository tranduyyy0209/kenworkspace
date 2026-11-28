"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";

type Sizes = { leftPct: number; height: number };

function readSizes(key: string): Partial<Sizes> {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Partial<Sizes>) : {};
  } catch {
    return {};
  }
}

function writeSizes(key: string, sizes: Sizes) {
  try {
    window.localStorage.setItem(key, JSON.stringify(sizes));
  } catch {
    /* ignore quota / private mode */
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Column-split only (no height handle) for layouts that keep their own cards.
 * Returns a CSS var `--split-left` style plus handlers for a divider element.
 */
export function useResizableColumns(
  rootRef: RefObject<HTMLElement | null>,
  storageKey: string,
  defaultPct = 50,
  minPct = 25,
  maxPct = 75,
) {
  const [leftPct, setLeftPct] = useState(defaultPct);
  const pctRef = useRef(leftPct);
  useEffect(() => {
    pctRef.current = leftPct;
  }, [leftPct]);

  useEffect(() => {
    const saved = readSizes(storageKey).leftPct;
    if (typeof saved === "number") setLeftPct(clamp(saved, minPct, maxPct));
  }, [storageKey, minPct, maxPct]);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    const root = rootRef.current;
    if (!root) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const rect = root.getBoundingClientRect();
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    const onMove = (ev: PointerEvent) =>
      setLeftPct(clamp(((ev.clientX - rect.left) / rect.width) * 100, minPct, maxPct));
    const onUp = () => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onUp);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      writeSizes(storageKey, { leftPct: pctRef.current, height: 0 });
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onUp);
  };

  const onDoubleClick = () => {
    setLeftPct(defaultPct);
    writeSizes(storageKey, { leftPct: defaultPct, height: 0 });
  };

  return {
    style: { "--split-left": `${leftPct}%` } as CSSProperties,
    dividerProps: { onPointerDown, onDoubleClick },
  };
}
