"use client";

/** Draggable vertical handle between left/right exam panes (reading, listening review, …). */
export function IeltsExamColResizer({
  onDragStart,
  ariaLabel,
  className = "",
}: {
  onDragStart: () => void;
  ariaLabel: string;
  className?: string;
}) {
  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    onDragStart();
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={ariaLabel}
      data-ielts-split-resizer
      onPointerDown={startDrag}
      className={`ielts-exam-col-resizer group relative z-30 flex w-3 shrink-0 cursor-col-resize touch-none select-none flex-col items-center justify-center self-stretch ${className}`.trim()}
    >
      <div className="pointer-events-none h-full w-px bg-zinc-200 group-hover:bg-zinc-400 dark:bg-zinc-600 dark:group-hover:bg-zinc-500" />
      <div className="pointer-events-none absolute flex h-10 w-5 items-center justify-center rounded-md border border-zinc-300 bg-white shadow-sm group-hover:border-zinc-400 group-hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:group-hover:bg-zinc-700">
        <svg
          viewBox="0 0 8 16"
          fill="currentColor"
          className="h-5 w-2.5 text-zinc-500 dark:text-zinc-400"
          aria-hidden
        >
          <circle cx="2" cy="4" r="1.2" />
          <circle cx="6" cy="4" r="1.2" />
          <circle cx="2" cy="8" r="1.2" />
          <circle cx="6" cy="8" r="1.2" />
          <circle cx="2" cy="12" r="1.2" />
          <circle cx="6" cy="12" r="1.2" />
        </svg>
      </div>
    </div>
  );
}
