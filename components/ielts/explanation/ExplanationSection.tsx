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
  TRUE: "bg-zinc-100 text-emerald-800 ring-zinc-200 dark:bg-zinc-800 dark:text-emerald-300 dark:ring-zinc-700",
  YES: "bg-zinc-100 text-emerald-800 ring-zinc-200 dark:bg-zinc-800 dark:text-emerald-300 dark:ring-zinc-700",
  FALSE: "bg-zinc-100 text-red-700 ring-zinc-200 dark:bg-zinc-800 dark:text-red-400 dark:ring-zinc-700",
  NO: "bg-zinc-100 text-red-700 ring-zinc-200 dark:bg-zinc-800 dark:text-red-400 dark:ring-zinc-700",
  "NOT GIVEN": "bg-zinc-100 text-amber-900 ring-zinc-200 dark:bg-zinc-800 dark:text-amber-200 dark:ring-zinc-700",
};

function defaultAnswerStyle(answer: string) {
  if (/^[A-H]$/.test(answer)) {
    return "bg-zinc-100 text-zinc-800 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-100 dark:ring-zinc-700";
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
    accent: "text-zinc-700 dark:text-zinc-300",
  },
  answer: {
    title: "Correct Answer",
    icon: <CheckCircle2 className="h-4 w-4" aria-hidden />,
    accent: "text-zinc-800 dark:text-zinc-200",
  },
  reason: {
    title: "Why this is correct",
    icon: <HelpCircle className="h-4 w-4" aria-hidden />,
    accent: "text-zinc-700 dark:text-zinc-300",
  },
  wrong: {
    title: "Why other choices are wrong",
    icon: <XCircle className="h-4 w-4" aria-hidden />,
    accent: "text-zinc-600 dark:text-zinc-400",
  },
  quote: {
    title: "Evidence quote",
    icon: <Quote className="h-4 w-4" aria-hidden />,
    accent: "text-zinc-700 dark:text-zinc-300",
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
            className="rounded-lg border-l-4 border-zinc-300 bg-zinc-50 px-3 py-2 text-sm italic text-zinc-800 dark:border-zinc-600 dark:bg-zinc-800/60 dark:text-zinc-200"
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
