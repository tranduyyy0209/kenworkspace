"use client";
import { useEffect, useRef, useState } from "react";
import { Clock, FileText } from "lucide-react";
import { countWordsFromHtml } from "@/lib/diary-stats";
function fmtCountdown(secs: number) {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
export function ExamTimer({ totalMinutes }: {
    totalMinutes: number;
}) {
    const [secs, setSecs] = useState(totalMinutes * 60);
    const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
    useEffect(() => {
        intervalRef.current = setInterval(() => {
            setSecs((s) => Math.max(0, s - 1));
        }, 1000);
        return () => { if (intervalRef.current)
            clearInterval(intervalRef.current); };
    }, []);
    const urgent = secs <= 300;
    return (<div className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold tabular-nums transition-colors ${urgent
            ? "bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400"
            : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"}`}>
      <Clock className={`h-4 w-4 ${urgent ? "animate-pulse" : ""}`}/>
      {fmtCountdown(secs)}
    </div>);
}

/** Task 1 word target (replaces exam countdown on IELTS Writing). */
export function WritingTask1WordCount({
  html,
  targetWords = 150,
  label,
  ariaLabel,
}: {
  html: string;
  targetWords?: number;
  label: string;
  ariaLabel?: string;
}) {
  const count = countWordsFromHtml(html);
  const met = count >= targetWords;
  return (
    <div
      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold tabular-nums transition-colors ${
        met
          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
          : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
      }`}
      aria-label={ariaLabel ?? `${count} / ${targetWords} ${label}`}
    >
      <FileText className="h-4 w-4 shrink-0" aria-hidden />
      <span>
        {count} / {targetWords}{" "}
        <span className="font-medium opacity-80">{label}</span>
      </span>
    </div>
  );
}
