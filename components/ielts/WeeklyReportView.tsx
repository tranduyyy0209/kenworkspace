"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { authFetch, useAuth } from "@/lib/auth-context";
import type { SkillWeek, WeeklyReport } from "@/lib/ielts-weekly-report.server";

const TARGET = 6.5;

function SkillCard({ name, unit, s }: { name: string; unit: string; s: SkillWeek }) {
  const delta = s.band != null && s.prevBand != null ? Math.round((s.band - s.prevBand) * 10) / 10 : null;
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
      <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{name}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums text-zinc-900 dark:text-zinc-50">{s.band ?? "—"}</p>
      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
        {s.count} {unit}
        {delta != null && delta !== 0 ? (
          <span className={delta > 0 ? "ml-2 font-semibold text-emerald-600" : "ml-2 font-semibold text-rose-600"}>
            {delta > 0 ? `▲ +${delta}` : `▼ ${delta}`} so với tuần trước
          </span>
        ) : s.prevBand != null ? (
          <span className="ml-2">tuần trước {s.prevBand}</span>
        ) : null}
      </p>
      {s.band != null ? (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
          <div
            className={`h-full rounded-full ${s.band >= TARGET ? "bg-emerald-500" : "bg-amber-500"}`}
            style={{ width: `${Math.min(100, (s.band / 9) * 100)}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

/** The last 7 days of IELTS work (the Sunday push opens this page). */
export function WeeklyReportView() {
  const { user, isLoading } = useAuth();
  const [report, setReport] = useState<WeeklyReport | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!user) return;
    void authFetch("/api/ielts/weekly-report")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { report: WeeklyReport }) => setReport(d.report))
      .catch(() => setFailed(true));
  }, [user]);

  if (!isLoading && !user) return <p className="text-sm text-zinc-500">Đăng nhập để xem báo cáo tuần.</p>;
  if (failed) return <p className="text-sm text-rose-600">Không tải được báo cáo.</p>;
  if (!report) {
    return (
      <p className="flex items-center gap-2 text-sm text-zinc-500">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Đang tổng hợp…
      </p>
    );
  }
  const d = (iso: string) => new Date(iso).toLocaleDateString("vi-VN", { day: "numeric", month: "numeric" });

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">Tuần IELTS của bạn</h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          {d(report.from)} – {d(report.to)} · học {report.activeDays}/7 ngày · {report.dailyTasksDone} nhiệm vụ hằng ngày · mục tiêu {TARGET}
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <SkillCard name="Listening" unit="đề đã nộp" s={report.listening} />
        <SkillCard name="Reading" unit="đề đã nộp" s={report.reading} />
        <SkillCard name="Writing" unit="lần chấm" s={report.writing} />
      </div>

      <section className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Mistake log</h2>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
          {report.mistakes.added} lỗi mới · làm lại {report.review.redone} câu · ôn {report.review.cards} thẻ paraphrase · {report.review.spelling} lượt chính tả
        </p>
        {report.mistakes.top.length ? (
          <>
            <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Lỗi hay gặp nhất tuần này</p>
            <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-sm text-zinc-700 dark:text-zinc-200">
              {report.mistakes.top.map((m) => (
                <li key={m.label}>
                  {m.label} <span className="text-zinc-400">×{m.count}</span>
                </li>
              ))}
            </ol>
          </>
        ) : null}
        <Link href="/ielts/mistakes" className="mt-3 inline-block text-sm font-medium text-sky-700 hover:underline dark:text-sky-300">
          Mở Mistake log →
        </Link>
      </section>
    </div>
  );
}
