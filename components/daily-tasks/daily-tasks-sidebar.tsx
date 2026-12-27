"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import {
  ChevronDown, Circle, CheckCircle2, Loader2,
  ListChecks, Sparkles, X, Pencil, Trash2, Plus, RotateCcw, FolderInput, FolderMinus, FolderPlus, Check,
} from "lucide-react";
import { useDailyTasks, type TaskTemplate } from "./daily-tasks-context";
import { useAuth } from "@/lib/auth-context";
import { counterKeyForTemplate, effectiveCounterTargetCount, isManualCounterTask } from "@/lib/daily-task-counter-tasks";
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
  isOtherDailyTaskId,
  ONE_SHOT_DAILY_TASK_IDS,
  READING_TASK_SET,
  VOCAB_TASK_SET,
} from "@/lib/daily-task-groups";
import { isDailyTaskScheduledToday } from "@/lib/daily-task-schedule";
import { IELTS_MISTAKE_LOG_DAILY_TASK_ID } from "@/lib/daily-ielts-mistake-log-task";

/** Ticked only by doing the work (the page ticks them); a manual tick is refused. */
const AUTO_ONLY_TASK_IDS = new Set<string>([IELTS_MISTAKE_LOG_DAILY_TASK_ID]);

/** Built-in groups, or `custom:<name>` for user-made groups. */
type DailyTaskGroupId = "reading" | "ielts" | "vocab" | "chess" | `custom:${string}`;

const customGroupId = (name: string): DailyTaskGroupId =>
  `custom:${name.trim().toLowerCase()}`;

function templateDisplayLabel(tmpl: { id: string; label: string }, _isVi: boolean): string {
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
  onSave: (label: string, targetCount: number | null, href?: string, groupName?: string | null) => void;
  onCancel: () => void;
  isVi: boolean;
}) {
  const [label, setLabel] = useState(template.label);
  const [href, setHref] = useState(
    taskHasNavLink(template.href) ? template.href : "",
  );
  const [group, setGroup] = useState(template.groupName ?? "");
  const [count, setCount] = useState<string>(
    template.targetCount != null ? String(template.targetCount) : "",
  );
  const isCustom = template.id.startsWith("manual_");
  const isCounter = template.targetCount != null || isCustom;
  const canEditGroup = isOtherDailyTaskId(template.id);
  const canEditHref = isCustom || DAILY_TASK_HREF_EDITABLE_IDS.has(template.id);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const commit = () => {
    const trimmed = label.trim();
    if (!trimmed) { onCancel(); return; }
    const parsed = parseInt(count, 10);
    const tc = isCustom
      ? parsed > 0
        ? parsed
        : null
      : isCounter
        ? Math.max(1, parsed || template.targetCount || 1)
        : null;
    const hrefPatch = canEditHref
      ? normalizeDailyTaskHref(href.trim() || null)
      : undefined;
    const groupPatch = canEditGroup ? group.trim() || null : undefined;
    onSave(trimmed, tc, hrefPatch, groupPatch);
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
          placeholder={isCustom ? (isVi ? "Số" : "Goal") : undefined}
          title={
            isCustom
              ? isVi
                ? "Mục tiêu mỗi ngày (vd 3 → 0/3). Để trống = chỉ tick."
                : "Daily goal (e.g. 3 → 0/3). Leave blank for a simple tick."
              : undefined
          }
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
      {canEditGroup && (
        <input
          value={group}
          onChange={(e) => setGroup(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            else if (e.key === "Escape") onCancel();
          }}
          onBlur={deferBlurCommit}
          maxLength={40}
          placeholder={isVi ? "Nhóm (tuỳ chọn), vd Entertainment" : "Group (optional), e.g. Entertainment"}
          className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-600 focus:border-amber-400 focus:outline-none dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
        />
      )}
    </div>
  );
}

