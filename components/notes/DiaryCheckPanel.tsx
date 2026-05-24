"use client";

import { Check } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { DiaryCheckResult } from "@/lib/diary-check-feedback";

type Props = {
  result: DiaryCheckResult;
  onApply?: () => void;
  applyBusy?: boolean;
};

export function DiaryCheckPanel({ result, onApply, applyBusy }: Props) {
  const { t } = useI18n();
  const styles =
    result.status === "good"
      ? "border-emerald-200/70 bg-emerald-50/70 text-emerald-950 dark:border-emerald-800/50 dark:bg-emerald-950/25 dark:text-emerald-100"
      : "border-amber-200/70 bg-amber-50/60 text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/20 dark:text-amber-100";

  const label =
    result.status === "good"
      ? t("notesDiaryCheckGood")
      : t("notesDiaryCheckIssues");

  const detailItems: Array<{ key: string; label: string; body: string }> = [];
  if (result.spelling.trim()) {
    detailItems.push({
      key: "spelling",
      label: t("flashcardSpellingNotes"),
      body: result.spelling,
    });
  }
  if (result.grammar.trim()) {
    detailItems.push({
      key: "grammar",
      label: t("flashcardGrammarNotes"),
      body: result.grammar,
    });
  }

  return (
    <div
      className={`mt-3 w-full rounded-lg border px-3 py-2.5 ${styles}`}
      role="status"
    >
      <div className="flex items-center gap-1.5">
        {result.status === "good" && (
          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
        )}
        <span className="text-[10px] font-bold uppercase tracking-wide opacity-80">
          {label}
        </span>
      </div>
      <p className="mt-1 text-sm leading-snug">{result.headline}</p>
      {(detailItems.length > 0 || result.highlights.length > 0) && (
        <div className="mt-2 space-y-1.5 rounded-md border border-current/20 bg-white/55 px-2.5 py-2 dark:bg-black/15">
          {detailItems.map((item) => (
            <p
              key={item.key}
              className="text-xs leading-relaxed text-current/90"
            >
              <span className="font-semibold">{item.label}: </span>
              {item.body}
            </p>
          ))}
          {result.highlights.length > 0 ? (
            <ul className="space-y-1 text-xs leading-relaxed text-current/90">
              <li className="font-semibold">{t("notesDiaryCheckFixes")}</li>
              {result.highlights.map((h, i) => (
                <li key={`${h.snippet}-${i}`} className="pl-2">
                  <span className="line-through opacity-75">{h.snippet}</span>
                  <span className="mx-1 opacity-60" aria-hidden>
                    →
                  </span>
                  <span className="font-medium">{h.fix}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
      {result.highlights.length > 0 && onApply ? (
        <button
          type="button"
          disabled={applyBusy}
          onClick={onApply}
          className="mt-2.5 w-full rounded-md border border-current/25 bg-white/80 px-3 py-2 text-sm font-semibold transition hover:bg-white disabled:opacity-50 dark:bg-zinc-900/50 dark:hover:bg-zinc-900/80"
        >
          {t("notesDiaryCheckApply")}
        </button>
      ) : null}
    </div>
  );
}
