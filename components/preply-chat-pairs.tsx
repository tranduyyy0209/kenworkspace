"use client";

type Role = "teacher" | "student";
type Message = { role: Role; text: string; atSec?: number };

export type LessonLengthMode = "trial_25" | "session_50" | "session_110";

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

function ChatThread({
  messages,
  timeAwareTimestamps,
}: {
  messages: Message[];
  /** When true, show role+time whenever `atSec` changes (in-lesson same-role bursts). */
  timeAwareTimestamps?: boolean;
}) {
  return (
    <div className="space-y-0 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-6">
      {messages.map((msg, i) => {
        const prev = messages[i - 1];
        const next = messages[i + 1];
        const timeStep =
          timeAwareTimestamps &&
          typeof msg.atSec === "number" &&
          (typeof prev?.atSec !== "number" || prev.atSec !== msg.atSec);
        const showLabel =
          !prev || prev.role !== msg.role || Boolean(timeStep);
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

/** Catalog cold outreach (student), then tutor/student pretrial Messages pair. */
export function PreplyPretrialPairPreview({
  catalogText,
  teacherText,
  studentText,
}: {
  catalogText?: string;
  teacherText: string;
  studentText: string;
}) {
  const messages: Message[] = [];
  if (catalogText?.trim()) {
    messages.push({ role: "student", text: catalogText });
  }
  messages.push(
    { role: "teacher", text: teacherText },
    { role: "student", text: studentText },
  );
  return (
    <div className="space-y-2">
      {catalogText?.trim() ? (
        <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          Catalog → tutors
        </p>
      ) : null}
      <ChatThread messages={messages} />
      {catalogText?.trim() ? (
        <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
          Then Messages: tutor → student reply
        </p>
      ) : null}
    </div>
  );
}

/** Timeline chat for trial / long session (same bubble layout as chat pairs page). */
export function PreplyInLessonThreadPreview({
  messages,
}: {
  messages: Message[];
}) {
  const timeAwareTimestamps = messages.some(
    (m) => typeof m.atSec === "number",
  );
  return (
    <ChatThread
      messages={messages}
      timeAwareTimestamps={timeAwareTimestamps}
    />
  );
}

function formatMmSs(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}
