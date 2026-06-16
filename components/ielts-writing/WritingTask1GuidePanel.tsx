"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Lock,
  PenLine,
} from "lucide-react";
import type {
  GuideChecklistId,
  WritingTask1Guide,
  WritingTask1GuideProgress,
  WritingTask1GuideSection,
} from "@/lib/writing-task1-guide";
import {
  GUIDE_CHECKLIST_ORDER,
  activeGuideChecklistId,
  guidePreWriteStepsDone,
  guideSectionSentenceRange,
  isGuideChecklistComplete,
  isGuideChecklistUnlocked,
  pickGuideCopy,
} from "@/lib/writing-task1-guide";
import type { TranslationKey } from "@/lib/i18n";

type Props = {
  guide: WritingTask1Guide;
  prompt: string;
  imageUrl?: string | null;
  progress: WritingTask1GuideProgress;
  readOnly?: boolean;
  locale: "en" | "vi";
  onProgressChange: (next: WritingTask1GuideProgress) => void;
  onMergeToEssay: () => void;
  t: (key: TranslationKey) => string;
};

const CHECKLIST_LABEL_KEY: Record<GuideChecklistId, TranslationKey> = {
  understand: "writingGuideCheckUnderstand",
  grouping: "writingGuideCheckGrouping",
  introduction: "writingGuideCheckIntroduction",
  overview: "writingGuideCheckOverview",
  body1: "writingGuideCheckBody1",
  body2: "writingGuideCheckBody2",
};

const CHECKLIST_TO_SECTION: Partial<
  Record<GuideChecklistId, WritingTask1GuideSection>
> = {
  introduction: "introduction",
  overview: "overview",
  body1: "body1",
  body2: "body2",
};

function wordCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function TaskVisual({
  guide,
  imageUrl,
  compact = false,
}: {
  guide: WritingTask1Guide;
  imageUrl?: string | null;
  compact?: boolean;
}) {
  if (guide.tableRows?.length) {
    return <DataTable guide={guide} compact={compact} />;
  }
  if (imageUrl) {
    return (
      <div
        className={`relative w-full overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-700 ${
          compact ? "aspect-video max-h-40" : "aspect-video max-h-56"
        }`}
      >
        <Image
          src={imageUrl}
          alt=""
          fill
          className="object-contain"
          unoptimized
        />
      </div>
    );
  }
  return null;
}

