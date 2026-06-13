"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ChevronDown, Circle, CheckCircle2, Loader2,
  ListChecks, Sparkles, X, Pencil, Trash2, Plus, RotateCcw,
} from "lucide-react";
import { useDailyTasks, type TaskTemplate } from "./daily-tasks-context";
import { useAuth } from "@/lib/auth-context";
import { COUNTER_TASKS } from "./daily-tasks-auto-detect";
import { effectiveCounterTargetCount } from "@/lib/daily-task-counter-tasks";
import {
  YOUTUBE_LEARN_TASK_ID,
  YOUTUBE_VOCAB_COUNTER_KEY,
  YOUTUBE_WATCH_COUNTER_KEY,
  YOUTUBE_WATCH_TARGET_SECONDS,
} from "@/lib/daily-youtube-learn";
import { normalizeDailyTaskHref, taskHasNavLink } from "@/lib/daily-task-href";
import { AddDailyTaskModal } from "./add-daily-task-modal";
import { DailyTaskNavLink } from "./daily-task-nav-link";
import {
  VOCAB_AI_DAILY_HREF,
  VOCAB_AI_TASK_ID,
} from "@/lib/vocab-ai-daily";
import { requestOpenVocabGatePopup } from "@/lib/vocab-gate-open";
import { formatDailyTaskCounter } from "@/lib/daily-task-counter-format";
import { getDailyDayProgress } from "@/lib/daily-day-progress";
import { useMidnightUrgency } from "@/hooks/use-midnight-urgency";
import {
  CHESS_TASK_SET,
  countTopLevelRemaining,
  DAILY_TASK_HREF_EDITABLE_IDS,
  filterChessTasksForToday,
  filterVisibleDailyTaskTemplates,
  isChessTaskActiveToday,
  IELTS_TASK_SET,
  ONE_SHOT_DAILY_TASK_IDS,
  READING_TASK_SET,
  VOCAB_TASK_SET,
} from "@/lib/daily-task-groups";
import { GUARDIAN_HBR_READ_TASK_ID } from "@/lib/daily-guardian-hbr-read";

function templateDisplayLabel(tmpl: { id: string; label: string }, isVi: boolean): string {
  if (tmpl.id === GUARDIAN_HBR_READ_TASK_ID) {
    return isVi ? "Tin Guardian & HBR" : "Guardian & HBR";
  }
  return tmpl.label;
}

/** ── Inline edit row ─────────────────────────────────────────────────────
 * Replaces the normal row when user clicks the edit icon. Saves on Enter
 * or blur, cancels on Esc. Supports editing label and (for counter tasks)
 * targetCount. */
function EditRow({
  template,
  onSave,
  onCancel,
  isVi,
}: {
  template: TaskTemplate;
  onSave: (label: string, targetCount: number | null, href?: string) => void;
  onCancel: () => void;
  isVi: boolean;
}) {
  const [label, setLabel] = useState(template.label);
  const [href, setHref] = useState(
    taskHasNavLink(template.href) ? template.href : "",
  );
  const [count, setCount] = useState<string>(
    template.targetCount != null ? String(template.targetCount) : "",
  );
  const isCounter = template.targetCount != null;
  const isCustom = template.id.startsWith("manual_");
  const canEditHref = isCustom || DAILY_TASK_HREF_EDITABLE_IDS.has(template.id);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const commit = () => {
    const trimmed = label.trim();
    if (!trimmed) { onCancel(); return; }
    const tc = isCounter ? Math.max(1, parseInt(count, 10) || template.targetCount || 1) : null;
    const hrefPatch = canEditHref
      ? normalizeDailyTaskHref(href.trim() || null)
      : undefined;
    onSave(trimmed, tc, hrefPatch);
  };

  const deferBlurCommit = () => {
    setTimeout(() => {
      if (document.activeElement?.tagName !== "INPUT") commit();
    }, 100);
  };

  return (
    <div className="flex flex-col gap-1.5 rounded-r-xl border-l-2 border-amber-300 bg-amber-50/40 py-2 pl-8 pr-2 dark:border-amber-700/60 dark:bg-amber-900/10">
      <div className="flex items-center gap-2">
        <input
        ref={inputRef}
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          else if (e.key === "Escape") onCancel();
        }}
        onBlur={deferBlurCommit}
        maxLength={100}
        className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm focus:border-amber-400 focus:outline-none dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
        placeholder={isVi ? "Tên task" : "Task name"}
      />
      {isCounter && (
        <input
          type="number"
          min={1}
          value={count}
          onChange={(e) => setCount(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            else if (e.key === "Escape") onCancel();
          }}
          onBlur={deferBlurCommit}
          className="w-14 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm tabular-nums focus:border-amber-400 focus:outline-none dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
        />
      )}
      </div>
      {canEditHref && (
        <input
          value={href}
          onChange={(e) => setHref(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            else if (e.key === "Escape") onCancel();
          }}
          onBlur={deferBlurCommit}
          maxLength={200}
          placeholder={isVi ? "Link (tuỳ chọn), vd /flashcards" : "Link (optional), e.g. /flashcards"}
          className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-600 focus:border-amber-400 focus:outline-none dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
        />
      )}
    </div>
  );
}

