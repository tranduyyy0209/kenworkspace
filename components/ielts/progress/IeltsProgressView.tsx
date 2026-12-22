"use client";

import { Fragment, useCallback, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowUpRight, Check, ClipboardCheck, Loader2, StickyNote } from "lucide-react";
import { useAuthModal } from "@/lib/auth-context";
import {
  CHECKLIST_CAMS,
  CHECKLIST_SKILLS,
  CHECKLIST_TESTS,
  PART_QUESTIONS,
  cellKey,
  isScoredByCount,
  partCount,
  partLabel,
  resolvePartCell,
  setIdOf,
  skillTotal,
  testIdOf,
  type ChecklistSkill,
  type PartCell,
  type SkillTotal,
  partHref,
} from "@/lib/ielts-checklist/model";
import { btnPrimary, btnSecondary } from "@/components/ielts/mistakes/mistake-ui";
import { useIeltsChecklist } from "@/components/ielts/progress/use-ielts-checklist";
import { ProgressCellEditor, type EditorTarget } from "@/components/ielts/progress/ProgressCellEditor";
import { useProgressT } from "@/components/ielts/progress/progress-i18n";

/** Column colours per skill (done cell, header, progress bar). */
const SKILL_STYLE: Record<ChecklistSkill, { done: string; head: string; bar: string; card: string }> = {
  reading: {
    done: "bg-emerald-500 text-white border-emerald-500 dark:bg-emerald-500",
    head: "text-emerald-700 dark:text-emerald-300",
    bar: "bg-emerald-500",
    card: "border-emerald-300 bg-emerald-50/70 ring-1 ring-emerald-300 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:ring-emerald-500/40",
  },
  listening: {
    done: "bg-amber-500 text-white border-amber-500 dark:bg-amber-500",
    head: "text-amber-700 dark:text-amber-300",
    bar: "bg-amber-500",
    card: "border-amber-300 bg-amber-50/70 ring-1 ring-amber-300 dark:border-amber-500/40 dark:bg-amber-500/10 dark:ring-amber-500/40",
  },
  speaking: {
    done: "bg-sky-500 text-white border-sky-500 dark:bg-sky-500",
    head: "text-sky-700 dark:text-sky-300",
    bar: "bg-sky-500",
    card: "border-sky-300 bg-sky-50/70 ring-1 ring-sky-300 dark:border-sky-500/40 dark:bg-sky-500/10 dark:ring-sky-500/40",
  },
  writing: {
    done: "bg-rose-500 text-white border-rose-500 dark:bg-rose-500",
    head: "text-rose-700 dark:text-rose-300",
    bar: "bg-rose-500",
    card: "border-rose-300 bg-rose-50/70 ring-1 ring-rose-300 dark:border-rose-500/40 dark:bg-rose-500/10 dark:ring-rose-500/40",
  },
};

const SKILL_SHORT: Record<ChecklistSkill, string> = { reading: "R", listening: "L", speaking: "S", writing: "W" };

type Tip = { rect: DOMRect; lines: string[] };

type TestRow = {
  cam: number;
  test: number;
  setId: string;
  testId: string;
  cells: Record<ChecklistSkill, PartCell[]>;
  totals: Record<ChecklistSkill, SkillTotal | null>;
  notes: Record<ChecklistSkill, string>;
};

function formatTotal(total: SkillTotal): { main: string; sub: string } {
  return total.kind === "count"
    ? { main: `${total.correct}/${total.total}`, sub: total.band != null ? total.band.toFixed(1) : "" }
    : { main: total.band.toFixed(1), sub: "" };
}

