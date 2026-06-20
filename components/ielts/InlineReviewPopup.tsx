"use client";

import { useEffect, useRef, useState } from "react";
import { useSyncedRef } from "@/hooks/use-synced-ref";
import { createPortal } from "react-dom";
import { AlertCircle, Loader2, MessageSquareDot, X } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { authFetch } from "@/lib/auth-context";

export type InlineReviewContextType =
  | "writing-task1"
  | "writing-task2"
  | "speaking"
  | "reading"
  | "listening";

type Props = {
  /** Viewport X of the mouse cursor / selection center. */
  x: number;
  /** Viewport Y of the mouse cursor. Popup appears above this point. */
  y: number;
  selectedText: string;
  context?: string;
  contextType: InlineReviewContextType;
  onClose: () => void;
};

export function InlineReviewPopup({
  x,
  y,
  selectedText,
  context,
  contextType,
  onClose,
}: Props) {
  const { t, locale } = useI18n();
  const [comment, setComment] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const popupRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const onCloseRef = useSyncedRef(onClose);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    setComment(null);

    void authFetch("/api/ielts-inline-review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ selectedText, context, contextType, locale }),
    })
      .then(async (res) => {
        if (cancelled) return;
        if (!res.ok) {
          setError(true);
          setLoading(false);
          return;
        }
        const data = (await res.json()) as { comment?: string };
        if (cancelled) return;
        if (data.comment) {
          setComment(data.comment);
        } else {
          setError(true);
        }
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedText, context, contextType, locale]);

  /** Recompute position whenever content size or anchor changes. */
  useEffect(() => {
    if (!popupRef.current) return;
    const rect = popupRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const W = 320;
    const H = rect.height || 120;

    let left = x - W / 2;
    let top = y - H - 12;

    if (left < 8) left = 8;
    if (left + W > vw - 8) left = vw - W - 8;
    // Flip below cursor if not enough space above
    if (top < 8) top = y + 16;
    if (top + H > vh - 8) top = Math.max(8, vh - H - 8);

    setPos({ left, top });
  }, [x, y, comment, loading, error]);

  /** Click-outside: close popup when clicking anywhere else. */
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (popupRef.current && !popupRef.current.contains(e.target as Node)) {
        onCloseRef.current();
      }
    };
    document.addEventListener("mousedown", handler, true);
    return () => document.removeEventListener("mousedown", handler, true);
  }, []);

  const popup = (
    <div
      ref={popupRef}
      className="fixed z-[9999] w-80 rounded-xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
      style={pos ? { left: pos.left, top: pos.top } : { left: x, top: y, opacity: 0 }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between border-b border-zinc-100 px-3 py-2 dark:border-zinc-800">
        <div className="flex items-center gap-1.5">
          <MessageSquareDot className="h-3.5 w-3.5 text-violet-500" />
          <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
            {t("inlineReviewTitle")}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
          aria-label={t("inlineReviewClose")}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="p-3">
        <p className="mb-2.5 line-clamp-2 border-l-2 border-violet-300 pl-2.5 text-xs italic text-zinc-500 dark:border-violet-700 dark:text-zinc-400">
          &ldquo;{selectedText}&rdquo;
        </p>

        {loading && (
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-500" />
            {t("inlineReviewLoading")}
          </div>
        )}

        {error && !loading && (
          <div className="flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {t("inlineReviewError")}
          </div>
        )}

        {comment && !loading && (
          <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
            {comment}
          </p>
        )}
      </div>
    </div>
  );

  // Portal to document.body escapes all stacking-context / z-index issues
  if (typeof document === "undefined") return null;
  return createPortal(popup, document.body);
}
