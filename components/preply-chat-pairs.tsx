"use client";

import { useState, type ReactNode } from "react";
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

/** Tutor (teacher bubble) first, then student — same layout as Pre-trial on chat pairs. */
export function PreplyPretrialPairPreview({
  teacherText,
  studentText,
}: {
  teacherText: string;
  studentText: string;
}) {
  const messages: Message[] = [
    { role: "teacher", text: teacherText },
    { role: "student", text: studentText },
  ];
  return <ChatThread messages={messages} />;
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
  aboveControls,
}: {
  title: string;
  thread: Thread | null;
  loading: boolean;
  error: string | null;
  onShuffle: () => void;
  buttonLabel: string;
  buttonClass: string;
  /** Rendered under the title (e.g. Session 2 duration picker). */
  aboveControls?: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-center text-base font-semibold text-zinc-700 dark:text-zinc-300">
        {title}
      </h2>
      {aboveControls}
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
        <div
          className="min-h-[160px] rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/60"
          aria-hidden
        />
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

function SubjectSelect({
  id,
  subject,
  onSubjectChange,
}: {
  id: string;
  subject: Subject;
  onSubjectChange: (subject: Subject) => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-2">
      <label
        htmlFor={id}
        className="text-sm font-medium text-zinc-700 dark:text-zinc-300"
      >
        Subject
      </label>
      <select
        id={id}
        value={subject}
        onChange={(e) => onSubjectChange(e.target.value as Subject)}
        className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm transition focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-zinc-300 dark:focus:ring-zinc-300/20"
      >
        {SUBJECT_VALUES.map((value) => (
          <option key={value} value={value}>
            {SUBJECT_DROPDOWN_LABELS[value] ?? SUBJECT_LABELS[value]}
          </option>
        ))}
      </select>
    </div>
  );
}

function Session2DurationToggle({
  value,
  onChange,
}: {
  value: 3000 | 6600;
  onChange: (next: 3000 | 6600) => void;
}) {
  const options: { sec: 3000 | 6600; label: string }[] = [
    { sec: 3000, label: "50 min" },
    { sec: 6600, label: "1h 50" },
  ];
  return (
    <div
      className="mx-auto w-full max-w-md"
      role="radiogroup"
      aria-label="Session 2 lesson length"
    >
      <p className="mb-2 text-center text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500 dark:text-zinc-400">
        Lesson length
      </p>
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-emerald-200/90 bg-gradient-to-b from-emerald-50/90 to-emerald-100/50 p-1.5 shadow-inner dark:border-emerald-800/80 dark:from-emerald-950/50 dark:to-emerald-950/30">
        {options.map((o) => {
          const selected = value === o.sec;
          return (
            <button
              key={o.sec}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(o.sec)}
              className={`rounded-xl px-3 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-zinc-900 ${
                selected
                  ? "bg-emerald-600 text-white shadow-md ring-1 ring-emerald-700/30 dark:bg-emerald-500 dark:ring-emerald-400/20"
                  : "bg-white/70 text-emerald-900 hover:bg-white dark:bg-zinc-900/60 dark:text-emerald-100 dark:hover:bg-zinc-800/80"
              }`}
            >
              <span className="block text-sm font-semibold tabular-nums">
                {o.label}
              </span>
              <span
                className={`mt-0.5 block text-[11px] font-normal tabular-nums leading-tight ${
                  selected
                    ? "text-emerald-100/90"
                    : "text-emerald-700/80 dark:text-emerald-300/70"
                }`}
              >
                Scenario {formatMmSs(o.sec)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function PreplyChatPairs() {
  const [subject, setSubject] = useState<Subject>("english_general");
  const [session2DurationSec, setSession2DurationSec] = useState<3000 | 6600>(
    3000,
  );

  const trial = useChatLoader("trial");
  const session2 = useChatLoader("session2");

  return (
    <section className="mx-auto w-full max-w-3xl space-y-10 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
      <h1 className="text-center text-xl font-semibold text-zinc-900 dark:text-zinc-50">
        Preply chat playground
      </h1>

      <SubjectSelect
        id="preply-chat-subject"
        subject={subject}
        onSubjectChange={setSubject}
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
        aboveControls={
          <Session2DurationToggle
            value={session2DurationSec}
            onChange={setSession2DurationSec}
          />
        }
      />
    </section>
  );
}
