"use client";

import { useState } from "react";
import { Loader2, Shuffle } from "lucide-react";
import {
  SUBJECT_LABELS,
  SUBJECT_VALUES,
  type Subject,
} from "@/lib/preply-chat-scenario";

type Role = "teacher" | "student";
type Message = { role: Role; text: string; atSec?: number };
type Thread = { messages: Message[]; durationSec?: number };

type Kind = "pretrial_pair" | "trial" | "session2";

const SUBJECT_DROPDOWN_LABELS: Partial<Record<Subject, string>> = {
  english_general: "English — general",
  english_exam: "English — exam prep (IELTS / TOEFL)",
  vietnamese: "Vietnamese",
  accounting: "Accounting (financial, managerial, bookkeeping)",
  art_music: "Art / Music",
  computer_science: "Computer Science",
};

async function fetchThread(
  kind: Kind,
  subject: Subject,
  opts?: { session2DurationSec?: 3000 | 6600 },
): Promise<Thread> {
  const res = await fetch("/api/preply-chat-pair", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, subject, ...opts }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(data?.error || "Could not generate chat");
  }
  return (await res.json()) as Thread;
}

function MessageBubble({
  message,
  showLabel,
  isLastInGroup,
}: {
  message: Message;
  showLabel: boolean;
  isLastInGroup: boolean;
}) {
  const isTeacher = message.role === "teacher";
  const timeLabel =
    typeof message.atSec === "number" ? formatMmSs(message.atSec) : null;
  return (
    <div
      className={`flex w-full flex-col ${isTeacher ? "items-start" : "items-end"}`}
    >
      {showLabel ? (
        <div className="mb-1 flex items-center gap-2 px-1">
          <span
            className={`text-[11px] font-medium uppercase tracking-wide ${
              isTeacher
                ? "text-zinc-500 dark:text-zinc-400"
                : "text-blue-600 dark:text-blue-400"
            }`}
          >
            {isTeacher ? "Teacher" : "Student"}
          </span>
          {timeLabel ? (
            <span className="text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
              {timeLabel}
            </span>
          ) : null}
        </div>
      ) : null}
      <div
        className={`max-w-[80%] whitespace-pre-wrap break-words px-4 py-2.5 text-sm leading-relaxed shadow-sm ${
          isTeacher
            ? "rounded-2xl rounded-bl-md bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100"
            : "rounded-2xl rounded-br-md bg-blue-600 text-white dark:bg-blue-500"
        } ${!isLastInGroup ? "mb-0.5" : "mb-3"}`}
      >
        {message.text}
      </div>
    </div>
  );
}

function ChatThread({ messages }: { messages: Message[] }) {
  return (
    <div className="space-y-0 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-6">
      {messages.map((msg, i) => {
        const prev = messages[i - 1];
        const next = messages[i + 1];
        const showLabel = !prev || prev.role !== msg.role;
        const isLastInGroup = !next || next.role !== msg.role;
        return (
          <MessageBubble
            key={i}
            message={msg}
            showLabel={showLabel}
            isLastInGroup={isLastInGroup}
          />
        );
      })}
    </div>
  );
}

function formatMmSs(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function ThreadSection({
  title,
  thread,
  loading,
  error,
  onShuffle,
  buttonLabel,
  buttonClass,
}: {
  title: string;
  thread: Thread | null;
  loading: boolean;
  error: string | null;
  onShuffle: () => void;
  buttonLabel: string;
  buttonClass: string;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-center text-base font-semibold text-zinc-700 dark:text-zinc-300">
        {title}
      </h2>
      {thread?.durationSec ? (
        <p className="text-center text-xs text-zinc-500 dark:text-zinc-400">
          Timeline: {formatMmSs(0)} - {formatMmSs(thread.durationSec)}
        </p>
      ) : null}
      <div className="flex justify-center">
        <button
          type="button"
          onClick={onShuffle}
          disabled={loading}
          className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60 ${buttonClass}`}
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Shuffle className="h-4 w-4" aria-hidden />
          )}
          {buttonLabel}
        </button>
      </div>
      {error ? (
        <p className="text-center text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}
      {loading ? (
        <div className="flex min-h-[160px] items-center justify-center rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 text-sm italic text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
          Generating…
        </div>
      ) : thread ? (
        <ChatThread messages={thread.messages} />
      ) : (
        <div className="flex min-h-[160px] items-center justify-center rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 text-sm italic text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
          Click the button to render…
        </div>
      )}
    </section>
  );
}

function useChatLoader(kind: Kind) {
  const [thread, setThread] = useState<Thread | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return {
    thread,
    loading,
    error,
    load: async (
      subject: Subject,
      opts?: { session2DurationSec?: 3000 | 6600 },
    ) => {
      setLoading(true);
      setError(null);
      try {
        const next = await fetchThread(kind, subject, opts);
        setThread(next);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Generation failed");
      } finally {
        setLoading(false);
      }
    },
  };
}

export function PreplyChatPairs() {
  const [subject, setSubject] = useState<Subject>("english_general");
  const [session2DurationSec, setSession2DurationSec] = useState<3000 | 6600>(
    3000,
  );

  const pretrialPair = useChatLoader("pretrial_pair");
  const trial = useChatLoader("trial");
  const session2 = useChatLoader("session2");

  return (
    <section className="mx-auto w-full max-w-3xl space-y-10 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
      <h1 className="text-center text-xl font-semibold text-zinc-900 dark:text-zinc-50">
        Preply chat playground
      </h1>

      <div className="mx-auto flex w-full max-w-md flex-col gap-2">
        <label
          htmlFor="preply-chat-subject"
          className="text-sm font-medium text-zinc-700 dark:text-zinc-300"
        >
          Subject
        </label>
        <select
          id="preply-chat-subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value as Subject)}
          className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm transition focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-zinc-300 dark:focus:ring-zinc-300/20"
        >
          {SUBJECT_VALUES.map((value) => (
            <option key={value} value={value}>
              {SUBJECT_DROPDOWN_LABELS[value] ?? SUBJECT_LABELS[value]}
            </option>
          ))}
        </select>
      </div>

      <ThreadSection
        title="Pre-trial pair"
        thread={pretrialPair.thread}
        loading={pretrialPair.loading}
        error={pretrialPair.error}
        onShuffle={() => pretrialPair.load(subject)}
        buttonLabel="Generate pre-trial pair"
        buttonClass="bg-zinc-700 hover:bg-zinc-800"
      />

      <ThreadSection
        title="Trial lesson"
        thread={trial.thread}
        loading={trial.loading}
        error={trial.error}
        onShuffle={() => trial.load(subject)}
        buttonLabel="Generate trial lesson chat"
        buttonClass="bg-blue-600 hover:bg-blue-700"
      />

      <ThreadSection
        title="Session 2"
        thread={session2.thread}
        loading={session2.loading}
        error={session2.error}
        onShuffle={() => session2.load(subject, { session2DurationSec })}
        buttonLabel={`Generate session 2 chat (${formatMmSs(session2DurationSec)})`}
        buttonClass="bg-emerald-600 hover:bg-emerald-700"
      />

      <div className="mx-auto w-full max-w-md">
        <label className="mb-2 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Session 2 duration
        </label>
        <select
          value={session2DurationSec}
          onChange={(e) =>
            setSession2DurationSec(Number(e.target.value) as 3000 | 6600)
          }
          className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm transition focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-zinc-300 dark:focus:ring-zinc-300/20"
        >
          <option value={3000}>50 minutes</option>
          <option value={6600}>1 hour 50 minutes</option>
        </select>
      </div>
    </section>
  );
}
