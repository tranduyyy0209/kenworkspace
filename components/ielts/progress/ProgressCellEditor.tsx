"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import { AutoTextarea, btnGhost, btnPrimary, btnSecondary, inputClass, labelClass } from "@/components/ielts/mistakes/mistake-ui";
import {
  PART_QUESTIONS,
  isScoredByCount,
  partLabel,
  partHref,
  type ChecklistSkill,
  type PartCell,
} from "@/lib/ielts-checklist/model";
import type { CellInput } from "@/components/ielts/progress/use-ielts-checklist";
import { ChecklistApiError } from "@/components/ielts/progress/use-ielts-checklist";
import { SpeakingPartFeedback } from "@/components/ielts/progress/SpeakingPartFeedback";
import { useProgressT } from "@/components/ielts/progress/progress-i18n";

export type EditorTarget = {
  setId: string;
  testId: string;
  cam: number;
  test: number;
  skill: ChecklistSkill;
  /** 0 = the note for the whole test (opened from the total cell). */
  part: number;
  cell: PartCell;
  anchor: DOMRect;
};

const BANDS = Array.from({ length: 19 }, (_, i) => i * 0.5);
const WIDTH = 288;
/** Speaking parts also show the feedback. */
const WIDTH_FEEDBACK = 420;

/** Small popover next to the clicked cell: tick, score, note. */
export function ProgressCellEditor({
  target,
  onSave,
  onClose,
}: {
  target: EditorTarget;
  onSave: (input: CellInput) => Promise<unknown>;
  onClose: () => void;
}) {
  const { t, skill: skillName, errorText } = useProgressT();
  const { cell, skill, part } = target;
  const isNote = part === 0;
  const max = isNote ? 0 : PART_QUESTIONS[skill][part - 1];
  const byCount = isScoredByCount(skill);
  const hasFeedback = skill === "speaking" && !isNote;
  const width = Math.min(hasFeedback ? WIDTH_FEEDBACK : WIDTH, typeof window === "undefined" ? WIDTH : window.innerWidth - 16);

  // Clicking an empty part means "I just did it": start ticked.
  const [done, setDone] = useState(!isNote);
  const [correct, setCorrect] = useState(cell.correct == null ? "" : String(cell.correct));
  const [band, setBand] = useState(cell.band == null ? "" : String(cell.band));
  const [note, setNote] = useState(cell.note);
  const [saving, setSaving] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const firstInput = useRef<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  // Below the cell when it fits, else above; never off-screen.
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const place = () => {
      const h = box.offsetHeight;
      const a = target.anchor;
      const left = Math.min(Math.max(8, a.left + a.width / 2 - width / 2), window.innerWidth - width - 8);
      const below = a.bottom + 6;
      const above = a.top - h - 6;
      const lowest = Math.max(8, window.innerHeight - h - 8);
      setPos({ top: below <= lowest ? below : above >= 8 ? above : lowest, left });
    };
    place();
    // The feedback loads after the popover opens and makes it taller.
    const observer = new ResizeObserver(place);
    observer.observe(box);
    return () => observer.disconnect();
  }, [target.anchor, width]);

  useEffect(() => {
    firstInput.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) onClose();
    };
    // The table scrolls under a fixed popover: close rather than float away.
    const onScroll = (e: Event) => {
      if (boxRef.current && e.target instanceof Node && boxRef.current.contains(e.target)) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  const correctNum = correct.trim() === "" ? null : Number(correct);
  const correctBad = correctNum != null && (!Number.isInteger(correctNum) || correctNum < 0 || correctNum > max);

  const submit = async (override?: Partial<CellInput>) => {
    if (correctBad && !override) return;
    setSaving(true);
    try {
      await onSave({
        setId: target.setId,
        testId: target.testId,
        skill,
        part,
        done: isNote ? false : done,
        correct: isNote || !byCount || !done ? null : correctNum,
        band: isNote || byCount || !done || band === "" ? null : Number(band),
        note: note.trim(),
        ...override,
      });
      onClose();
    } catch (e) {
      toast.error(errorText(e instanceof ChecklistApiError ? e.code : "", "saveFailed"));
      setSaving(false);
    }
  };

  const title = `Cam ${target.cam} · ${t("test", { n: target.test })} · ${skillName(skill)}${
    isNote ? "" : ` ${partLabel(skill, part)}`
  }`;

  return createPortal(
    <div
      ref={boxRef}
      role="dialog"
      aria-label={title}
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, width }}
      className="fixed z-[9998] max-h-[calc(100vh-16px)] overflow-y-auto rounded-xl border border-zinc-200 bg-white p-3 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-100">{title}</p>
          <a
            href={partHref(skill, target.setId, target.testId, target.part)}
            className="inline-flex shrink-0 items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
          >
            {target.part > 0 ? t("openPart", { part: partLabel(skill, target.part) }) : t("openTest")}{" "}
            <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        </div>

        {!isNote ? (
          <>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-800 dark:text-zinc-100">
              <input
                type="checkbox"
                className="h-4 w-4 cursor-pointer accent-emerald-600"
                checked={done}
                onChange={(e) => setDone(e.target.checked)}
              />
              {t("done")}
            </label>
            {done && byCount ? (
              <label className="block">
                <span className={labelClass}>{t("correct")}</span>
                <span className="flex items-center gap-2">
                  <input
                    ref={(el) => {
                      firstInput.current = el;
                    }}
                    className={`${inputClass} w-20 tabular-nums ${correctBad ? "border-red-300 dark:border-red-500/60" : ""}`}
                    inputMode="numeric"
                    value={correct}
                    onChange={(e) => setCorrect(e.target.value.replace(/[^\d]/g, "").slice(0, 2))}
                    placeholder="–"
                  />
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">{t("outOf", { n: max })}</span>
                </span>
              </label>
            ) : null}
            {done && !byCount ? (
              <label className="block">
                <span className={labelClass}>{t("band")}</span>
                <select
                  ref={(el) => {
                    firstInput.current = el;
                  }}
                  className={`${inputClass} w-24`}
                  value={band}
                  onChange={(e) => setBand(e.target.value)}
                >
                  <option value="">{t("noBand")}</option>
                  {BANDS.map((b) => (
                    <option key={b} value={b}>
                      {b.toFixed(1)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </>
        ) : null}

        {hasFeedback ? (
          <SpeakingPartFeedback
            setId={target.setId}
            testId={target.testId}
            part={String(part) as "1" | "2" | "3"}
            onScored={(b) => {
              setDone(true);
              if (b != null) setBand(String(b));
            }}
          />
        ) : null}

        <label className="block">
          <span className={labelClass}>{isNote ? t("testNote") : t("note")}</span>
          <AutoTextarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void submit();
              }
            }}
            placeholder={isNote ? t("testNotePlaceholder") : t("notePlaceholder")}
            maxHeight={160}
          />
        </label>

        <div className="flex items-center gap-2">
          {!isNote && cell.done ? (
            <button
              type="button"
              className={`${btnGhost} mr-auto`}
              disabled={saving}
              onClick={() => void submit({ done: false, correct: null, band: null })}
            >
              {t("clear")}
            </button>
          ) : (
            <span className="mr-auto" />
          )}
          <button type="button" className={btnSecondary} onClick={onClose}>
            {t("cancel")}
          </button>
          <button type="submit" className={btnPrimary} disabled={saving || correctBad}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {t("save")}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
