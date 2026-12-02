"use client";

import { useState } from "react";
import { Check, Copy, Square } from "lucide-react";
import { fillAgentName, isKbCheckLine, isKbNoteLine, kbCheckText, KB_NOTE_PREFIX } from "@/lib/kb-call-script";

/** One script line: "#"/"##" headings, "> " reminders, "[ ]" checklist items, otherwise a sentence to say. */
export function KbScriptLine({ text, agentName }: { text: string; agentName: string }) {
  const [copied, setCopied] = useState(false);
  const filled = fillAgentName(text, agentName);
  if (text.trimStart().startsWith("##")) {
    // Case label inside a group, e.g. "Trường hợp 1 — KH trả lời sai".
    return (
      <li className="mt-2 rounded-md bg-sky-50 px-3 py-1.5 text-[13px] font-semibold leading-snug text-sky-900 dark:bg-sky-950/50 dark:text-sky-100">
        {filled.trimStart().replace(/^#+\s*/, "")}
      </li>
    );
  }
  if (text.trimStart().startsWith("#")) {
    return (
      <li className="mt-3 border-t border-zinc-200 pt-3 text-xs font-bold uppercase tracking-wide text-zinc-700 first:mt-0 first:border-0 first:pt-0 dark:border-zinc-700 dark:text-zinc-200">
        {filled.trimStart().replace(/^#+\s*/, "")}
      </li>
    );
  }
  if (isKbCheckLine(text)) {
    // Read-only view of a checklist item (ticked in the call checklist).
    return (
      <li className="flex items-start gap-2 px-1 text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-300">
        <Square className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
        <span>{kbCheckText(filled)}</span>
      </li>
    );
  }
  if (isKbNoteLine(text)) {
    return (
      <li className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[13px] leading-relaxed text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
        <span aria-hidden>💡</span>
        <span>{filled.trimStart().slice(KB_NOTE_PREFIX.length).trim()}</span>
      </li>
    );
  }
  return (
    <li className="group flex items-start gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2.5 dark:border-zinc-700 dark:bg-zinc-900">
      <p className="flex-1 text-[15px] leading-relaxed text-zinc-900 dark:text-zinc-100">{filled}</p>
      <button
        type="button"
        aria-label="Sao chép câu này"
        className="mt-0.5 shrink-0 rounded p-1 text-zinc-400 opacity-0 transition hover:bg-zinc-100 hover:text-zinc-700 group-hover:opacity-100 focus:opacity-100 dark:hover:bg-zinc-800"
        onClick={() => {
          void navigator.clipboard?.writeText(filled).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1200);
          });
        }}
      >
        {copied ? <Check className="h-4 w-4 text-emerald-600" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
      </button>
    </li>
  );
}
