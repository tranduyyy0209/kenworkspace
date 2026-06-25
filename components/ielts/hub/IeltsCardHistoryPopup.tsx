"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { authFetch } from "@/lib/auth-context";
import { isListeningQuestionCorrect } from "@/lib/listening-choose-two-score";
import type { IeltsHubCard } from "@/lib/ielts-hub-types";
import type { IeltsHubSkill } from "@/lib/ielts-hub-types";

type HistoryEntry = {
  setLabel: string;
  testLabel: string;
  correctCount: number;
  totalCount: number;
  band: number | null;
  date: string;
  answers: Record<string, string> | null;
};

const HISTORY_API: Partial<Record<IeltsHubSkill, string>> = {
  listening: "/api/listening/history",
  reading: "/api/reading/history",
};

function bandColor(band: number | null) {
  if (band == null) return "text-zinc-400";
  if (band >= 7.5) return "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300";
  if (band >= 6) return "bg-lime-100 text-lime-800 dark:bg-lime-900/40 dark:text-lime-300";
  return "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300";
}

function AnswerGrid({
  answers,
  setId,
  testId,
}: {
  answers: Record<string, string>;
  setId: string;
  testId: string;
}) {
  const [correctAnswers, setCorrectAnswers] = useState<Record<number, string | string[]> | undefined>(undefined);
  useEffect(() => {
    fetch(`/api/listening/test?setId=${encodeURIComponent(setId)}&testId=${encodeURIComponent(testId)}`)
      .then((r) => r.ok ? r.json() : null)
      .then((d) => { if (d?.testData?.correctAnswers) setCorrectAnswers(d.testData.correctAnswers); })
      .catch(() => {});
  }, [setId, testId]);

  const parsed: Record<number, string> = {};
  for (const [k, v] of Object.entries(answers)) {
    const n = Number(k);
    if (Number.isFinite(n)) parsed[n] = v;
  }

  return (
    <div className="mt-2 grid grid-cols-10 gap-1">
      {Array.from({ length: 40 }, (_, i) => i + 1).map((q) => {
        const userAns = parsed[q] ?? "";
        const hasAnswer = userAns.trim() !== "";
        let correct: boolean | null = null;
        if (correctAnswers && correctAnswers[q] !== undefined && hasAnswer) {
          correct = isListeningQuestionCorrect(q, parsed, correctAnswers, []);
        }
        return (
          <div
            key={q}
            title={`Q${q}: ${hasAnswer ? userAns : "—"}`}
            className={`flex h-6 w-full items-center justify-center rounded text-[10px] font-bold transition ${
              correct === true
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300"
                : correct === false
                  ? "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300"
                  : "bg-zinc-100 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-500"
            }`}
          >
            {q}
          </div>
        );
      })}
    </div>
  );
}

export function IeltsCardHistoryPopup({
  card,
  skill,
  onClose,
}: {
  card: IeltsHubCard;
  skill: IeltsHubSkill;
  onClose: () => void;
}) {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  const ids = card.id.split("|");
  const setId = ids[1] ?? "";
  const testId = ids[2] ?? "";
  const apiBase = HISTORY_API[skill];
  const cardPart = "part" in card ? card.part : undefined;
  const isFullTest = card.kind === "full";

  useEffect(() => {
    if (!apiBase || !setId || !testId) { setLoading(false); return; }
    const params: Record<string, string> = { setId, testId };
    if (isFullTest) params.fullTest = "1";
    else if (cardPart) params.part = String(cardPart);
    const q = new URLSearchParams(params);
    authFetch(`${apiBase}?${q}`)
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        setEntries(Array.isArray(data) ? data : []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [apiBase, setId, testId, isFullTest, cardPart]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={(e) => { if (e.target === overlayRef.current) onClose(); }}
    >
      <div
        className="flex w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-zinc-900"
        style={{ maxHeight: "min(640px, 88vh)" }}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-zinc-200 px-5 py-4 dark:border-zinc-700">
          <div>
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 capitalize">{skill}</p>
            <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              {card.tag} · {card.kind === "full" ? card.testLabel : card.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* History */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            Attempt history
          </p>

          {loading ? (
            <p className="py-6 text-center text-sm text-zinc-400">Loading…</p>
          ) : !apiBase ? (
            <p className="py-6 text-center text-sm text-zinc-400">History not available for {skill}.</p>
          ) : entries.length === 0 ? (
            <p className="py-6 text-center text-sm text-zinc-400">No recorded attempts yet.</p>
          ) : (
            <div className="space-y-2">
              {entries.map((entry, i) => (
                <div key={i} className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-700">
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition"
                    onClick={() => setExpandedIdx(expandedIdx === i ? null : i)}
                  >
                    <span className="min-w-[90px] text-sm text-zinc-500 dark:text-zinc-400">
                      {new Date(entry.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                    </span>
                    <span className="flex-1 tabular-nums font-semibold text-zinc-900 dark:text-zinc-100">
                      {entry.correctCount}/{entry.totalCount}
                    </span>
                    {entry.band != null ? (
                      <span className={`rounded px-2 py-0.5 text-xs font-bold ${bandColor(entry.band)}`}>
                        Band {entry.band}
                      </span>
                    ) : (
                      <span className="text-xs text-zinc-400">—</span>
                    )}
                    <svg
                      className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform ${expandedIdx === i ? "rotate-180" : ""}`}
                      viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden
                    >
                      <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>

                  {expandedIdx === i && (
                    <div className="border-t border-zinc-100 px-4 pb-4 dark:border-zinc-800">
                      {entry.answers && skill === "listening" ? (
                        <AnswerGrid answers={entry.answers} setId={setId} testId={testId} />
                      ) : (
                        <p className="mt-3 text-xs text-zinc-400">No answer detail stored for this attempt.</p>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-zinc-200 px-5 py-3 dark:border-zinc-700">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 transition hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            Close
          </button>
          <Link
            href={`${card.href}?retake=1`}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            Retake
          </Link>
        </div>
      </div>
    </div>
  );
}
