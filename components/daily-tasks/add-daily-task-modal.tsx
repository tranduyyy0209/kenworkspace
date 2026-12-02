"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, Plus, Link2, FolderOpen, Target } from "lucide-react";

export function AddDailyTaskModal({
  open,
  onClose,
  onSave,
  isVi,
  existingGroups = [],
}: {
  open: boolean;
  onClose: () => void;
  onSave: (
    label: string,
    href: string | null,
    groupName: string | null,
    targetCount: number | null,
  ) => void;
  isVi: boolean;
  /** Custom group names already in use — offered as suggestions. */
  existingGroups?: string[];
}) {
  const [label, setLabel] = useState("");
  const [href, setHref] = useState("");
  const [group, setGroup] = useState("");
  const [goal, setGoal] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setLabel("");
      setHref("");
      setGroup("");
      setGoal("");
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
    const g = parseInt(goal, 10);
    onSave(trimmed, href.trim() || null, group.trim() || null, g > 0 ? g : null);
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
              htmlFor="daily-task-goal"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
            >
              <Target className="h-3.5 w-3.5" />
              {isVi ? "Mục tiêu mỗi ngày" : "Daily goal"}
              <span className="font-normal normal-case text-zinc-400">
                ({isVi ? "tuỳ chọn" : "optional"})
              </span>
            </label>
            <input
              id="daily-task-goal"
              type="number"
              min={1}
              max={100000}
              inputMode="numeric"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder={isVi ? "VD: 3 → hiện 0/3" : "e.g. 3 → shows 0/3"}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            />
            <p className="mt-1.5 text-[11px] text-zinc-400 dark:text-zinc-500">
              {isVi
                ? "Bấm vào task để +1. Để trống = chỉ tick một lần."
                : "Click the task to add +1. Leave blank for a simple tick."}
            </p>
          </div>

          <div>
            <label
              htmlFor="daily-task-group"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              {isVi ? "Nhóm" : "Group"}
              <span className="font-normal normal-case text-zinc-400">
                ({isVi ? "tuỳ chọn" : "optional"})
              </span>
            </label>
            <input
              id="daily-task-group"
              value={group}
              onChange={(e) => setGroup(e.target.value)}
              maxLength={40}
              list="daily-task-group-options"
              autoComplete="off"
              placeholder={isVi ? "VD: Entertainment" : "e.g. Entertainment"}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            />
            <datalist id="daily-task-group-options">
              {existingGroups.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
            {existingGroups.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {existingGroups.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGroup(g)}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                      group.trim().toLowerCase() === g.toLowerCase()
                        ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                        : "border-zinc-200 text-zinc-500 hover:border-zinc-300 hover:text-zinc-700 dark:border-zinc-700 dark:text-zinc-400"
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            )}
            <p className="mt-1.5 text-[11px] text-zinc-400 dark:text-zinc-500">
              {isVi
                ? "Gõ tên nhóm mới hoặc chọn nhóm có sẵn — các task cùng nhóm gom vào một mục."
                : "Type a new group or pick one — tasks with the same group are folded together."}
            </p>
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
