"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { authFetch } from "@/lib/auth-context";
import type { IeltsHubSkill } from "@/lib/ielts-hub-types";

type HistoryEntry = {
  setId: string;
  testId: string;
  setLabel: string;
  testLabel: string;
  correctCount: number;
  totalCount: number;
  band: number | null;
  date: string;
};

const HISTORY_APIS: Partial<Record<IeltsHubSkill, string>> = {
  listening: "/api/listening/history",
  reading: "/api/reading/history",
};

export function IeltsHubHistoryPage({ skill }: { skill: IeltsHubSkill }) {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const apiUrl = HISTORY_APIS[skill];

  useEffect(() => {
    if (!apiUrl) {
      setLoading(false);
      return;
    }
    authFetch(apiUrl)
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load history");
        const data = await res.json();
        setEntries(Array.isArray(data) ? data : []);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Unknown error"))
      .finally(() => setLoading(false));
  }, [apiUrl]);

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <div className="flex items-center gap-3">
        <Link
          href={`/ielts/${skill}`}
          className="text-sm text-zinc-500 transition hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
        >
          ← Back
        </Link>
        <h1 className="text-2xl font-bold capitalize tracking-tight text-zinc-900 dark:text-zinc-100">
          {skill} — Attempt History
        </h1>
      </div>

      {loading ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : error ? (
        <p className="text-sm text-red-500">{error}</p>
      ) : !apiUrl ? (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-8 text-center dark:border-zinc-700 dark:bg-zinc-900">
          <p className="text-sm text-zinc-500">History is not available for {skill} yet.</p>
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-8 text-center dark:border-zinc-700 dark:bg-zinc-900">
          <p className="text-sm text-zinc-500">No attempts recorded yet.</p>
          <p className="mt-1 text-xs text-zinc-400">
            Complete a scored test to see your history here.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-700">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800/50">
                <th className="px-4 py-3 text-left font-semibold text-zinc-600 dark:text-zinc-300">
                  Date
                </th>
                <th className="px-4 py-3 text-left font-semibold text-zinc-600 dark:text-zinc-300">
                  Test
                </th>
                <th className="px-4 py-3 text-right font-semibold text-zinc-600 dark:text-zinc-300">
                  Score
                </th>
                <th className="px-4 py-3 text-right font-semibold text-zinc-600 dark:text-zinc-300">
                  Band
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {entries.map((entry, i) => (
                <tr
                  key={i}
                  className="bg-white transition hover:bg-zinc-50 dark:bg-zinc-900 dark:hover:bg-zinc-800/50"
                >
                  <td className="whitespace-nowrap px-4 py-3 text-zinc-500 dark:text-zinc-400">
                    {new Date(entry.date).toLocaleDateString("en-GB", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    })}
                  </td>
                  <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                    {entry.setLabel} · {entry.testLabel}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                    {entry.correctCount}/{entry.totalCount}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {entry.band != null ? (
                      <span className="inline-block rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                        {entry.band}
                      </span>
                    ) : (
                      <span className="text-zinc-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
