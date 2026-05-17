"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, Plus, Link2 } from "lucide-react";

export function AddDailyTaskModal({
  open,
  onClose,
  onSave,
  isVi,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (label: string, href: string | null) => void;
  isVi: boolean;
}) {
  const [label, setLabel] = useState("");
  const [href, setHref] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setLabel("");
      setHref("");
      return;
    }
    const t = setTimeout(() => nameRef.current?.focus(), 50);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = label.trim();
    if (!trimmed) return;
    onSave(trimmed, href.trim() || null);
    onClose();
  };

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="relative w-full max-w-sm rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-2xl dark:border-zinc-700/60 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal
        aria-labelledby="add-daily-task-title"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              <Plus className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="add-daily-task-title"
                className="text-lg font-semibold text-zinc-900 dark:text-zinc-100"
              >
                {isVi ? "Thêm task" : "Add task"}
              </h2>
              <p className="text-[12px] text-zinc-500 dark:text-zinc-400">
                {isVi
                  ? "Tên bắt buộc · link tuỳ chọn để mở trang"
                  : "Name required · optional link to open a page"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800"
            aria-label={isVi ? "Đóng" : "Close"}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label
              htmlFor="daily-task-name"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
            >
              {isVi ? "Tên task" : "Task name"}
              <span className="text-rose-500"> *</span>
            </label>
            <input
              id="daily-task-name"
              ref={nameRef}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={100}
              required
              placeholder={isVi ? "VD: IELTS Speaking" : "e.g. IELTS Speaking"}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            />
          </div>

          <div>
            <label
              htmlFor="daily-task-link"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
            >
              <Link2 className="h-3.5 w-3.5" />
              {isVi ? "Link điều hướng" : "Navigation link"}
              <span className="font-normal normal-case text-zinc-400">
                ({isVi ? "tuỳ chọn" : "optional"})
              </span>
            </label>
            <input
              id="daily-task-link"
              value={href}
              onChange={(e) => setHref(e.target.value)}
              maxLength={200}
              placeholder={
                isVi
                  ? "/flashcards hoặc bongdaso.com.vn"
                  : "/flashcards or bongdaso.com.vn"
              }
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            />
            <p className="mt-1.5 text-[11px] text-zinc-400 dark:text-zinc-500">
              {isVi
                ? "Đường dẫn trong app (/flashcards) hoặc trang ngoài (bongdaso.com.vn) — mở tab mới."
                : "In-app path (/flashcards) or external site (bongdaso.com.vn) — opens a new tab."}
            </p>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-zinc-200 bg-zinc-50 py-2.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              {isVi ? "Huỷ" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={!label.trim()}
              className="flex-1 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-emerald-500 dark:hover:bg-emerald-600"
            >
              {isVi ? "Thêm" : "Add"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
