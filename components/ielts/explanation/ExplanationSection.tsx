"use client";

import type { ReactNode } from "react";
import {
  BookOpen,
  CheckCircle2,
  HelpCircle,
  Quote,
  XCircle,
} from "lucide-react";

const ANSWER_STYLES: Record<string, string> = {
  TRUE: "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800/60",
  YES: "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800/60",
  FALSE: "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:ring-rose-800/60",
  NO: "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:ring-rose-800/60",
  "NOT GIVEN": "bg-amber-50 text-amber-900 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-800/50",
};

function defaultAnswerStyle(answer: string) {
  if (/^[A-H]$/.test(answer)) {
    return "bg-sky-50 text-sky-900 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:ring-sky-800/50";
  }
  return "bg-zinc-100 text-zinc-800 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-100 dark:ring-zinc-700";
}

export function ExplanationAnswerBadge({ answer }: { answer?: string }) {
  if (!answer?.trim()) return null;
  const normalized = answer.trim().toUpperCase();
  const style = ANSWER_STYLES[normalized] ?? defaultAnswerStyle(normalized);

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ring-1 ring-inset ${style}`}
    >
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
      {normalized}
    </span>
  );
}

const SECTION_META: Record<
  string,
  { title: string; icon: ReactNode; accent: string }
> = {
  evidence: {
    title: "Passage Evidence",
    icon: <BookOpen className="h-4 w-4" aria-hidden />,
    accent: "text-emerald-700 dark:text-emerald-300",
  },
  answer: {
    title: "Correct Answer",
    icon: <CheckCircle2 className="h-4 w-4" aria-hidden />,
    accent: "text-sky-700 dark:text-sky-300",
  },
  reason: {
    title: "Why this is correct",
    icon: <HelpCircle className="h-4 w-4" aria-hidden />,
    accent: "text-violet-700 dark:text-violet-300",
  },
  wrong: {
    title: "Why other choices are wrong",
    icon: <XCircle className="h-4 w-4" aria-hidden />,
    accent: "text-rose-700 dark:text-rose-300",
  },
  quote: {
    title: "Evidence quote",
    icon: <Quote className="h-4 w-4" aria-hidden />,
    accent: "text-emerald-700 dark:text-emerald-300",
  },
};

export function ExplanationSection({
  kind,
  title,
  children,
  compact = false,
}: {
  kind: keyof typeof SECTION_META;
  title?: string;
  children: ReactNode;
  compact?: boolean;
}) {
  const meta = SECTION_META[kind];
  return (
    <section className={compact ? "space-y-1.5" : "space-y-2"}>
      <div className={`flex items-center gap-1.5 text-sm font-semibold ${meta.accent}`}>
        {meta.icon}
        <span>{title ?? meta.title}</span>
      </div>
      <div className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
        {children}
      </div>
    </section>
  );
}

export function ExplanationTextWithQuotes({ text }: { text: string }) {
  const parts = splitTextWithQuotes(text);
  if (parts.length === 1 && parts[0]?.type === "text") {
    return <p className="whitespace-pre-line">{parts[0].value}</p>;
  }

  return (
    <div className="space-y-2">
      {parts.map((part, index) =>
        part.type === "quote" ? (
          <blockquote
            key={`q-${index}`}
            className="rounded-lg border-l-4 border-emerald-400/80 bg-emerald-50/70 px-3 py-2 text-sm italic text-emerald-950 dark:border-emerald-600 dark:bg-emerald-950/30 dark:text-emerald-100"
          >
            <span className="whitespace-pre-line">{part.value}</span>
          </blockquote>
        ) : (
          <p key={`t-${index}`} className="whitespace-pre-line">
            {part.value}
          </p>
        ),
      )}
    </div>
  );
}

type TextPart = { type: "text" | "quote"; value: string };

function splitTextWithQuotes(text: string): TextPart[] {
  const parts: TextPart[] = [];
  const pattern =
    /"([^"\\]|\\.)*"|(?:^|[\s(,])'([^'\n]{4,})'/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: "text", value: text.slice(lastIndex, match.index) });
    }

    const raw = match[0];
    const quoteValue = raw.startsWith('"')
      ? raw.slice(1, -1).trim()
      : (match[2] ?? raw.replace(/^[\s(,]'|'$/g, "")).trim();

    parts.push({ type: "quote", value: quoteValue });
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < text.length) {
    parts.push({ type: "text", value: text.slice(lastIndex) });
  }

  return parts.length ? parts : [{ type: "text", value: text }];
}
