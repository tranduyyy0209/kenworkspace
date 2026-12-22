"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, HelpCircle, Loader2, Search } from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import { resolveTask1ImageForFeedback } from "@/lib/writing-task1-chart/storage";
import type { Task1DataCheckResult } from "@/lib/writing-task1-data-check";

const COPY = {
  en: {
    button: "Check my data",
    busy: "Checking numbers against the chart…",
    tooShort: "Write at least 30 words first.",
    failed: "The check did not work. Try again in a moment.",
    allOk: "Every number and fact matches the chart.",
    wrong: "{n} wrong",
    ok: "{n} correct",
    unclear: "{n} can't be checked",
    shouldBe: "Chart shows:",
    missing: "Key features you have not mentioned",
    noImage: "The chart could not be read as an image; checked against the task text only.",
    showOk: "Show the correct ones",
  },
  vi: {
    button: "Kiểm tra số liệu",
    busy: "Đang so số liệu với biểu đồ…",
    tooShort: "Viết ít nhất 30 chữ đã nhé.",
    failed: "Chưa kiểm tra được. Thử lại sau chút nhé.",
    allOk: "Mọi số liệu và thông tin đều khớp với biểu đồ.",
    wrong: "{n} chỗ sai",
    ok: "{n} chỗ đúng",
    unclear: "{n} chỗ không kiểm tra được",
    shouldBe: "Biểu đồ ghi:",
    missing: "Đặc điểm chính bạn chưa nhắc tới",
    noImage: "Không đọc được biểu đồ dạng ảnh, chỉ so với đề bài.",
    showOk: "Xem các chỗ đúng",
  },
} as const;

/** Task 1: checks the report's numbers, years and trends against the visual, before (or instead of) full scoring. */
export function Task1DataCheck({
  prompt,
  imageUrl,
  essayHtml,
  locale,
  disabled,
}: {
  prompt: string;
  imageUrl: string | null;
  essayHtml: string;
  locale: "en" | "vi";
  disabled?: boolean;
}) {
  const c = COPY[locale];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Task1DataCheckResult | null>(null);
  const [showOk, setShowOk] = useState(false);

  const run = async () => {
    setBusy(true);
    setError("");
    setResult(null);
    setShowOk(false);
    try {
      const image = await resolveTask1ImageForFeedback(imageUrl);
      const res = await authFetch("/api/ielts-writing/task1-data-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, imageUrl: image, essayHtml, locale }),
      });
      const data = (await res.json().catch(() => ({}))) as Task1DataCheckResult & { error?: string };
      if (!res.ok) {
        setError(data.error === "essay_too_short" ? c.tooShort : c.failed);
        return;
      }
      setResult(data);
    } catch {
      setError(c.failed);
    } finally {
      setBusy(false);
    }
  };

  const wrong = result?.items.filter((i) => i.verdict === "wrong") ?? [];
  const ok = result?.items.filter((i) => i.verdict === "ok") ?? [];
  const unclear = result?.items.filter((i) => i.verdict === "unclear") ?? [];

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => void run()}
        disabled={disabled || busy}
        className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}
        {busy ? c.busy : c.button}
      </button>
      {error ? (
        <p className="mt-2 text-sm text-rose-600 dark:text-rose-400" role="alert">
          {error}
        </p>
      ) : null}
      {result ? (
        <div className="mt-3 space-y-3 rounded-xl border border-zinc-200 bg-white p-4 text-sm dark:border-zinc-700 dark:bg-zinc-900/60">
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold">
            <span className="text-rose-600 dark:text-rose-400">{c.wrong.replace("{n}", String(wrong.length))}</span>
            <span className="text-emerald-600 dark:text-emerald-400">{c.ok.replace("{n}", String(ok.length))}</span>
            {unclear.length ? <span className="text-zinc-500">{c.unclear.replace("{n}", String(unclear.length))}</span> : null}
          </p>
          {!result.usedImage ? <p className="text-xs text-amber-700 dark:text-amber-300">{c.noImage}</p> : null}
          {wrong.length === 0 && unclear.length === 0 ? (
            <p className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" aria-hidden /> {c.allOk}
            </p>
          ) : null}
          {wrong.length ? (
            <ul className="space-y-2">
              {wrong.map((i, k) => (
                <li key={k} className="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 dark:border-rose-500/30 dark:bg-rose-500/10">
                  <p className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden />
                    <span>
                      <span className="font-semibold line-through decoration-rose-400">{i.quote}</span>
                      {i.fix ? (
                        <>
                          <br />
                          <span className="text-zinc-600 dark:text-zinc-300">{c.shouldBe} </span>
                          <span className="font-semibold text-emerald-700 dark:text-emerald-300">{i.fix}</span>
                        </>
                      ) : null}
                      {i.note ? <span className="block text-xs text-zinc-500 dark:text-zinc-400">{i.note}</span> : null}
                    </span>
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
          {unclear.length ? (
            <ul className="space-y-1 text-xs text-zinc-600 dark:text-zinc-300">
              {unclear.map((i, k) => (
                <li key={k} className="flex items-start gap-1.5">
                  <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden />
                  <span>
                    <span className="font-medium">{i.quote}</span>
                    {i.note ? ` — ${i.note}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {result.missing.length ? (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{c.missing}</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-zinc-700 dark:text-zinc-200">
                {result.missing.map((m, k) => (
                  <li key={k}>{m}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {ok.length ? (
            showOk ? (
              <ul className="space-y-0.5 text-xs text-emerald-700 dark:text-emerald-300">
                {ok.map((i, k) => (
                  <li key={k}>✓ {i.quote}</li>
                ))}
              </ul>
            ) : (
              <button type="button" className="text-xs font-medium text-zinc-500 underline hover:text-zinc-800 dark:hover:text-zinc-200" onClick={() => setShowOk(true)}>
                {c.showOk}
              </button>
            )
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
