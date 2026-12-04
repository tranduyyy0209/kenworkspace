"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, Copy, Square } from "lucide-react";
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

type Block = { kind: "line"; text: string; i: number } | { kind: "case"; title: string; lines: { text: string; i: number }[]; i: number };

/** "##" label + the lines under it (until the next heading) form one block. */
function toBlocks(lines: string[]): Block[] {
  const out: Block[] = [];
  let cur: Extract<Block, { kind: "case" }> | null = null;
  lines.forEach((text, i) => {
    const t = text.trimStart();
    if (t.startsWith("##")) {
      cur = { kind: "case", title: t.replace(/^#+\s*/, ""), lines: [], i };
      out.push(cur);
    } else if (t.startsWith("#")) {
      cur = null;
      out.push({ kind: "line", text, i });
    } else if (cur) cur.lines.push({ text, i });
    else out.push({ kind: "line", text, i });
  });
  return out;
}

/** Script lines where each "##" situation is a dropdown (closed by default) so long steps stay short. */
export function KbScriptLineList({
  lines,
  agentName,
  idPrefix,
  highlight = null,
}: {
  lines: string[];
  agentName: string;
  idPrefix: string;
  /** "##" title to open, light up and scroll to (`at` changes on every new request). */
  highlight?: { title: string; at: number } | null;
}) {
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const blocks = toBlocks(lines);
  const hiIdx = highlight ? (blocks.find((b) => b.kind === "case" && b.title === highlight.title)?.i ?? null) : null;
  const hiRef = useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    if (hiIdx === null) return;
    setOpen((v) => ({ ...v, [hiIdx]: true }));
    const t = window.setTimeout(() => hiRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
    return () => window.clearTimeout(t);
  }, [hiIdx, highlight?.at]);
  return (
    <ul className="flex flex-col gap-2">
      {blocks.map((b) =>
        b.kind === "line" ? (
          <KbScriptLine key={`${idPrefix}-${b.i}`} text={b.text} agentName={agentName} />
        ) : (
          <li
            key={`${idPrefix}-${b.i}`}
            ref={b.i === hiIdx ? hiRef : undefined}
            className={`flex flex-col gap-2 rounded-lg ${b.i === hiIdx ? "ring-2 ring-amber-400 ring-offset-2 dark:ring-offset-zinc-900" : ""}`}
          >
            <button
              type="button"
              aria-expanded={Boolean(open[b.i])}
              onClick={() => setOpen((v) => ({ ...v, [b.i]: !v[b.i] }))}
              className="flex items-center gap-1.5 rounded-md bg-sky-50 px-3 py-1.5 text-left text-[13px] font-semibold leading-snug text-sky-900 hover:bg-sky-100 dark:bg-sky-950/50 dark:text-sky-100 dark:hover:bg-sky-950"
            >
              <ChevronRight className={`h-4 w-4 shrink-0 transition-transform ${open[b.i] ? "rotate-90" : ""}`} aria-hidden />
              <span className="flex-1">{fillAgentName(b.title, agentName)}</span>
            </button>
            {open[b.i] && b.lines.length ? (
              <ul className="flex flex-col gap-2">
                {b.lines.map((l) => (
                  <KbScriptLine key={`${idPrefix}-${l.i}`} text={l.text} agentName={agentName} />
                ))}
              </ul>
            ) : null}
          </li>
        ),
      )}
    </ul>
  );
}