function GroupRenameRow({
  initial,
  onSave,
  onCancel,
  isVi,
}: {
  initial: string;
  onSave: (name: string) => void;
  onCancel: () => void;
  isVi: boolean;
}) {
  const [name, setName] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <div className="flex items-center gap-2 rounded-r-xl border-l-2 border-amber-300 bg-amber-50/40 py-2 pl-8 pr-2 dark:border-amber-700/60 dark:bg-amber-900/10">
      <input
        ref={ref}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") onSave(name);
          else if (e.key === "Escape") onCancel();
        }}
        onBlur={() => onSave(name)}
        maxLength={40}
        placeholder={isVi ? "Tên nhóm" : "Group name"}
        className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm focus:border-amber-400 focus:outline-none dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
      />
    </div>
  );
}

/** Small popover: move a task into a custom group, out of it, or into a new one. */
function MoveToGroupMenu({
  current,
  groups,
  onMove,
  onClose,
  isVi,
}: {
  current: string | null;
  groups: string[];
  onMove: (groupName: string | null) => void;
  onClose: () => void;
  isVi: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const item =
    "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800";
  const cur = current?.trim().toLowerCase() ?? null;

  return (
    <div
      ref={ref}
      onClick={(e) => e.stopPropagation()}
      className="absolute right-2 top-full z-30 mt-1 w-56 rounded-xl border border-zinc-200 bg-white p-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
      role="menu"
    >
      <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
        {isVi ? "Chuyển vào nhóm" : "Move to group"}
      </p>
      {groups.map((g) => {
        const active = cur === g.toLowerCase();
        return (
          <button
            key={g}
            type="button"
            role="menuitem"
            disabled={active}
            onClick={() => onMove(g)}
            className={`${item} disabled:cursor-default disabled:opacity-60`}
          >
            <FolderInput className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            <span className="min-w-0 flex-1 truncate">{g}</span>
            {active && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />}
          </button>
        );
      })}
      {creating ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) onMove(name.trim());
          }}
          className="px-1.5 py-1"
        >
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            placeholder={isVi ? "Tên nhóm mới, Enter" : "New group name, Enter"}
            className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm focus:border-emerald-500 focus:outline-none dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
          />
        </form>
      ) : (
        <button type="button" role="menuitem" onClick={() => setCreating(true)} className={item}>
          <FolderPlus className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          {isVi ? "Nhóm mới…" : "New group…"}
        </button>
      )}
      {current && (
        <button type="button" role="menuitem" onClick={() => onMove(null)} className={item}>
          <FolderMinus className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          {isVi ? "Đưa ra ngoài nhóm" : "Remove from group"}
        </button>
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
  const { user: _user } = useAuth();
  const {
    templates, tasks, streakStatus, loading, counters,
    markTask, unmarkTask, dismissRecoveryPrompt,
    updateTemplate, deleteTemplate, addManualTemplate, reorderTemplates, resetTemplates,
    setManualCounter,
  } = useDailyTasks();
  const isVi = locale === "vi";

  const [editingId, setEditingId] = useState<string | null>(null);
  const [moveMenuId, setMoveMenuId] = useState<string | null>(null);
  const [renamingGroup, setRenamingGroup] = useState<DailyTaskGroupId | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropOverId, setDropOverId] = useState<string | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Set<DailyTaskGroupId>>(
    () => new Set(),
  );

  const toggleTaskGroup = (id: DailyTaskGroupId) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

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
        (t) =>
          (!CHESS_TASK_SET.has(t.id) || isChessTaskActiveToday(t.id)) &&
          isDailyTaskScheduledToday(t.id),
      ),
    [sortedTemplates],
  );
  const readingTemplates = useMemo(
    () => sortedTemplates.filter((t) => READING_TASK_SET.has(t.id)),
    [sortedTemplates],
  );
  const ieltsTemplates = useMemo(
    () => sortedTemplates.filter((t) => IELTS_TASK_SET.has(t.id) && isDailyTaskScheduledToday(t.id)),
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

  /** User-made groups (by name, case-insensitive) in the order they first appear. */
  const customGroups = useMemo(() => {
    const map = new Map<string, { id: DailyTaskGroupId; name: string; items: TaskTemplate[] }>();
    for (const t of otherTemplates) {
      const name = t.groupName?.trim();
      if (!name) continue;
      const id = customGroupId(name);
      const g = map.get(id);
      if (g) g.items.push(t);
      else map.set(id, { id, name, items: [t] });
    }
    return map;
  }, [otherTemplates]);
  const existingGroupNames = useMemo(
    () => [...customGroups.values()].map((g) => g.name),
    [customGroups],
  );

  const moveToGroup = (tmpl: TaskTemplate, groupName: string | null) => {
    setMoveMenuId(null);
    // Reuse the existing spelling so "entertainment" joins "Entertainment".
    const name = groupName
      ? (customGroups.get(customGroupId(groupName))?.name ?? groupName.trim())
      : null;
    if ((tmpl.groupName?.trim() || null) === name) return;
    if (name) setExpandedGroups((prev) => new Set(prev).add(customGroupId(name)));
    void updateTemplate(tmpl.id, { groupName: name });
  };

  /** Rename = set the new name on every task in the group (merges if the name exists). */
  const renameGroup = (id: DailyTaskGroupId, nextRaw: string) => {
    setRenamingGroup(null);
    const g = customGroups.get(id);
    const trimmed = nextRaw.trim().slice(0, 40);
    if (!g || !trimmed || trimmed === g.name) return;
    const name = customGroups.get(customGroupId(trimmed))?.name ?? trimmed;
    const wasOpen = expandedGroups.has(id);
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      next.delete(id);
      if (wasOpen) next.add(customGroupId(name));
      return next;
    });
    for (const t of g.items) void updateTemplate(t.id, { groupName: name });
  };

  const ungroup = (id: DailyTaskGroupId) => {
    const g = customGroups.get(id);
    if (!g) return;
    for (const t of g.items) void updateTemplate(t.id, { groupName: null });
  };

  const urgency = useMidnightUrgency();
  const isCounterTaskDone = (tmpl: TaskTemplate) => {
    const counterKeyFor = counterKeyForTemplate(tmpl.id, tmpl.targetCount);
    const counterCfg = counterKeyFor ? { counterKey: counterKeyFor } : undefined;
    const target = effectiveCounterTargetCount(tmpl.id, tmpl.targetCount);
    if (counterCfg && target != null) {
      const raw = counters[counterCfg.counterKey] ?? 0;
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
      // Dropping onto a row inside/outside a custom group moves the task there too.
      const src = templates.find((t) => t.id === draggedId);
      const tgt = templates.find((t) => t.id === id);
      if (src && tgt && isOtherDailyTaskId(src.id) && isOtherDailyTaskId(tgt.id)) {
        moveToGroup(src, tgt.groupName?.trim() || null);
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
    const counterKeyFor = counterKeyForTemplate(tmpl.id, tmpl.targetCount);
    const counterCfg = counterKeyFor ? { counterKey: counterKeyFor } : undefined;
    const target = effectiveCounterTargetCount(tmpl.id, tmpl.targetCount);
    const counterRaw =
      counterCfg && target != null
        ? (counters[counterCfg.counterKey] ?? 0)
        : null;
    const counterMet =
      counterRaw != null && target != null && counterRaw >= target;
    /** Counter tasks: only show done when progress meets target (ignore stale DB ticks). */
    const done =
      counterCfg && target != null
        ? counterMet
        : Boolean(task?.completedAt);
    const isDragging = draggedId === tmpl.id;
    const isDropOver = dropOverId === tmpl.id;
    /** Custom task with a goal: clicking adds +1, ticking a done one resets to 0. */
    const manualCounter = isManualCounterTask(tmpl.id, tmpl.targetCount);
    const bumpManual = () => {
      if (!manualCounter) return;
      void setManualCounter(tmpl.id, done ? 0 : (counterRaw ?? 0) + 1);
    };

    if (editingId === tmpl.id) {
      return (
        <EditRow
          key={tmpl.id}
          template={tmpl}
          isVi={isVi}
          onSave={(label, targetCount, href, groupName) => {
            void updateTemplate(tmpl.id, {
              label,
              targetCount,
              ...(href !== undefined ? { href } : {}),
              ...(groupName !== undefined &&
              (groupName ?? null) !== (tmpl.groupName?.trim() || null)
                ? { groupName }
                : {}),
            });
            if (groupName) {
              setExpandedGroups((prev) => new Set(prev).add(customGroupId(groupName)));
            }
            setEditingId(null);
          }}
          onCancel={() => setEditingId(null)}
        />
      );
    }

    const hasNavLink = taskHasNavLink(tmpl.href);
    const taskNavHref =
      tmpl.id === VOCAB_AI_TASK_ID
        ? counterMet
          ? "/flashcards"
          : VOCAB_AI_DAILY_HREF
        : tmpl.href;
    const openVocabGateOnClick =
      tmpl.id === VOCAB_AI_TASK_ID && !counterMet
        ? (e: MouseEvent) => {
            e.preventDefault();
            requestOpenVocabGatePopup();
          }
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
          if (manualCounter) {
            bumpManual();
            return;
          }
          if (done) {
            void unmarkTask(tmpl.id);
            return;
          }
          if (counterCfg && target != null && !counterMet) {
            return;
          }
          if (AUTO_ONLY_TASK_IDS.has(tmpl.id)) return;
          void markTask(tmpl.id);
        }}
        title={
          manualCounter && !done
            ? "+1"
            : done
            ? (isVi ? "Bỏ đánh dấu" : "Untick")
            : counterCfg && !counterMet
              ? (isVi ? "Chưa đủ điều kiện" : "Threshold not met yet")
              : AUTO_ONLY_TASK_IDS.has(tmpl.id)
              ? (isVi ? "Tự tick khi làm xong Mistake log hôm nay" : "Ticks itself when today's Mistake log is done")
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
            onClick={() =>
              manualCounter
                ? bumpManual()
                : done
                  ? unmarkTask(tmpl.id)
                  : AUTO_ONLY_TASK_IDS.has(tmpl.id)
                    ? undefined
                    : markTask(tmpl.id)
            }
            className={`${labelClasses} text-left`}
          >
            {templateDisplayLabel(tmpl, isVi)}
          </button>
        )}

        {counterCfg && counterRaw !== null && target != null && !done && (
          manualCounter ? (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); e.preventDefault(); bumpManual(); }}
              title="+1"
              className="shrink-0 rounded px-1 tabular-nums text-xs font-medium text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              {counterRaw}/{target}
            </button>
          ) : (
            <span className="shrink-0 tabular-nums text-xs font-medium text-zinc-400 dark:text-zinc-500">
              {formatDailyTaskCounter(tmpl.id, counterRaw, target, isVi, counters)}
            </span>
          )
        )}

        {ONE_SHOT_DAILY_TASK_IDS.has(tmpl.id) &&
          !done &&
          !(counterCfg && target != null) && (
          <span className="shrink-0 tabular-nums text-xs font-medium text-zinc-400 dark:text-zinc-500">
            0/1
          </span>
        )}

        <div
          className={`absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5 bg-inherit group-hover/row:visible ${
            moveMenuId === tmpl.id ? "visible" : "invisible"
          }`}
        >
          {manualCounter && (counterRaw ?? 0) > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                void setManualCounter(tmpl.id, (counterRaw ?? 0) - 1);
              }}
              title="−1"
              className="rounded-md bg-white px-1.5 py-0.5 text-xs font-semibold text-zinc-400 shadow-sm ring-1 ring-zinc-200 hover:bg-zinc-100 hover:text-zinc-700 dark:bg-zinc-900 dark:ring-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              −1
            </button>
          )}
          {isOtherDailyTaskId(tmpl.id) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                setMoveMenuId((cur) => (cur === tmpl.id ? null : tmpl.id));
              }}
              title={isVi ? "Chuyển nhóm" : "Move to group"}
              className="rounded-md bg-white p-1 text-zinc-400 shadow-sm ring-1 ring-zinc-200 hover:bg-zinc-100 hover:text-zinc-700 dark:bg-zinc-900 dark:ring-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <FolderInput className="h-3.5 w-3.5" />
            </button>
          )}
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
        {moveMenuId === tmpl.id && (
          <MoveToGroupMenu
            current={tmpl.groupName?.trim() || null}
            groups={existingGroupNames}
            onMove={(g) => moveToGroup(tmpl, g)}
            onClose={() => setMoveMenuId(null)}
            isVi={isVi}
          />
        )}
      </div>
    );
  }

  function renderGroupHeader(
    id: DailyTaskGroupId,
    label: string,
    groupDone: boolean,
    childCount: number,
  ): ReactNode {
    if (childCount === 0) return null;
    const expanded = expandedGroups.has(id);
    const customName = id.startsWith("custom:")
      ? customGroups.get(id)?.name ?? null
      : null;
    const dropKey = `group:${id}`;
    const dragged = draggedId ? templates.find((t) => t.id === draggedId) : undefined;
    const acceptsDrop =
      customName != null && dragged != null && isOtherDailyTaskId(dragged.id);

    if (customName && renamingGroup === id) {
      return (
        <GroupRenameRow
          key={`group-rename-${id}`}
          initial={customName}
          isVi={isVi}
          onSave={(next) => renameGroup(id, next)}
          onCancel={() => setRenamingGroup(null)}
        />
      );
    }

    const header = (
      <button
        key={`group-${id}`}
        type="button"
        onClick={() => toggleTaskGroup(id)}
        onDragOver={
          customName
            ? (e) => {
                if (!acceptsDrop) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (dropOverId !== dropKey) setDropOverId(dropKey);
              }
            : undefined
        }
        onDragLeave={customName ? () => setDropOverId(null) : undefined}
        onDrop={
          customName
            ? (e) => {
                e.preventDefault();
                if (dragged && acceptsDrop) moveToGroup(dragged, customName);
                setDraggedId(null);
                setDropOverId(null);
              }
            : undefined
        }
        className={`${rowBase} w-full text-left ${
          groupDone ? rowDone("pl-8") : rowPending("pl-8")
        } ${dropOverId === dropKey ? "bg-emerald-50 ring-1 ring-emerald-300/70 dark:bg-emerald-950/30" : ""}`}
        aria-expanded={expanded}
        aria-label={
          isVi
            ? `${expanded ? "Thu gọn" : "Mở rộng"} nhóm ${label}`
            : `${expanded ? "Collapse" : "Expand"} ${label} group`
        }
      >
        <span className="shrink-0" aria-hidden>
          {groupDone ? (
            <CheckCircle2 className="h-4 w-4 text-zinc-400 dark:text-zinc-500" />
          ) : (
            <Circle className="h-4 w-4 stroke-[2] text-rose-300 dark:text-rose-400/90" />
          )}
        </span>
        <span
          className={`min-w-0 flex-1 break-words text-left transition ${
            groupDone
              ? "font-normal text-zinc-400 line-through decoration-zinc-300/80 dark:text-zinc-500"
              : "font-medium text-zinc-600 dark:text-zinc-300"
          }`}
        >
          {label}
        </span>
        <ChevronDown
          className={`ml-1 h-4 w-4 shrink-0 text-zinc-400 transition-transform dark:text-zinc-500 ${
            expanded ? "rotate-180" : ""
          }`}
          aria-hidden
        />
      </button>
    );
    if (!customName) return header;

    const groupBtn =
      "rounded-md bg-white p-1 text-zinc-400 shadow-sm ring-1 ring-zinc-200 hover:bg-zinc-100 hover:text-zinc-700 dark:bg-zinc-900 dark:ring-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200";
    return (
      <div key={`group-wrap-${id}`} className="group/row relative">
        {header}
        <div className="invisible absolute right-8 top-1/2 flex -translate-y-1/2 items-center gap-0.5 group-hover/row:visible">
          <button
            type="button"
            onClick={() => setRenamingGroup(id)}
            title={isVi ? "Đổi tên nhóm" : "Rename group"}
            className={groupBtn}
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => ungroup(id)}
            title={isVi ? "Bỏ nhóm (giữ các task, đưa ra ngoài)" : "Ungroup (keep tasks, move them out)"}
            className={groupBtn}
          >
            <FolderMinus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  function renderGroupChildren(
    id: DailyTaskGroupId,
    children: ReactNode,
  ): ReactNode {
    if (!expandedGroups.has(id)) return null;
    return (
      <div
        key={`group-children-${id}`}
        className="flex flex-col gap-0.5 border-l border-zinc-200/70 pl-1.5 ml-[1.35rem] dark:border-zinc-700/70"
      >
        {children}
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
              {(() => {
                // Sections follow the templates' sort_order (a group sits where its first task is), so the
                // order is set in data, not fixed here: built-in groups, user groups and loose tasks mix freely.
                const sections: { order: number; node: ReactNode }[] = [];
                const builtIn = (
                  id: DailyTaskGroupId,
                  label: string,
                  done: boolean,
                  items: TaskTemplate[],
                ) => {
                  if (!items.length) return;
                  sections.push({
                    order: Math.min(...items.map((t) => t.sortOrder)),
                    node: (
                      <div key={`group-${id}`} className="flex flex-col gap-0.5">
                        {renderGroupHeader(id, label, done, items.length)}
                        {renderGroupChildren(
                          id,
                          items.map((tmpl) => renderTaskRow(tmpl, "pl-7", false)),
                        )}
                      </div>
                    ),
                  });
                };
                builtIn("reading", "Reading", readingGroupDone, readingTemplates);
                builtIn("ielts", "IELTS", ieltsGroupDone, ieltsTemplates);
                builtIn("vocab", isVi ? "Từ vựng" : "Vocabulary", vocabGroupDone, vocabTemplates);
                builtIn("chess", "Chess", chessGroupDone, chessTemplates);
                const rendered = new Set<DailyTaskGroupId>();
                // Only hidden here, not in otherTemplates: renaming or ungrouping a group must
                // still reach its tasks that are off today.
                for (const tmpl of otherTemplates) {
                  if (!isDailyTaskScheduledToday(tmpl.id)) continue;
                  const name = tmpl.groupName?.trim();
                  if (!name) {
                    sections.push({ order: tmpl.sortOrder, node: renderTaskRow(tmpl, "pl-8", true) });
                    continue;
                  }
                  const gid = customGroupId(name);
                  if (rendered.has(gid)) continue;
                  rendered.add(gid);
                  const g = customGroups.get(gid);
                  if (!g) continue;
                  const items = g.items.filter((t) => isDailyTaskScheduledToday(t.id));
                  sections.push({
                    order: tmpl.sortOrder,
                    node: (
                      <div key={`custom-${gid}`} className="flex flex-col gap-0.5">
                        {renderGroupHeader(
                          gid,
                          g.name,
                          items.every((t) => isCounterTaskDone(t)),
                          items.length,
                        )}
                        {renderGroupChildren(
                          gid,
                          items.map((t) => renderTaskRow(t, "pl-7", true)),
                        )}
                      </div>
                    ),
                  });
                }
                // Stable sort: equal orders keep the push order above.
                return sections.sort((a, b) => a.order - b.order).map((x) => x.node);
              })()}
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
        existingGroups={existingGroupNames}
        onSave={(label, href, groupName, targetCount) => {
          if (groupName) {
            // Use the existing group's spelling so "entertainment" joins "Entertainment".
            const existing = customGroups.get(customGroupId(groupName));
            const name = existing?.name ?? groupName;
            setExpandedGroups((prev) => new Set(prev).add(customGroupId(name)));
            void addManualTemplate(label, targetCount, href, name);
            return;
          }
          void addManualTemplate(label, targetCount, href);
        }}
      />
    </div>
  );
}
