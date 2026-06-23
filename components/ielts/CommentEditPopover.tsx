"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, MessageSquareDot, Trash2, X } from "lucide-react";
import { createPortal } from "react-dom";

type Props = {
  x: number;
  y: number;
  initialComment: string;
  onSave: (comment: string) => void;
  onDelete?: () => void;
  onClose: () => void;
  title?: string;
};

export function CommentEditPopover({ x, y, initialComment, onSave, onDelete, onClose, title }: Props) {
  const [text, setText] = useState(initialComment);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textareaRef.current?.focus();
    textareaRef.current?.select();
  }, []);

  const handleSave = useCallback(() => {
    onSave(text.trim());
  }, [text, onSave]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) handleSave();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, handleSave]);

  const left = Math.min(x, (typeof window !== "undefined" ? window.innerWidth : 800) - 300);

  return createPortal(
    <div
      className="fixed z-[60] flex flex-col gap-2 rounded-lg border border-violet-200 bg-white p-2 shadow-xl dark:border-violet-700/50 dark:bg-zinc-800"
      style={{ left, top: y + 10 }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-700 dark:text-violet-300">
        <MessageSquareDot className="h-3.5 w-3.5" />
        {title ?? "Edit note"}
        <span className="ml-auto text-[10px] font-normal text-zinc-400">Ctrl+Enter to save</span>
      </div>
      <textarea
        ref={textareaRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            handleSave();
          }
        }}
        rows={3}
        placeholder="Write your note…"
        className="w-64 resize-none rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-xs text-zinc-800 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-200/60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-violet-500"
      />
      <div className="flex justify-between gap-1.5">
        {onDelete ? (
          <button
            type="button"
            onClick={onDelete}
            className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
          >
            <Trash2 className="h-3 w-3" />
            Delete
          </button>
        ) : <span />}
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-700"
          >
            <X className="h-3 w-3" />
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-violet-700"
          >
            <Check className="h-3 w-3" />
            Save
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