export function IeltsProgressView() {
  const api = useIeltsChecklist();
  const { openAuthModal } = useAuthModal();
  const { t, skill: skillName } = useProgressT();
  // Start with Reading only; the other skills are one tap away.
  const [shown, setShown] = useState<Record<ChecklistSkill, boolean>>({
    reading: true,
    listening: false,
    speaking: false,
    writing: false,
  });
  // The last skill shown cannot be hidden.
  const toggleSkill = (skill: ChecklistSkill) =>
    setShown((s) => ({
      ...s,
      [skill]: !s[skill] || CHECKLIST_SKILLS.every((k) => k === skill || !s[k]),
    }));
  const [tip, setTip] = useState<Tip | null>(null);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const closeEditor = useCallback(() => setEditor(null), []);

  const rows = useMemo((): TestRow[] => {
    const out: TestRow[] = [];
    for (const cam of CHECKLIST_CAMS) {
      for (const test of CHECKLIST_TESTS) {
        const setId = setIdOf(cam);
        const testId = testIdOf(test);
        const cells = {} as TestRow["cells"];
        const totals = {} as TestRow["totals"];
        const notes = {} as TestRow["notes"];
        for (const skill of CHECKLIST_SKILLS) {
          cells[skill] = Array.from({ length: partCount(skill) }, (_, i) => {
            const key = cellKey(setId, testId, skill, i + 1);
            return resolvePartCell(api.entryMap.get(key));
          });
          totals[skill] = skillTotal(skill, cells[skill]);
          notes[skill] = api.entryMap.get(cellKey(setId, testId, skill, 0))?.note ?? "";
        }
        out.push({ cam, test, setId, testId, cells, totals, notes });
      }
    }
    return out;
  }, [api.entryMap]);

  const summary = useMemo(
    () =>
      CHECKLIST_SKILLS.map((skill) => {
        const total = rows.length * partCount(skill);
        const done = rows.reduce((n, r) => n + r.cells[skill].filter((c) => c.done).length, 0);
        const full = rows.filter((r) => r.cells[skill].every((c) => c.done)).length;
        return { skill, done, total, full };
      }),
    [rows],
  );

  const skills = CHECKLIST_SKILLS.filter((s) => shown[s]);
  const visibleRows = rows;

  const showTip = (el: HTMLElement, lines: string[]) => setTip({ rect: el.getBoundingClientRect(), lines });

  const partTip = (row: TestRow, skill: ChecklistSkill, part: number, cell: PartCell): string[] => {
    const head = `Cam ${row.cam} · ${t("test", { n: row.test })} · ${skillName(skill)} ${partLabel(skill, part)}`;
    const lines = [head];
    if (!cell.done) lines.push(t("notDone"));
    else if (isScoredByCount(skill) && cell.correct != null)
      lines.push(t("scoreLine", { correct: cell.correct, total: PART_QUESTIONS[skill][part - 1] }));
    else if (!isScoredByCount(skill) && cell.band != null) lines.push(t("bandLine", { band: cell.band.toFixed(1) }));
    else lines.push(t("doneNoScore"));
    if (cell.note) lines.push(`“${cell.note}”`);
    return lines;
  };

  const totalTip = (row: TestRow, skill: ChecklistSkill): string[] => {
    const lines = [`Cam ${row.cam} · ${t("test", { n: row.test })} · ${skillName(skill)}`];
    const total = row.totals[skill];
    if (total) {
      lines.push(
        total.kind === "count"
          ? `${t("scoreLine", { correct: total.correct, total: total.total })}${total.band != null ? ` · ${t("bandLine", { band: total.band.toFixed(1) })}` : ""}`
          : t("bandLine", { band: total.band.toFixed(1) }),
      );
    } else {
      const left = row.cells[skill].filter((c) => !c.done).length;
      lines.push(left > 0 ? t("partsLeft", { n: left }) : t("needScores"));
    }
    if (row.notes[skill]) lines.push(`“${row.notes[skill]}”`);
    lines.push(t("totalHint"));
    return lines;
  };

  const openEditor = (el: HTMLElement, row: TestRow, skill: ChecklistSkill, part: number) => {
    setTip(null);
    const cell: PartCell =
      part === 0
        ? { done: false, correct: null, band: null, note: row.notes[skill] }
        : row.cells[skill][part - 1];
    setEditor({
      setId: row.setId,
      testId: row.testId,
      cam: row.cam,
      test: row.test,
      skill,
      part,
      cell,
      anchor: el.getBoundingClientRect(),
    });
  };

  if (api.state === "signed_out") {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-700 dark:bg-zinc-900">
        <p className="text-sm text-zinc-600 dark:text-zinc-300">{t("signedOut")}</p>
        <button type="button" className={`${btnPrimary} mt-4`} onClick={() => openAuthModal()}>
          {t("logIn")}
        </button>
      </div>
    );
  }
  if (api.state === "loading") {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-zinc-500">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {t("loading")}
      </div>
    );
  }
  if (api.state === "missing_table") {
    const [before, after] = t("missingTableBody").split("{file}");
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
        <p className="font-semibold">{t("missingTableTitle")}</p>
        <p className="mt-1">
          {before}
          <code className="rounded bg-white/70 px-1 dark:bg-black/30">scripts/sql/ielts_test_checklist.sql</code>
          {after}
        </p>
      </div>
    );
  }
  if (api.state === "error") {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-700 dark:bg-zinc-900">
        <p className="text-sm text-zinc-600 dark:text-zinc-300">{t("loadFailed")}</p>
        <button type="button" className={`${btnSecondary} mt-4`} onClick={() => void api.reload()}>
          {t("retry")}
        </button>
      </div>
    );
  }

  const cellBtn =
    "relative mx-auto flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border text-[11px] font-bold tabular-nums transition hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400";

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-500/25">
          <ClipboardCheck className="h-4 w-4" aria-hidden />
        </span>
        <h1 className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-lg">{t("title")}</h1>
        <Link
          href="/ielts/weekly"
          className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-500/10"
        >
          Báo cáo tuần <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>

      {/* Per-skill progress; click a card to show / hide that skill in the table. */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {summary.map(({ skill, done, total, full }) => (
          <button
            key={skill}
            type="button"
            onClick={() => toggleSkill(skill)}
            aria-pressed={shown[skill]}
            className={`cursor-pointer rounded-xl border p-3 text-left transition ${
              shown[skill]
                ? SKILL_STYLE[skill].card
                : "border-zinc-200 bg-white opacity-70 hover:opacity-100 dark:border-zinc-700 dark:bg-zinc-900"
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className={`text-sm font-semibold ${SKILL_STYLE[skill].head}`}>{skillName(skill)}</span>
              <span className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                {t("partsDone", { done, total })}
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
              <div
                className={`h-full rounded-full ${SKILL_STYLE[skill].bar}`}
                style={{ width: `${total ? (done / total) * 100 : 0}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">{t("testsDone", { n: full })}</p>
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
        <table className="w-full min-w-max border-collapse text-sm">
          <thead>
            <tr className="border-b border-zinc-100 dark:border-zinc-800">
              <th rowSpan={2} className="sticky left-0 z-10 bg-white px-3 py-2 text-left text-xs font-semibold text-zinc-500 dark:bg-zinc-900">
                Cambridge
              </th>
              {skills.map((skill) => (
                <th
                  key={skill}
                  colSpan={partCount(skill) + 1}
                  className={`border-l border-zinc-100 px-2 pt-2 text-center text-xs font-bold uppercase tracking-wide dark:border-zinc-800 ${SKILL_STYLE[skill].head}`}
                >
                  <span className="sm:hidden">{SKILL_SHORT[skill]}</span>
                  <span className="hidden sm:inline">{skillName(skill)}</span>
                </th>
              ))}
            </tr>
            <tr className="border-b border-zinc-200 dark:border-zinc-700">
              {skills.map((skill) => (
                <Fragment key={skill}>
                  {Array.from({ length: partCount(skill) }, (_, i) => (
                    <th
                      key={i}
                      className={`px-1 pb-2 text-center text-[11px] font-semibold text-zinc-400 ${i === 0 ? "border-l border-zinc-100 dark:border-zinc-800" : ""}`}
                    >
                      {partLabel(skill, i + 1)}
                    </th>
                  ))}
                  <th className="px-2 pb-2 text-center text-[11px] font-semibold text-zinc-400">{t("total")}</th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, idx) => {
              const firstOfCam = idx === 0 || visibleRows[idx - 1].cam !== row.cam;
              return (
                <tr
                  key={`${row.setId}-${row.testId}`}
                  className={`group hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 ${
                    firstOfCam && idx > 0 ? "border-t border-zinc-200 dark:border-zinc-700" : ""
                  }`}
                >
                  <td className="sticky left-0 z-10 whitespace-nowrap bg-white px-3 py-1.5 dark:bg-zinc-900">
                    <span className={`text-sm font-semibold text-zinc-800 dark:text-zinc-100 ${firstOfCam ? "" : "invisible"}`}>
                      Cam {row.cam}
                    </span>
                    <span className="ml-2 text-xs text-zinc-500 dark:text-zinc-400">{t("test", { n: row.test })}</span>
                  </td>
                  {skills.map((skill) => {
                    const total = row.totals[skill];
                    const doneCount = row.cells[skill].filter((c) => c.done).length;
                    const shownTotal = total ? formatTotal(total) : null;
                    return (
                      <Fragment key={skill}>
                        {row.cells[skill].map((cell, i) => (
                          <td
                            key={i}
                            className={`px-1 py-1.5 text-center ${i === 0 ? "border-l border-zinc-100 dark:border-zinc-800" : ""}`}
                          >
                            <span className="relative inline-flex">
                            <button
                              type="button"
                              className={`${cellBtn} ${
                                cell.done
                                  ? SKILL_STYLE[skill].done
                                  : "border-zinc-300 bg-white hover:border-zinc-400 dark:border-zinc-600 dark:bg-zinc-900"
                              }`}
                              aria-label={partTip(row, skill, i + 1, cell).join(". ")}
                              onMouseEnter={(e) => showTip(e.currentTarget, partTip(row, skill, i + 1, cell))}
                              onMouseLeave={() => setTip(null)}
                              onFocus={(e) => showTip(e.currentTarget, partTip(row, skill, i + 1, cell))}
                              onBlur={() => setTip(null)}
                              onClick={(e) => openEditor(e.currentTarget, row, skill, i + 1)}
                            >
                              {cell.done ? <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden /> : null}
                              {cell.done && (cell.correct != null || cell.band != null || cell.note) ? (
                                <span
                                  className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-zinc-800 ring-1 ring-white dark:bg-white dark:ring-zinc-900"
                                  aria-hidden
                                />
                              ) : null}
                            </button>
                            {/* Straight to this part of the test (shows on row hover). */}
                            <a
                              href={partHref(skill, row.setId, row.testId, i + 1)}
                              className="absolute left-full top-1/2 ml-0.5 -translate-y-1/2 rounded p-0.5 text-zinc-400 opacity-0 transition-opacity hover:bg-zinc-200 hover:text-zinc-800 focus:opacity-100 group-hover:opacity-100 dark:hover:bg-zinc-700 dark:hover:text-zinc-100"
                              aria-label={t("openPart", { part: `Cam ${row.cam} ${t("test", { n: row.test })} ${partLabel(skill, i + 1)}` })}
                              title={t("openPart", { part: partLabel(skill, i + 1) })}
                            >
                              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                            </a>
                            </span>
                          </td>
                        ))}
                        <td className="px-2 py-1.5 text-center">
                          <button
                            type="button"
                            className="inline-flex min-w-[3.25rem] cursor-pointer flex-col items-center rounded-md px-1.5 py-0.5 leading-tight hover:bg-zinc-100 dark:hover:bg-zinc-800"
                            onMouseEnter={(e) => showTip(e.currentTarget, totalTip(row, skill))}
                            onMouseLeave={() => setTip(null)}
                            onFocus={(e) => showTip(e.currentTarget, totalTip(row, skill))}
                            onBlur={() => setTip(null)}
                            onClick={(e) => openEditor(e.currentTarget, row, skill, 0)}
                            aria-label={totalTip(row, skill).join(". ")}
                          >
                            {shownTotal ? (
                              <>
                                <span className={`text-xs font-bold tabular-nums ${SKILL_STYLE[skill].head}`}>
                                  {shownTotal.main}
                                </span>
                                {shownTotal.sub ? (
                                  <span className="text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400">
                                    {shownTotal.sub}
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              <span className="text-[11px] tabular-nums text-zinc-300 dark:text-zinc-600">
                                {doneCount}/{partCount(skill)}
                              </span>
                            )}
                            {row.notes[skill] ? (
                              <StickyNote className="mt-0.5 h-3 w-3 text-amber-500" aria-hidden />
                            ) : null}
                          </button>
                        </td>
                      </Fragment>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {tip
        ? createPortal(
            <div
              role="tooltip"
              style={{
                top: Math.max(8, tip.rect.top - 8),
                left: Math.min(Math.max(8, tip.rect.left + tip.rect.width / 2), window.innerWidth - 8),
              }}
              className="pointer-events-none fixed z-[9999] max-w-[16rem] -translate-x-1/2 -translate-y-full rounded-lg bg-zinc-900 px-2.5 py-1.5 text-[11px] leading-relaxed text-white shadow-lg dark:bg-zinc-100 dark:text-zinc-900"
            >
              {tip.lines.map((l, i) => (
                <p key={i} className={i === 0 ? "font-semibold" : "opacity-90"}>
                  {l}
                </p>
              ))}
            </div>,
            document.body,
          )
        : null}

      {editor ? <ProgressCellEditor target={editor} onSave={api.save} onClose={closeEditor} /> : null}
    </div>
  );
}