function DataTable({ guide, compact = false }: { guide: WritingTask1Guide; compact?: boolean }) {
  if (!guide.tableRows?.length) return null;
  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-700">
      {guide.tableCaption ? (
        <p className="border-b border-zinc-200 bg-zinc-50 px-2 py-1.5 text-center text-[11px] font-semibold text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-100">
          {guide.tableCaption}
        </p>
      ) : null}
      <table
        className={`w-full border-collapse ${compact ? "text-xs" : "text-sm"} min-w-[240px]`}
      >
        <thead>
          <tr className="bg-zinc-100 dark:bg-zinc-800">
            {(guide.tableHeaders ?? []).map((h) => (
              <th
                key={h}
                className="border border-zinc-200 px-1.5 py-1 text-left font-semibold dark:border-zinc-700"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {guide.tableRows.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) => (
                <td
                  key={ci}
                  className="border border-zinc-200 px-1.5 py-1 dark:border-zinc-700"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function WritingTask1GuidePanel({
  guide,
  prompt,
  imageUrl,
  progress,
  readOnly = false,
  locale,
  onProgressChange,
  onMergeToEssay,
  t,
}: Props) {
  const g = (copy: Parameters<typeof pickGuideCopy>[0]) => pickGuideCopy(copy, locale);
  const total = guide.sentences.length;
  const preDone = guidePreWriteStepsDone(progress);
  const activeId = activeGuideChecklistId(progress, guide);
  const [expandedId, setExpandedId] = useState<GuideChecklistId>(activeId);
  const allSentencesDone = guide.sentences.every((_, i) =>
    Boolean(progress.sentenceDrafts[i]?.trim()),
  );
  const currentSentence = guide.sentences[progress.currentStep - 1];
  const canMerge = progress.sentenceDrafts.some((s) => s.trim().length > 0);

  useEffect(() => {
    setExpandedId(activeId);
  }, [activeId]);

  const gridCols = progress.preWriteDone
    ? "lg:grid-cols-[35fr_65fr]"
    : "lg:grid-cols-[55fr_45fr]";

  const updateDraft = (index: number, value: string) => {
    if (readOnly) return;
    const sentenceDrafts = [...progress.sentenceDrafts];
    sentenceDrafts[index] = value;
    onProgressChange({ ...progress, sentenceDrafts });
  };

  const markPreWriteStep = (target: 1 | 2) => {
    if (readOnly) return;
    const base = guidePreWriteStepsDone(progress);
    onProgressChange({
      ...progress,
      preWriteStepsDone: Math.max(base, target),
    });
    if (target === 1) setExpandedId("grouping");
    if (target === 2) setExpandedId("introduction");
  };

  const startGuidedWriting = () => {
    if (readOnly || preDone < 2) return;
    onProgressChange({
      ...progress,
      preWriteStepsDone: 2,
      preWriteDone: true,
      currentStep: 1,
    });
    setExpandedId("introduction");
  };

  const completeCurrentSentence = () => {
    if (readOnly || !currentSentence) return;
    const idx = progress.currentStep - 1;
    if (!progress.sentenceDrafts[idx]?.trim()) return;
    const nextStep = Math.min(total + 1, progress.currentStep + 1);
    const section = currentSentence.section;
    const { end } = guideSectionSentenceRange(section, guide);
    const sectionDone = progress.currentStep >= end;
    let nextChecklist: GuideChecklistId | null = null;
    if (sectionDone) {
      if (section === "introduction") nextChecklist = "overview";
      else if (section === "overview") nextChecklist = "body1";
      else if (section === "body1") nextChecklist = "body2";
    }
    onProgressChange({
      ...progress,
      preWriteDone: true,
      currentStep: Math.min(total, nextStep),
    });
    if (nextChecklist) setExpandedId(nextChecklist);
  };

  const checklistRows = useMemo(
    () =>
      GUIDE_CHECKLIST_ORDER.map((id) => ({
        id,
        label: t(CHECKLIST_LABEL_KEY[id]),
        unlocked: isGuideChecklistUnlocked(id, progress, guide),
        complete: isGuideChecklistComplete(id, progress, guide),
        active: id === activeId,
      })),
    [progress, guide, t, activeId],
  );

  const renderChecklistBody = (id: GuideChecklistId) => {
    if (id === "understand") {
      return (
        <div className="space-y-3 text-sm text-zinc-800 dark:text-zinc-100">
          <p className="rounded-lg border border-amber-200/80 bg-amber-50/60 px-3 py-2 text-xs text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-100">
            {g(guide.introNote)}
          </p>
          <TaskVisual guide={guide} imageUrl={imageUrl} />
          {guide.preWriteSteps[0] ? (
            <div>
              {guide.preWriteSteps[0].title ? (
                <p className="font-semibold">{g(guide.preWriteSteps[0].title)}</p>
              ) : null}
              <p className="mt-1 text-zinc-700 dark:text-zinc-300">
                {g(guide.preWriteSteps[0].body)}
              </p>
            </div>
          ) : null}
          {!readOnly && preDone < 1 ? (
            <button
              type="button"
              onClick={() => markPreWriteStep(1)}
              className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-zinc-900 px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              {t("writingGuideMarkUnderstood")}
              <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            </button>
          ) : null}
        </div>
      );
    }

    if (id === "grouping") {
      const groupingSteps = guide.preWriteSteps.slice(1);
      return (
        <div className="space-y-3 text-sm text-zinc-800 dark:text-zinc-100">
          {groupingSteps.map((step, i) => (
            <div key={i}>
              {step.title ? (
                <p className="font-semibold text-zinc-900 dark:text-zinc-50">
                  {g(step.title)}
                </p>
              ) : null}
              {step.body ? (
                <p className={step.title ? "mt-1" : ""}>{g(step.body)}</p>
              ) : null}
              {step.bullets?.length ? (
                <ul className="mt-2 list-disc space-y-1 pl-4 text-zinc-700 dark:text-zinc-300">
                  {step.bullets.map((b) => (
                    <li key={g(b)}>{g(b)}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ))}
          {!readOnly && preDone >= 1 && preDone < 2 ? (
            <button
              type="button"
              onClick={() => markPreWriteStep(2)}
              className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-zinc-900 px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              {t("writingGuideMarkUnderstood")}
              <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            </button>
          ) : null}
        </div>
      );
    }

    const section = CHECKLIST_TO_SECTION[id];
    if (!section) return null;
    const { steps } = guideSectionSentenceRange(section, guide);
    return (
      <ol className="space-y-2 text-xs text-zinc-700 dark:text-zinc-300">
        {steps.map((stepNum) => {
          const s = guide.sentences[stepNum - 1]!;
          const done = Boolean(progress.sentenceDrafts[stepNum - 1]?.trim());
          const isCurrent = progress.preWriteDone && progress.currentStep === stepNum;
          return (
            <li
              key={s.id}
              className={
                isCurrent
                  ? "rounded-lg border border-orange-200 bg-orange-50/50 p-2 dark:border-orange-900 dark:bg-orange-950/20"
                  : done
                    ? "text-emerald-700 dark:text-emerald-400"
                    : ""
              }
            >
              <div className="flex items-start gap-2">
                {done ? (
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                ) : isCurrent ? (
                  <PenLine className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-600" aria-hidden />
                ) : (
                  <span className="mt-0.5 inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-zinc-300 dark:border-zinc-600" />
                )}
                <div>
                  <p className="font-medium text-zinc-900 dark:text-zinc-100">
                    {g(s.goal)}
                  </p>
                  {s.theory && isCurrent ? (
                    <p className="mt-1 text-zinc-600 dark:text-zinc-400">{g(s.theory)}</p>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    );
  };

  const renderWritingPanel = () => {
    if (allSentencesDone) {
      return (
        <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-4 px-4 text-center">
          <div className="rounded-full bg-emerald-100 p-3 dark:bg-emerald-950/50">
            <Check className="h-8 w-8 text-emerald-600 dark:text-emerald-400" aria-hidden />
          </div>
          <p className="max-w-sm text-sm text-zinc-600 dark:text-zinc-400">
            {t("writingGuideAllSectionsDone")}
          </p>
          {!readOnly ? (
            <button
              type="button"
              onClick={onMergeToEssay}
              className="inline-flex items-center justify-center rounded-xl bg-orange-500 px-6 py-3 text-sm font-semibold text-white hover:bg-orange-600"
            >
              {t("writingGuideMergeToEssay")}
            </button>
          ) : null}
        </div>
      );
    }

    if (!progress.preWriteDone) {
      const ready = preDone >= 2;
      return (
        <div className="flex h-full min-h-[280px] flex-col">
          <div className="shrink-0 rounded-xl border border-zinc-200 bg-zinc-50/50 p-3 dark:border-zinc-700 dark:bg-zinc-800/50">
            <p className="mb-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">
              {t("writingGuidePromptLabel")}
            </p>
            <p className="line-clamp-4 text-sm text-zinc-900 dark:text-zinc-100">
              {prompt}
            </p>
          </div>
          {imageUrl ? (
            <div className="relative mb-3 aspect-video max-h-48 w-full overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-700">
              <Image
                src={imageUrl}
                alt=""
                fill
                className="object-contain"
                unoptimized
              />
            </div>
          ) : null}
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-2 py-6 text-center">
            {ready ? (
              <>
                <p className="max-w-xs text-sm text-zinc-600 dark:text-zinc-400">
                  {t("writingGuideWriteIntroduction")}
                </p>
                {!readOnly ? (
                  <button
                    type="button"
                    onClick={startGuidedWriting}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-orange-500 px-8 py-4 text-base font-semibold text-white shadow-md hover:bg-orange-600"
                  >
                    {t("writingGuideStartGuidedWriting")}
                    <ChevronRight className="h-5 w-5" aria-hidden />
                  </button>
                ) : null}
              </>
            ) : (
              <>
                <Lock className="h-10 w-10 text-zinc-300 dark:text-zinc-600" aria-hidden />
                <p className="max-w-xs text-sm text-zinc-500 dark:text-zinc-400">
                  {t("writingGuideUnlockLeftFirst")}
                </p>
              </>
            )}
          </div>
        </div>
      );
    }

    if (!currentSentence || progress.currentStep > total) {
      return null;
    }

    const idx = progress.currentStep - 1;

    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/50 p-3 dark:border-zinc-700 dark:bg-zinc-800/50">
          <p className="text-xs font-bold tracking-wide text-orange-600 dark:text-orange-400">
            {t("writingGuideSentenceProgress")
              .replace("{current}", String(progress.currentStep))
              .replace("{total}", String(total))}{" "}
            · {currentSentence.sectionLabel}
          </p>
          <p className="mt-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {g(currentSentence.goal)}
          </p>
        </div>

        {currentSentence.hint ? (
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            <span className="font-medium">{t("writingGuideHint")}: </span>
            {g(currentSentence.hint)}
          </p>
        ) : null}

        <textarea
          value={progress.sentenceDrafts[idx] ?? ""}
          onChange={(e) => updateDraft(idx, e.target.value)}
          readOnly={readOnly}
          rows={4}
          autoFocus
          placeholder={t("writingGuideSentencePlaceholder")}
          className="w-full resize-y rounded-xl border border-zinc-200 bg-white px-3 py-3 text-sm text-zinc-900 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-200 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-orange-600 dark:focus:ring-orange-900/40"
        />
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] text-zinc-500">
            {wordCount(progress.sentenceDrafts[idx] ?? "")} {t("writingGuideWords")}
          </p>
          {!readOnly ? (
            <button
              type="button"
              onClick={completeCurrentSentence}
              disabled={!progress.sentenceDrafts[idx]?.trim()}
              className="inline-flex items-center gap-1 rounded-xl bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {progress.currentStep < total
                ? t("writingGuideNextSentence")
                : t("writingGuideAllDone")}
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          ) : null}
        </div>

        {canMerge && progress.currentStep < total ? (
          <button
            type="button"
            onClick={onMergeToEssay}
            disabled={readOnly}
            className="w-full rounded-lg border border-zinc-200 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            {t("writingGuideMergeToEssay")}
          </button>
        ) : null}
      </div>
    );
  };

  return (
    <div
      className={`grid min-h-0 gap-0 overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-700 lg:h-[min(720px,72vh)] lg:min-h-[420px] ${gridCols}`}
    >
      <div className="flex max-h-[50vh] min-h-[280px] flex-col border-b border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-700 dark:bg-zinc-950/50 lg:max-h-none lg:min-h-0 lg:border-b-0 lg:border-r">
        <h3 className="mb-3 shrink-0 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          {t("writingGuidePanelTitle")}
        </h3>
        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain pr-1">
          {checklistRows.map(({ id, label, unlocked, complete, active }) => {
            const expanded = expandedId === id;
            const canExpand = unlocked;
            return (
              <div
                key={id}
                className={`overflow-hidden rounded-xl border ${
                  active
                    ? "border-orange-300 bg-white shadow-sm dark:border-orange-800 dark:bg-zinc-900"
                    : complete
                      ? "border-emerald-200/80 bg-white/80 dark:border-emerald-900/50 dark:bg-zinc-900/50"
                      : unlocked
                        ? "border-zinc-200 bg-white/60 dark:border-zinc-700 dark:bg-zinc-900/40"
                        : "border-zinc-200/80 bg-zinc-100/50 opacity-70 dark:border-zinc-800 dark:bg-zinc-900/20"
                }`}
              >
                <button
                  type="button"
                  disabled={!canExpand}
                  onClick={() => canExpand && setExpandedId(id)}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left disabled:cursor-not-allowed"
                  aria-expanded={expanded && canExpand}
                >
                  {complete ? (
                    <Check
                      className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden
                    />
                  ) : active ? (
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-orange-500"
                      aria-hidden
                    />
                  ) : unlocked ? (
                    <span className="inline-block h-4 w-4 shrink-0 rounded-full border-2 border-zinc-300 dark:border-zinc-600" />
                  ) : (
                    <Lock className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
                  )}
                  <span
                    className={`flex-1 text-sm font-medium ${
                      active
                        ? "text-orange-700 dark:text-orange-300"
                        : complete
                          ? "text-emerald-800 dark:text-emerald-300"
                          : "text-zinc-800 dark:text-zinc-200"
                    }`}
                  >
                    {label}
                  </span>
                  {canExpand ? (
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-zinc-400 transition ${expanded ? "rotate-180" : ""}`}
                      aria-hidden
                    />
                  ) : null}
                </button>
                {expanded && canExpand ? (
                  <div className="border-t border-zinc-100 px-3 pb-3 pt-2 dark:border-zinc-800">
                    {renderChecklistBody(id)}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex max-h-[50vh] min-h-[280px] flex-col p-4 lg:max-h-none lg:min-h-0">
        <h3 className="mb-3 shrink-0 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          {t("writingGuideWritingPanelTitle")}
        </h3>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
          {renderWritingPanel()}
        </div>
      </div>
    </div>
  );
}
