"use client";

import { HighlightableSegment } from "@/components/ielts";

type Props = {
  segmentId: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  readOnly?: boolean;
  placeholder?: string;
};

/**
 * Free-form note area: only tagged words (comment highlights) render violet;
 * the rest is normal editable text.
 */
export function WritingEssayNotePanel({
  segmentId,
  label,
  value,
  onChange,
  readOnly = false,
  placeholder,
}: Props) {
  const mirrorText = value.length > 0 ? value : "\u00a0";

  return (
    <div className="mt-2 rounded-lg border border-violet-200/80 bg-violet-50/50 px-3 py-2 text-sm dark:border-violet-800/50 dark:bg-violet-950/20">
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-violet-700 dark:text-violet-300">
        {label}
      </p>
      <div className="relative min-h-[5rem] rounded-md border border-violet-100/80 bg-white/60 dark:border-violet-900/40 dark:bg-zinc-950/30">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words px-2.5 py-2 font-sans text-sm leading-relaxed text-zinc-800 dark:text-zinc-200"
        >
          <HighlightableSegment id={segmentId}>{mirrorText}</HighlightableSegment>
        </div>
        <textarea
          value={value}
          readOnly={readOnly}
          onChange={(e) => onChange(e.target.value)}
          rows={4}
          spellCheck
          placeholder={placeholder}
          className="relative min-h-[5rem] w-full resize-y bg-transparent px-2.5 py-2 font-sans text-sm leading-relaxed text-transparent caret-zinc-800 outline-none placeholder:text-zinc-400 selection:bg-violet-200/50 dark:caret-zinc-100 dark:placeholder:text-zinc-500 dark:selection:bg-violet-500/30"
        />
      </div>
    </div>
  );
}
