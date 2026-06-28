"use client";

import { useState, useCallback } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import { SUBJECT_VALUES, type Subject } from "@/lib/preply-chat-scenario";
import {
  PreplyInLessonThreadPreview,
  type LessonLengthMode,
} from "@/components/preply-chat-pairs";

const SUBJECT_LABELS: Partial<Record<Subject, string>> = {
  english_general: "English — general",
  english_exam: "English — exam prep (IELTS / TOEFL)",
  vietnamese: "Vietnamese",
  math: "Math",
  biology: "Biology",
  chemistry: "Chemistry",
  physics: "Physics",
  history: "History",
  literature: "Literature",
  computer_science: "Computer Science",
  economics: "Economics",
  accounting: "Accounting",
  geography: "Geography",
  art_music: "Art / Music",
};

type InLessonMessage = {
  role: "teacher" | "student";
  text: string;
  atSec?: number;
};

const INPUT_CLASS =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-zinc-400";

export function PreplyChatView() {
  const { t } = useI18n();
  const [subject, setSubject] = useState<Subject>("english_general");
  const [lessonLength, setLessonLength] = useState<LessonLengthMode>("session_50");
  const [messages, setMessages] = useState<InLessonMessage[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generate = useCallback(async () => {
    setLoading(true);
    setError(null);
    const kind = lessonLength === "trial_25" ? "trial" : "session2";
    const session2DurationSec =
      lessonLength === "session_50"
        ? 3000
        : lessonLength === "session_110"
          ? 6600
          : undefined;
    try {
      const res = await authFetch("/api/preply-chat-pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          subject,
          lessonLengthMode: lessonLength,
          ...(session2DurationSec != null ? { session2DurationSec } : {}),
        }),
      });
      type RawBody = { messages?: { role: string; text: string; atSec?: number }[]; error?: string };
      let raw: RawBody | null = null;
      let rawText = "";
      try {
        rawText = await res.text();
        raw = JSON.parse(rawText) as RawBody;
      } catch {
        // non-JSON body (e.g. Netlify gateway timeout)
      }
      if (!res.ok) {
        const detail = raw?.error ?? (rawText.slice(0, 120).trim() || `HTTP ${res.status}`);
        setError(`Request failed (${res.status}): ${detail}`);
        return;
      }
      const msgs = raw?.messages;
      if (!Array.isArray(msgs) || msgs.length < 2) {
        setError("Invalid response");
        return;
      }
      const normalized: InLessonMessage[] = msgs
        .filter(
          (m) =>
            (m.role === "teacher" || m.role === "student") &&
            typeof m.text === "string" &&
            m.text.trim(),
        )
        .map((m) => ({
          role: m.role as "teacher" | "student",
          text: m.text,
          ...(typeof m.atSec === "number" ? { atSec: m.atSec } : {}),
        }));
      setMessages(normalized);
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }, [subject, lessonLength]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="preply-chat-subject"
            className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400"
          >
            Subject
          </label>
          <select
            id="preply-chat-subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value as Subject)}
            disabled={loading}
            className={INPUT_CLASS}
          >
            {SUBJECT_VALUES.map((v) => (
              <option key={v} value={v}>
                {SUBJECT_LABELS[v] ?? v}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label
            htmlFor="preply-chat-length"
            className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400"
          >
            Lesson length
          </label>
          <select
            id="preply-chat-length"
            value={lessonLength}
            onChange={(e) => setLessonLength(e.target.value as LessonLengthMode)}
            disabled={loading}
            className={INPUT_CLASS}
          >
            <option value="trial_25">{t("preplyChatLenTrial25")}</option>
            <option value="session_50">{t("preplyChatLenSession50")}</option>
            <option value="session_110">{t("preplyChatLenSession110")}</option>
          </select>
        </div>
      </div>

      <button
        type="button"
        onClick={() => void generate()}
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : messages ? (
          <RefreshCw className="h-4 w-4" />
        ) : null}
        {loading ? "Generating…" : messages ? "Regenerate" : "Generate chat"}
      </button>

      {error ? (
        <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
      ) : null}

      {messages ? <PreplyInLessonThreadPreview messages={messages} /> : null}
    </div>
  );
}