export function DailyTasksSidebar({
  isOpen,
  onToggle,
  locale = "en",
}: {
  isOpen: boolean;
  onToggle: () => void;
  locale?: string;
}) {
  const { user } = useAuth();
  const {
    templates, tasks, streakStatus, loading, counters,
    markTask, unmarkTask, dismissRecoveryPrompt,
    updateTemplate, deleteTemplate, addManualTemplate, reorderTemplates, resetTemplates,
  } = useDailyTasks();
  const isVi = locale === "vi";

  const [editingId, setEditingId] = useState<string | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropOverId, setDropOverId] = useState<string | null>(null);

  const sortedTemplates = useMemo(
    () =>
      filterVisibleDailyTaskTemplates([...templates]).sort(
        (a, b) => a.sortOrder - b.sortOrder,
      ),
    [templates],
  );
  /** Excludes chess tasks hidden for today (weekday vs weekend). */
  const activeTemplates = useMemo(
    () =>
      sortedTemplates.filter(
        (t) => !CHESS_TASK_SET.has(t.id) || isChessTaskActiveToday(t.id),
      ),
    [sortedTemplates],
  );
  const readingTemplates = useMemo(
    () => sortedTemplates.filter((t) => READING_TASK_SET.has(t.id)),
    [sortedTemplates],
  );
  const ieltsTemplates = useMemo(
    () => sortedTemplates.filter((t) => IELTS_TASK_SET.has(t.id)),
    [sortedTemplates],
  );
  const chessTemplatesAll = useMemo(
    () => sortedTemplates.filter((t) => CHESS_TASK_SET.has(t.id)),
    [sortedTemplates],
  );
  const chessTemplates = useMemo(
    () => filterChessTasksForToday(chessTemplatesAll),
    [chessTemplatesAll],
  );
  const vocabTemplates = useMemo(
    () => sortedTemplates.filter((t) => VOCAB_TASK_SET.has(t.id)),
    [sortedTemplates],
  );
  const otherTemplates = useMemo(
    () =>
      sortedTemplates.filter(
        (t) =>
          !READING_TASK_SET.has(t.id) &&
          !IELTS_TASK_SET.has(t.id) &&
          !CHESS_TASK_SET.has(t.id) &&
          !VOCAB_TASK_SET.has(t.id),
      ),
    [sortedTemplates],
  );

  const urgency = useMidnightUrgency();
  const isCounterTaskDone = (tmpl: TaskTemplate) => {
    const counterCfg = COUNTER_TASKS[tmpl.id];
    const target = effectiveCounterTargetCount(tmpl.id, tmpl.targetCount);
    if (counterCfg && target != null) {
      const raw = counters[counterCfg.counterKey] ?? 0;
      if (tmpl.id === YOUTUBE_LEARN_TASK_ID) {
        const watchSec = counters[YOUTUBE_WATCH_COUNTER_KEY] ?? 0;
        return raw >= target && watchSec >= YOUTUBE_WATCH_TARGET_SECONDS;
      }
      return raw >= target;
    }
    return Boolean(tasks.find((t) => t.taskKey === tmpl.id)?.completedAt);
  };
  const doneCount = useMemo(() => {
    let n = 0;
    for (const tmpl of activeTemplates) {
      if (isCounterTaskDone(tmpl)) n += 1;
    }
    return n;
  }, [activeTemplates, tasks, counters]);
  const total = activeTemplates.length;
  const minRequired = Math.min(
    streakStatus.minRequiredTasks || total || 1,
    total || 1,
  );
  const day = useMemo(
    () => getDailyDayProgress(doneCount, total, minRequired),
    [doneCount, total, minRequired],
  );
  const topRemaining = useMemo(
    () => countTopLevelRemaining(activeTemplates, tasks, counters),
    [activeTemplates, tasks, counters],
  );
  const progressPct = day.progressPct;
  const allTasksDone = day.allTasksDone;
  const dayComplete = day.dayComplete;
  const showUrgency = !dayComplete && urgency.level !== "normal";
  const readingGroupDone =
    readingTemplates.length > 0 &&
    readingTemplates.every((tmpl) =>
      Boolean(tasks.find((t) => t.taskKey === tmpl.id)?.completedAt),
    );
  const ieltsGroupDone =
    ieltsTemplates.length > 0 &&
    ieltsTemplates.every((tmpl) => isCounterTaskDone(tmpl));
  const chessGroupDone =
    chessTemplates.length > 0 &&
    chessTemplates.every((tmpl) => isCounterTaskDone(tmpl));
  const vocabGroupDone =
    vocabTemplates.length > 0 &&
    vocabTemplates.every((tmpl) => isCounterTaskDone(tmpl));

  const rowBase =
    "group/row relative flex items-center gap-3 rounded-r-xl py-2.5 pr-4 text-base leading-snug transition-colors";
  const rowDone = (pad: string) =>
    `${pad} text-zinc-400 hover:bg-zinc-50/60 dark:text-zinc-500 dark:hover:bg-zinc-800/50`;
  const rowPending = (pad: string) =>
    `${pad} text-zinc-700 hover:bg-zinc-50/60 dark:text-zinc-300 dark:hover:bg-zinc-800/50`;

  const handleDragStart = (id: string, e: React.DragEvent) => {
    setDraggedId(id);
    e.dataTransfer.effectAllowed = "move";
    // Required for Firefox to fire dragstart.
    e.dataTransfer.setData("text/plain", id);
  };

  const handleDragOver = (id: string, e: React.DragEvent) => {
    if (!draggedId || draggedId === id) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dropOverId !== id) setDropOverId(id);
  };

  const handleDrop = (id: string, e: React.DragEvent) => {
    e.preventDefault();
    if (draggedId && draggedId !== id) {
      const ids = templates.map((t) => t.id);
      const sourceIdx = ids.indexOf(draggedId);
      const targetIdx = ids.indexOf(id);
      if (sourceIdx >= 0 && targetIdx >= 0) {
        ids.splice(sourceIdx, 1);
        ids.splice(targetIdx, 0, draggedId);
        void reorderTemplates(ids);
      }
    }
    setDraggedId(null);
    setDropOverId(null);
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDropOverId(null);
  };

  function renderTaskRow(
    tmpl: TaskTemplate,
    rowPad: string,
    draggableRow: boolean,
  ): ReactNode {
    const task = tasks.find((t) => t.taskKey === tmpl.id);
    const counterCfg = COUNTER_TASKS[tmpl.id];
    const target = effectiveCounterTargetCount(tmpl.id, tmpl.targetCount);
    const counterRaw =
      counterCfg && target != null
        ? (counters[counterCfg.counterKey] ?? 0)
        : null;
    const counterMet =
      tmpl.id === YOUTUBE_LEARN_TASK_ID && counterRaw != null && target != null
        ? counterRaw >= target &&
          (counters[YOUTUBE_WATCH_COUNTER_KEY] ?? 0) >= YOUTUBE_WATCH_TARGET_SECONDS
        : counterRaw != null && target != null && counterRaw >= target;
    /** Counter tasks: only show done when progress meets target (ignore stale DB ticks). */
    const done =
      counterCfg && target != null
        ? counterMet
        : Boolean(task?.completedAt);
    const isDragging = draggedId === tmpl.id;
    const isDropOver = dropOverId === tmpl.id;

    if (editingId === tmpl.id) {
      return (
        <EditRow
          key={tmpl.id}
          template={tmpl}
          isVi={isVi}
          onSave={(label, targetCount, href) => {
            void updateTemplate(tmpl.id, {
              label,
              targetCount,
              ...(href !== undefined ? { href } : {}),
            });
            setEditingId(null);
          }}
          onCancel={() => setEditingId(null)}
        />
      );
    }

    const hasNavLink = taskHasNavLink(tmpl.href);
    const taskNavHref =
      tmpl.id === VOCAB_AI_TASK_ID ? VOCAB_AI_DAILY_HREF : tmpl.href;
    const openVocabGateOnClick =
      tmpl.id === VOCAB_AI_TASK_ID
        ? () => requestOpenVocabGatePopup()
        : undefined;
    const labelClasses = `min-w-0 flex-1 break-words line-clamp-2 transition ${
      done
        ? "font-normal text-zinc-400 line-through decoration-zinc-300/80 dark:text-zinc-500 dark:decoration-zinc-600"
        : "font-medium text-zinc-600 dark:text-zinc-300"
    }`;
    const iconBtn = (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          if (done) {
            void unmarkTask(tmpl.id);
            return;
          }
          if (counterCfg && target != null && !counterMet) {
            return;
          }
          void markTask(tmpl.id);
        }}
        title={
          done
            ? (isVi ? "Bỏ đánh dấu" : "Untick")
            : counterCfg && !counterMet
              ? (isVi ? "Chưa đủ điều kiện" : "Threshold not met yet")
              : (isVi ? "Đánh dấu xong" : "Mark done")
        }
        className="shrink-0 rounded p-0.5 text-zinc-400 transition hover:text-zinc-600 dark:hover:text-zinc-300"
      >
        {done ? (
          <CheckCircle2 className="h-4 w-4 text-zinc-400 dark:text-zinc-500" />
        ) : (
          <Circle className="h-4 w-4 stroke-[2] text-rose-300 dark:text-rose-400/90" />
        )}
      </button>
    );

    return (
      <div
        key={tmpl.id}
        draggable={draggableRow}
        onDragStart={draggableRow ? (e) => handleDragStart(tmpl.id, e) : undefined}
        onDragEnd={draggableRow ? handleDragEnd : undefined}
        onDragOver={draggableRow ? (e) => handleDragOver(tmpl.id, e) : undefined}
        onDrop={draggableRow ? (e) => handleDrop(tmpl.id, e) : undefined}
        onDragLeave={draggableRow ? () => setDropOverId(null) : undefined}
        className={`${rowBase} ${done ? rowDone(rowPad) : rowPending(rowPad)} ${
          isDropOver ? "ring-1 ring-emerald-300/60" : ""
        } ${isDragging ? "opacity-40" : ""}`}
      >
        {iconBtn}

        {hasNavLink ? (
          <DailyTaskNavLink
            href={taskNavHref}
            className={labelClasses}
            onClick={openVocabGateOnClick}
          >
            {templateDisplayLabel(tmpl, isVi)}
          </DailyTaskNavLink>
        ) : (
          <button
            type="button"
            onClick={() => (done ? unmarkTask(tmpl.id) : markTask(tmpl.id))}
            className={`${labelClasses} text-left`}
          >
            {templateDisplayLabel(tmpl, isVi)}
          </button>
        )}

        {counterCfg && counterRaw !== null && target != null && !done && (
          <span className="shrink-0 tabular-nums text-xs font-medium text-zinc-400 dark:text-zinc-500">
            {formatDailyTaskCounter(tmpl.id, counterRaw, target, isVi, counters)}
          </span>
        )}

        {ONE_SHOT_DAILY_TASK_IDS.has(tmpl.id) &&
          !done &&
          !(counterCfg && target != null) && (
          <span className="shrink-0 tabular-nums text-xs font-medium text-zinc-400 dark:text-zinc-500">
            0/1
          </span>
        )}

        <div className="invisible absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5 bg-inherit group-hover/row:visible">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); e.preventDefault(); setEditingId(tmpl.id); }}
            title={isVi ? "Sửa" : "Edit"}
            className="rounded-md bg-white p-1 text-zinc-400 shadow-sm ring-1 ring-zinc-200 hover:bg-zinc-100 hover:text-zinc-700 dark:bg-zinc-900 dark:ring-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); e.preventDefault(); void deleteTemplate(tmpl.id); }}
            title={isVi ? "Xoá" : "Delete"}
            className="rounded-md bg-white p-1 text-zinc-400 shadow-sm ring-1 ring-zinc-200 hover:bg-rose-50 hover:text-rose-600 dark:bg-zinc-900 dark:ring-zinc-700 dark:hover:bg-rose-900/40 dark:hover:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex shrink-0 flex-col gap-0.5">
      {/* ── Section header (aligned with NavSectionHeader / Portfolio) ── */}
      <div
        className={[
          "group flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-base font-medium transition-all duration-200",
          allTasksDone
            ? "bg-emerald-50/90 text-emerald-900 ring-1 ring-emerald-200/70 dark:bg-emerald-950/35 dark:text-emerald-100 dark:ring-emerald-800/50"
            : "text-zinc-500 hover:bg-zinc-50/90 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100",
        ].join(" ")}
      >
        <button
          type="button"
          onClick={onToggle}
          className="flex shrink-0 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500/35 dark:focus-visible:ring-zinc-500/30"
        >
          <span
            className={[
              "flex h-10 w-10 items-center justify-center rounded-xl transition",
              allTasksDone
                ? "bg-emerald-600 text-white dark:bg-emerald-500"
                : "bg-zinc-100 text-zinc-500 group-hover:bg-zinc-200/80 group-hover:text-zinc-800 dark:bg-zinc-800 dark:text-zinc-400 dark:group-hover:bg-zinc-700 dark:group-hover:text-zinc-100",
            ].join(" ")}
          >
            {allTasksDone ? <Sparkles className="h-5 w-5" /> : <ListChecks className="h-5 w-5" />}
          </span>
        </button>

        <button type="button" onClick={onToggle} className="min-w-0 flex-1 text-left">
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className={`min-w-0 truncate font-medium ${
                allTasksDone
                  ? "text-emerald-900 dark:text-emerald-100"
                  : "text-zinc-800 group-hover:text-zinc-900 dark:text-zinc-200 dark:group-hover:text-zinc-100"
              }`}
            >
              {isVi ? "Nhiệm vụ hôm nay" : "Daily Tasks"}
            </span>
            {total > 0 && !allTasksDone && topRemaining > 0 && (
              <span className="ml-auto shrink-0 text-sm font-normal tabular-nums text-zinc-500 dark:text-zinc-400">
                {isVi
                  ? `${topRemaining} còn lại`
                  : `${topRemaining} remaining`}
              </span>
            )}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggle}
          className="shrink-0 rounded-lg p-0.5 text-zinc-400 transition hover:text-zinc-600 dark:hover:text-zinc-300"
          aria-expanded={isOpen}
        >
          <ChevronDown
            className={`h-5 w-5 shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`}
          />
        </button>
      </div>


      {!isOpen && total > 0 && !allTasksDone && showUrgency && (
        <p className="mb-0.5 px-4 text-center text-xs tabular-nums text-zinc-400">
          {isVi ? urgency.countdownVi : urgency.countdownEn}
        </p>
      )}

      {isOpen && total > 0 && !allTasksDone && (
        <div className="mb-1 px-4 py-1">
          {showUrgency && (
            <p className="mb-1 text-xs tabular-nums text-zinc-400">
              {isVi ? urgency.countdownVi : urgency.countdownEn}
            </p>
          )}
          <div className="h-1.5 overflow-hidden rounded-full bg-rose-100/80 dark:bg-zinc-800">
            <div
              className="h-full rounded-full bg-rose-300/70 transition-all duration-500 dark:bg-rose-400/50"
              style={{ width: `${Math.max(progressPct, 2)}%` }}
            />
          </div>
        </div>
      )}


      {/* ── Skip-recovery banner ── */}
      {isOpen && streakStatus.needsSkipRecoveryPrompt && (
        <div className="mx-3 mb-2 mt-1 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2.5 text-sm dark:border-amber-800/40 dark:bg-amber-900/20">
          <div className="flex items-start gap-2">
            <span aria-hidden className="text-amber-600 dark:text-amber-400">👋</span>
            <div className="min-w-0 flex-1">
              <div className="font-medium text-amber-900 dark:text-amber-200">
                {isVi ? "Hôm qua bạn miss task." : "Welcome back!"}
              </div>
              <div className="text-[12px] text-amber-800/80 dark:text-amber-200/80">
                {isVi
                  ? `Đã hoàn thành ${streakStatus.yesterdayCompletion.completedTasks}/${streakStatus.yesterdayCompletion.totalTasks} task. Chuỗi vẫn an toàn.`
                  : `Yesterday: ${streakStatus.yesterdayCompletion.completedTasks}/${streakStatus.yesterdayCompletion.totalTasks} tasks. Your streak is safe.`}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px]">
                <button
                  type="button"
                  onClick={() => dismissRecoveryPrompt("skip")}
                  className="rounded-md bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700"
                >
                  {isVi ? "Tiếp tục hôm nay" : "Continue today"}
                </button>
                <button
                  type="button"
                  onClick={() => dismissRecoveryPrompt("dont_ask_again")}
                  className="text-amber-700 underline-offset-2 hover:underline dark:text-amber-300"
                >
                  {isVi ? "Đừng hỏi nữa" : "Don't ask again"}
                </button>
              </div>
            </div>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => dismissRecoveryPrompt("skip")}
              className="shrink-0 rounded p-0.5 text-amber-500 hover:bg-amber-100 dark:hover:bg-amber-800/40"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* ── Task list ── */}
      {isOpen && (
        <div className="flex flex-col gap-0.5">
          {loading ? (
            <div className="flex justify-center py-4">
              <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
            </div>
          ) : total === 0 ? (
            <p className="px-8 py-3 text-base text-zinc-400 dark:text-zinc-500">
              {isVi ? "Chưa có nhiệm vụ" : "No tasks"}
            </p>
          ) : (
            <>
              {readingTemplates.length > 0 ? (
                <div
                  className={`${rowBase} ${
                    readingGroupDone ? rowDone("pl-8") : rowPending("pl-8")
                  } select-none`}
                  role="group"
                  aria-label={isVi ? "Nhóm Reading" : "Reading group"}
                >
                  <span className="shrink-0" aria-hidden>
                    {readingGroupDone ? (
                      <CheckCircle2 className="h-4 w-4 text-zinc-400" />
                    ) : (
                      <Circle className="h-4 w-4 stroke-[2] text-rose-300 dark:text-rose-400/90" />
                    )}
                  </span>
                  <span
                    className={`min-w-0 flex-1 break-words transition ${
                      readingGroupDone
                        ? "font-normal text-zinc-400 line-through decoration-zinc-300/80 dark:text-zinc-500"
                        : "font-medium text-zinc-600 dark:text-zinc-300"
                    }`}
                  >
                    Reading
                  </span>
                </div>
              ) : null}
              {readingTemplates.map((tmpl) => renderTaskRow(tmpl, "pl-11", false))}
              {ieltsTemplates.length > 0 ? (
                <div
                  className={`${rowBase} ${
                    ieltsGroupDone ? rowDone("pl-8") : rowPending("pl-8")
                  } select-none`}
                  role="group"
                  aria-label={isVi ? "Nhóm IELTS" : "IELTS group"}
                >
                  <span className="shrink-0" aria-hidden>
                    {ieltsGroupDone ? (
                      <CheckCircle2 className="h-4 w-4 text-zinc-400" />
                    ) : (
                      <Circle className="h-4 w-4 stroke-[2] text-rose-300 dark:text-rose-400/90" />
                    )}
                  </span>
                  <span
                    className={`min-w-0 flex-1 break-words transition ${
                      ieltsGroupDone
                        ? "font-normal text-zinc-400 line-through decoration-zinc-300/80 dark:text-zinc-500"
                        : "font-medium text-zinc-600 dark:text-zinc-300"
                    }`}
                  >
                    IELTS
                  </span>
                </div>
              ) : null}
              {ieltsTemplates.map((tmpl) => renderTaskRow(tmpl, "pl-11", false))}
              {vocabTemplates.length > 0 ? (
                <div
                  className={`${rowBase} ${
                    vocabGroupDone ? rowDone("pl-8") : rowPending("pl-8")
                  } select-none`}
                  role="group"
                  aria-label={isVi ? "Nhóm từ vựng" : "Vocabulary group"}
                >
                  <span className="shrink-0" aria-hidden>
                    {vocabGroupDone ? (
                      <CheckCircle2 className="h-4 w-4 text-zinc-400" />
                    ) : (
                      <Circle className="h-4 w-4 stroke-[2] text-rose-300 dark:text-rose-400/90" />
                    )}
                  </span>
                  <span
                    className={`min-w-0 flex-1 break-words transition ${
                      vocabGroupDone
                        ? "font-normal text-zinc-400 line-through decoration-zinc-300/80 dark:text-zinc-500"
                        : "font-medium text-zinc-600 dark:text-zinc-300"
                    }`}
                  >
                    {isVi ? "Từ vựng" : "Vocabulary"}
                  </span>
                </div>
              ) : null}
              {vocabTemplates.map((tmpl) => renderTaskRow(tmpl, "pl-11", false))}
              {chessTemplates.length > 0 ? (
                <div
                  className={`${rowBase} ${
                    chessGroupDone ? rowDone("pl-8") : rowPending("pl-8")
                  } select-none`}
                  role="group"
                  aria-label={isVi ? "Nhóm cờ vua" : "Chess group"}
                >
                  <span className="shrink-0" aria-hidden>
                    {chessGroupDone ? (
                      <CheckCircle2 className="h-4 w-4 text-zinc-400" />
                    ) : (
                      <Circle className="h-4 w-4 stroke-[2] text-rose-300 dark:text-rose-400/90" />
                    )}
                  </span>
                  <span
                    className={`min-w-0 flex-1 break-words transition ${
                      chessGroupDone
                        ? "font-normal text-zinc-400 line-through decoration-zinc-300/80 dark:text-zinc-500"
                        : "font-medium text-zinc-600 dark:text-zinc-300"
                    }`}
                  >
                    Chess
                  </span>
                </div>
              ) : null}
              {chessTemplates.map((tmpl) => renderTaskRow(tmpl, "pl-11", false))}
              {otherTemplates.map((tmpl) => renderTaskRow(tmpl, "pl-8", true))}
            </>
          )}

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="flex w-full items-center gap-3 rounded-r-xl py-2.5 pl-8 pr-4 text-base font-medium text-zinc-500 hover:bg-zinc-50/90 hover:text-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-300"
          >
            <Plus className="h-4 w-4 shrink-0 opacity-70" />
            <span>{isVi ? "Thêm task" : "Add task"}</span>
          </button>

          {/* Reset to defaults */}
          {!loading && (
            <button
              type="button"
              onClick={() => void resetTemplates()}
              className="flex w-full items-center gap-3 rounded-r-xl py-2.5 pl-8 pr-4 text-sm font-medium text-zinc-400 hover:bg-zinc-50/90 hover:text-zinc-600 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-300"
              title={
                isVi
                  ? "Xoá tất cả tasks tuỳ chỉnh và khôi phục tasks mặc định"
                  : "Wipes custom tasks and restores defaults"
              }
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0 opacity-70" />
              <span>{isVi ? "Khôi phục mặc định" : "Reset to defaults"}</span>
            </button>
          )}
        </div>
      )}

      <AddDailyTaskModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        isVi={isVi}
        onSave={(label, href) => {
          void addManualTemplate(label, null, href);
        }}
      />
    </div>
  );
}
