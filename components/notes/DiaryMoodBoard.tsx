"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DIARY_TOOLBAR_ICON_BTN } from "@/lib/diary-toolbar";
import {
  DIARY_MOODS,
  diaryMoodEmojiClass,
  type DiaryMoodId,
} from "@/lib/diary-mood";
import type { TranslationKey } from "@/lib/i18n";

const PANEL_W = 168;
const PANEL_H = 92;

type Props = {
  t: (key: TranslationKey) => string;
  onPick: (moodId: DiaryMoodId) => void;
  disabled?: boolean;
};

/** Compact toolbar trigger + macOS-style emoji grid popover (not full-height inline row). */
export function DiaryMoodBoard({ t, onPick, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const updatePos = useCallback(() => {
    const el = triggerRef.current;
    if (!el || typeof window === "undefined") return;
    const r = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom;
    const openAbove = spaceBelow < PANEL_H + 120;
    setPos({
      top: openAbove ? r.top - PANEL_H - 8 : r.bottom + 6,
      left: Math.min(
        Math.max(8, r.left),
        window.innerWidth - PANEL_W - 8,
      ),
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePos();
    const onPointerDown = (e: PointerEvent) => {
      const node = e.target as Node;
      if (triggerRef.current?.contains(node)) return;
      if (panelRef.current?.contains(node)) return;
      setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("resize", updatePos);
    window.addEventListener("scroll", updatePos, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("resize", updatePos);
      window.removeEventListener("scroll", updatePos, true);
    };
  }, [open, updatePos]);

  const handlePick = (moodId: DiaryMoodId) => {
    onPick(moodId);
    setOpen(false);
  };

  return (
    <span className="relative inline-flex shrink-0">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        title={t("notesDiaryModeMood")}
        aria-label={t("notesDiaryModeMood")}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          if (disabled) return;
          setOpen((v) => !v);
        }}
        className={`${DIARY_TOOLBAR_ICON_BTN} border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800`}
      >
        <span className={diaryMoodEmojiClass("toolbar")} aria-hidden>
          🙂
        </span>
      </button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={panelRef}
              role="dialog"
              aria-label={t("notesDiaryModeMood")}
              className="fixed z-[220] rounded-xl border border-zinc-200/90 bg-white/96 p-1.5 shadow-[0_8px_28px_rgba(0,0,0,0.14)] backdrop-blur-md dark:border-zinc-600/90 dark:bg-zinc-900/96"
              style={{ top: pos.top, left: pos.left, width: PANEL_W }}
            >
              <div className="grid grid-cols-3 gap-px rounded-lg bg-zinc-100/80 p-0.5 dark:bg-zinc-800/80">
                {DIARY_MOODS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    title={t(m.labelKey)}
                    onClick={() => handlePick(m.id)}
                    className="flex h-8 w-full items-center justify-center rounded-[6px] transition hover:bg-white hover:shadow-sm active:scale-[0.96] dark:hover:bg-zinc-700/90"
                  >
                    <span className={diaryMoodEmojiClass("picker")} aria-hidden>
                      {m.emoji}
                    </span>
                  </button>
                ))}
              </div>
            </div>,
            document.body,
          )
        : null}
    </span>
  );
}
