"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { WritingTask1ChartVisual } from "@/components/ielts-writing/WritingTask1ChartVisual";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Lock,
  Loader2,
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
import {
  sentenceDraftPlaceholder,
  sentenceHelperFallback,
  thinkAboutFallback,
} from "@/lib/writing-task1-guide/guide-family-copy";
import type { TranslationKey } from "@/lib/i18n";
import {
  useTask1GuideAi,
  type Task1GuideSentenceFeedback,
} from "@/components/ielts-writing/use-task1-guide-ai";
import { resolveTask1ImageForFeedback } from "@/lib/writing-task1-chart/storage";
import { GUIDE_FEEDBACK_PARSE_FAILED } from "@/lib/writing-task2-guide-section-feedback";

type Props = {
  guide: WritingTask1Guide;
  prompt: string;
  imageUrl?: string | null;
  /** Parent shows prompt + chart in a side column (e.g. split layout). */
  referenceVisualShownAside?: boolean;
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

function SentenceFeedbackCard({
  feedback,
  t,
}: {
  feedback: Task1GuideSentenceFeedback;
  t: (key: TranslationKey) => string;
}) {
  return (
    <div
      className={`rounded-lg border p-3 text-sm ${
        feedback.acceptable
          ? "border-emerald-200 bg-emerald-50/80 dark:border-emerald-900 dark:bg-emerald-950/30"
          : "border-amber-200 bg-amber-50/80 dark:border-amber-900 dark:bg-amber-950/30"
      }`}
    >
      <p className="font-medium text-zinc-900 dark:text-zinc-100">
        {feedback.summary}
      </p>
      {feedback.strengths.length > 0 ? (
        <ul className="mt-2 list-disc pl-4 text-zinc-700 dark:text-zinc-300">
          {feedback.strengths.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      ) : null}
      {!feedback.acceptable && feedback.to_improve.length > 0 ? (
        <ul className="mt-2 list-disc pl-4 text-zinc-600 dark:text-zinc-400">
          {feedback.to_improve.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      ) : null}
      {!feedback.acceptable && feedback.improved_text ? (
        <>
          <p className="mt-2 text-xs text-zinc-500">{t("writingT2ImprovedVersion")}</p>
          <p className="mt-1 whitespace-pre-wrap rounded border border-zinc-200 bg-white p-2 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
            {feedback.improved_text}
          </p>
        </>
      ) : null}
    </div>
  );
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
      <WritingTask1ChartVisual
        imageUrl={imageUrl}
        alt=""
        className={`relative w-full overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-700 ${
          compact ? "h-48 min-h-[12rem]" : "h-64 min-h-[16rem] lg:h-72 lg:min-h-[18rem]"
        }`}
      />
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
  referenceVisualShownAside = false,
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
  const [expandedId, setExpandedId] = useState<GuideChecklistId | null>(activeId);
  const [showAllDoneScreen, setShowAllDoneScreen] = useState(false);
  const [frameworkExpanded, setFrameworkExpanded] = useState(false);
  const [sentenceFeedback, setSentenceFeedback] =
    useState<Task1GuideSentenceFeedback | null>(null);
  const feedbackByStepRef = useRef<Map<number, Task1GuideSentenceFeedback>>(
    new Map(),
  );
  const { loading: aiLoading, error: aiError, checkSentence, clearError } =
    useTask1GuideAi(locale);
  const allDraftsFilled = guide.sentences.every((_, i) =>
    Boolean(progress.sentenceDrafts[i]?.trim()),
  );
  const currentSentence = guide.sentences[progress.currentStep - 1];
  const canMerge = progress.sentenceDrafts.some((s) => s.trim().length > 0);
  const currentIdx = progress.currentStep - 1;
  const currentDraft = progress.sentenceDrafts[currentIdx]?.trim() ?? "";
  const canAdvanceSentence = currentDraft.length > 0;

  useEffect(() => {
    // Auto-focus the active step unless user collapsed it.
    setExpandedId((prev) => (prev === null ? null : activeId));
  }, [activeId]);

  useEffect(() => {
    if (!allDraftsFilled) setShowAllDoneScreen(false);
  }, [allDraftsFilled]);

  useEffect(() => {
    if (progress.preWriteDone) setFrameworkExpanded(false);
  }, [progress.preWriteDone]);

  useEffect(() => {
    const idx = progress.currentStep - 1;
    if (progress.sentenceChecked[idx]) {
      setSentenceFeedback(feedbackByStepRef.current.get(idx) ?? null);
    } else {
      setSentenceFeedback(null);
    }
  }, [progress.currentStep, progress.sentenceChecked]);

  const mergedGuideAndWriting = referenceVisualShownAside;
  const gridCols = mergedGuideAndWriting
    ? "lg:grid-cols-1"
    : progress.preWriteDone
      ? "lg:grid-cols-[35fr_65fr]"
      : "lg:grid-cols-[45fr_55fr]";

  const guideColumnClass = mergedGuideAndWriting
    ? "lg:border-b"
    : "lg:border-b-0 lg:border-r";

  const updateDraft = (index: number, value: string) => {
    if (readOnly) return;
    const sentenceDrafts = [...progress.sentenceDrafts];
    sentenceDrafts[index] = value;
    const sentenceChecked = [...progress.sentenceChecked];
    if (sentenceChecked[index]) sentenceChecked[index] = false;
    feedbackByStepRef.current.delete(index);
    onProgressChange({ ...progress, sentenceDrafts, sentenceChecked });
    if (index === currentIdx) setSentenceFeedback(null);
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
      maxStepReached: 1,
    });
    setShowAllDoneScreen(false);
    setExpandedId("introduction");
    setFrameworkExpanded(false);
  };

  const goToSentence = (stepNum: number) => {
    if (!progress.preWriteDone || readOnly) return;
    if (stepNum < 1 || stepNum > progress.maxStepReached) return;
    onProgressChange({ ...progress, currentStep: stepNum });
    setShowAllDoneScreen(false);
    const sentence = guide.sentences[stepNum - 1];
    if (sentence) {
      const checklistForSection: Record<
        WritingTask1GuideSection,
        GuideChecklistId
      > = {
        introduction: "introduction",
        overview: "overview",
        body1: "body1",
        body2: "body2",
      };
      setExpandedId(checklistForSection[sentence.section]);
    }
  };

  const goBack = () => {
    if (progress.currentStep <= 1) return;
    goToSentence(progress.currentStep - 1);
  };

  const checkCurrentSentence = async () => {
    if (readOnly || !currentSentence) return;
    const text = progress.sentenceDrafts[currentIdx]?.trim();
    if (!text) return;
    clearError();
    const resolvedImageUrl = await resolveTask1ImageForFeedback(imageUrl ?? null);
    const result = await checkSentence({
      prompt,
      chartType: guide.chartType,
      section: currentSentence.section,
      sectionLabel: currentSentence.sectionLabel,
      sentenceGoal: g(currentSentence.goal),
      sentenceHint: currentSentence.hint ? g(currentSentence.hint) : undefined,
      sentenceText: text,
      imageUrl: resolvedImageUrl,
    });
    if (!result.ok) return;
    setSentenceFeedback(result.feedback);
    feedbackByStepRef.current.set(currentIdx, result.feedback);
    const sentenceChecked = [...progress.sentenceChecked];
    sentenceChecked[currentIdx] = true;
    onProgressChange({ ...progress, sentenceChecked });
  };

  const advanceSentence = () => {
    if (readOnly || !currentSentence || !canAdvanceSentence) return;
    if (progress.currentStep >= total) {
      setShowAllDoneScreen(true);
      return;
    }
    const nextStep = progress.currentStep + 1;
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
      currentStep: nextStep,
      maxStepReached: Math.max(progress.maxStepReached, nextStep),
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

  const completedSteps = useMemo(
    () => checklistRows.filter((x) => x.complete).length,
    [checklistRows],
  );
  const totalSteps = checklistRows.length;
  const progressPct =
    totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;
  const completedLabels = useMemo(
    () => checklistRows.filter((x) => x.complete).map((x) => x.label),
    [checklistRows],
  );

  const sectionProgress = useMemo(() => {
    const out: Partial<Record<GuideChecklistId, { done: number; total: number }>> = {};
    for (const id of GUIDE_CHECKLIST_ORDER) {
      if (id === "understand") {
        out[id] = { done: preDone >= 1 ? 1 : 0, total: 1 };
        continue;
      }
      if (id === "grouping") {
        out[id] = { done: preDone >= 2 ? 1 : 0, total: 1 };
        continue;
      }
      const section = CHECKLIST_TO_SECTION[id];
      if (!section) continue;
      const { steps } = guideSectionSentenceRange(section, guide);
      const done = steps.filter((s) =>
        Boolean(progress.sentenceDrafts[s - 1]?.trim()),
      ).length;
      out[id] = { done, total: steps.length };
    }
    return out;
  }, [guide, preDone, progress.sentenceDrafts]);

  const renderChecklistBody = (id: GuideChecklistId) => {
    if (id === "understand") {
      return (
        <div className="space-y-2.5 text-sm leading-relaxed text-zinc-800 dark:text-zinc-100">
          <p className="rounded-lg border border-amber-200/80 bg-amber-50/60 px-3 py-2 text-sm text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-100">
            {g(guide.introNote)}
          </p>
          {(guide.tableRows?.length || !referenceVisualShownAside) && (
            <TaskVisual guide={guide} imageUrl={imageUrl} compact={referenceVisualShownAside} />
          )}
          {guide.preWriteSteps[0] ? (
            <div>
              {guide.preWriteSteps[0].title ? (
                <p className="font-semibold">{g(guide.preWriteSteps[0].title)}</p>
              ) : null}
              {g(guide.preWriteSteps[0].body) ? (
                <p className="mt-1 text-zinc-700 dark:text-zinc-300">
                  {g(guide.preWriteSteps[0].body)}
                </p>
              ) : null}
              {guide.preWriteSteps[0].bullets?.length ? (
                <ul className="mt-2 list-disc space-y-1 pl-4 text-zinc-700 dark:text-zinc-300">
                  {guide.preWriteSteps[0].bullets.map((b) => (
                    <li key={g(b)}>{g(b)}</li>
                  ))}
                </ul>
              ) : null}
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
        <div className="space-y-2.5 text-sm leading-relaxed text-zinc-800 dark:text-zinc-100">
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
    const currentOnly =
      progress.preWriteDone && currentSentence?.section === section
        ? steps.filter((s) => s === progress.currentStep)
        : [];
    const stepsToShow = currentOnly.length ? currentOnly : steps.slice(0, 0);
    if (stepsToShow.length === 0) {
      return (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Complete the current step to continue.
        </p>
      );
    }
    return (
      <ol className="space-y-2 text-sm leading-snug text-zinc-700 dark:text-zinc-300">
        {stepsToShow.map((stepNum) => {
          const s = guide.sentences[stepNum - 1]!;
          const done = Boolean(progress.sentenceDrafts[stepNum - 1]?.trim());
          const isCurrent = progress.preWriteDone && progress.currentStep === stepNum;
          const canJump =
            progress.preWriteDone &&
            !readOnly &&
            stepNum <= progress.maxStepReached;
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
                <div className="min-w-0 flex-1">
                  {canJump ? (
                    <button
                      type="button"
                      onClick={() => goToSentence(stepNum)}
                      className={`w-full min-w-0 whitespace-normal break-words text-left font-medium leading-snug ${
                        isCurrent
                          ? "text-orange-800 dark:text-orange-200"
                          : "text-zinc-900 hover:underline dark:text-zinc-100"
                      }`}
                    >
                      {g(s.goal)}
                    </button>
                  ) : (
                    <p className="min-w-0 whitespace-normal break-words font-medium leading-snug text-zinc-900 dark:text-zinc-100">
                      {g(s.goal)}
                    </p>
                  )}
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
    if (showAllDoneScreen && allDraftsFilled) {
      return (
        <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-4 px-4 text-center">
          <div className="rounded-full bg-emerald-100 p-3 dark:bg-emerald-950/50">
            <Check className="h-8 w-8 text-emerald-600 dark:text-emerald-400" aria-hidden />
          </div>
          <p className="max-w-sm text-sm text-zinc-600 dark:text-zinc-400">
            {t("writingGuideAllSectionsDone")}
          </p>
          {!readOnly ? (
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={onMergeToEssay}
                className="inline-flex items-center justify-center rounded-xl bg-orange-500 px-6 py-3 text-sm font-semibold text-white hover:bg-orange-600"
              >
                {t("writingGuideMergeToEssay")}
              </button>
              <button
                type="button"
                onClick={() => goToSentence(total)}
                className="text-sm font-medium text-zinc-600 underline hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                {t("writingGuideEditSentence")}
              </button>
            </div>
          ) : null}
        </div>
      );
    }

    if (!progress.preWriteDone) {
      const ready = preDone >= 2;
      return (
        <div className="flex h-full min-h-[240px] flex-col gap-2">
          {!referenceVisualShownAside && imageUrl ? (
            <WritingTask1ChartVisual
              imageUrl={imageUrl}
              alt=""
              className="relative min-h-0 flex-1 overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-700"
            />
          ) : null}
          <div
            className={`flex shrink-0 flex-col items-center justify-center gap-2 text-center ${
              referenceVisualShownAside || !imageUrl ? "min-h-[240px] flex-1" : "py-2"
            }`}
          >
            {ready ? (
              <>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  {t("writingGuideWriteIntroduction")}
                </p>
                {!readOnly ? (
                  <button
                    type="button"
                    onClick={startGuidedWriting}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-6 py-3 text-sm font-semibold text-white shadow-md hover:bg-orange-600"
                  >
                    {t("writingGuideStartGuidedWriting")}
                    <ChevronRight className="h-4 w-4" aria-hidden />
                  </button>
                ) : null}
              </>
            ) : (
              <>
                <Lock className="h-8 w-8 text-zinc-300 dark:text-zinc-600" aria-hidden />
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

    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        {(() => {
          const goalText = g(currentSentence.goal);
          const raw = currentSentence as unknown as {
            examples?: string[] | { en?: string[]; vi?: string[] };
            avoid?: string[] | { en?: string[]; vi?: string[] };
          };
          const localeKey = locale === "vi" ? "vi" : "en";
          const examples =
            Array.isArray(raw.examples)
              ? raw.examples
              : raw.examples && typeof raw.examples === "object"
                ? (raw.examples[localeKey] ?? [])
                : [];
          const avoid =
            Array.isArray(raw.avoid)
              ? raw.avoid
              : raw.avoid && typeof raw.avoid === "object"
                ? (raw.avoid[localeKey] ?? [])
                : [];
          const fallback = sentenceHelperFallback(
            guide.family,
            currentSentence.section,
            goalText,
          );
          const finalGoal =
            goalText && goalText.trim().length <= 72 ? goalText : fallback.goal;
          const finalExamples = examples.length ? examples : fallback.examples;
          const finalAvoid = avoid.length ? avoid : fallback.avoid;
          const promptLine = currentSentence.hint
            ? g(currentSentence.hint)
            : thinkAboutFallback(guide.family, currentSentence.section)[0] ?? "";

          return (
            <>
              <div className="shrink-0">
                <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  {t("writingGuideSentenceProgress")
                    .replace("{current}", String(progress.currentStep))
                    .replace("{total}", String(total))}
                  {" · "}
                  {currentSentence.sectionLabel}
                </p>
                <p className="mt-1 line-clamp-2 text-sm font-semibold leading-snug text-zinc-900 dark:text-zinc-100">
                  {goalText}
                </p>
                {promptLine ? (
                  <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-sky-800 dark:text-sky-200/90">
                    {promptLine}
                  </p>
                ) : null}
              </div>

              <textarea
                value={progress.sentenceDrafts[currentIdx] ?? ""}
                onChange={(e) => updateDraft(currentIdx, e.target.value)}
                readOnly={readOnly}
                rows={6}
                autoFocus
                placeholder={`${sentenceDraftPlaceholder(guide.family, currentSentence.section)}\n\n${t("writingGuideSentencePlaceholder")}`}
                className="min-h-[11rem] w-full flex-1 resize-y rounded-xl border border-zinc-200 bg-white px-3 py-3 text-base leading-relaxed text-zinc-900 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-200 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-orange-600 dark:focus:ring-orange-900/40 md:min-h-[9rem] lg:min-h-[10rem]"
              />

              <details className="shrink-0 rounded-lg border border-zinc-200 bg-zinc-50/80 text-sm dark:border-zinc-700 dark:bg-zinc-900/50">
                <summary className="cursor-pointer select-none px-3 py-2 text-xs font-medium text-zinc-600 dark:text-zinc-300">
                  {t("writingGuideWritingTips")}
                </summary>
                <div className="space-y-2 border-t border-zinc-200 px-3 py-2.5 dark:border-zinc-700">
                  <p className="text-xs text-zinc-700 dark:text-zinc-200">{finalGoal}</p>
                  <ul className="space-y-1 text-xs text-zinc-600 dark:text-zinc-300">
                    {finalExamples.slice(0, 2).map((ex) => (
                      <li key={ex} className="break-words">
                        <span className="font-medium text-zinc-500">+ </span>
                        {ex}
                      </li>
                    ))}
                  </ul>
                  <ul className="space-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {finalAvoid.slice(0, 2).map((x) => (
                      <li key={x} className="break-words">
                        <span className="font-medium">− </span>
                        {x}
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            </>
          );
        })()}

        {aiLoading ? (
          <p className="flex items-center gap-2 text-xs text-zinc-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            {t("writingT2AiWorking")}
          </p>
        ) : null}
        {aiError ? (
          <p className="text-xs text-rose-600 dark:text-rose-400">{t("writingT2AiError")}</p>
        ) : null}
        {sentenceFeedback &&
        sentenceFeedback.summary !== GUIDE_FEEDBACK_PARSE_FAILED ? (
          <SentenceFeedbackCard feedback={sentenceFeedback} t={t} />
        ) : null}

        <div className="sticky bottom-0 z-10 -mx-3 shrink-0 border-t border-zinc-200 bg-white/95 px-3 py-2 backdrop-blur-sm dark:border-zinc-700 dark:bg-zinc-950/95">
          <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {!readOnly && progress.currentStep > 1 ? (
              <button
                type="button"
                onClick={goBack}
                className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden />
                {t("writingGuideBack")}
              </button>
            ) : null}
            <p className="text-[11px] text-zinc-500">
              {wordCount(progress.sentenceDrafts[currentIdx] ?? "")}{" "}
              {t("writingGuideWords")}
            </p>
          </div>
          {!readOnly ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void checkCurrentSentence()}
                disabled={!canAdvanceSentence || aiLoading}
                className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                {t("writingGuideCheckSentence")}
              </button>
              <button
                type="button"
                onClick={advanceSentence}
                disabled={!canAdvanceSentence}
                className="inline-flex items-center gap-1 rounded-xl bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {progress.currentStep < total
                  ? t("writingGuideContinue")
                  : t("writingGuideAllDone")}
                <ChevronRight className="h-4 w-4" aria-hidden />
              </button>
            </div>
          ) : null}
          </div>
        </div>

        {canMerge && !showAllDoneScreen ? (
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

  const guidePanel = (
    <div
      className={`flex min-h-[240px] flex-col border-b border-zinc-200 bg-zinc-50/80 p-3 dark:border-zinc-700 dark:bg-zinc-950/50 ${guideColumnClass}`}
    >
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <h3 className="min-w-0 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Writing Framework
        </h3>
        <div className="flex shrink-0 items-center gap-2">
          <p className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
            {completedSteps}/{totalSteps}
          </p>
          {mergedGuideAndWriting && progress.preWriteDone ? (
            <button
              type="button"
              onClick={() => setFrameworkExpanded(false)}
              className="rounded-md p-0.5 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              aria-label={t("writingGuideFrameworkToggle")}
            >
              <ChevronDown className="h-4 w-4 rotate-180" aria-hidden />
            </button>
          ) : null}
        </div>
      </div>
      <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
        <div
          className="h-full rounded-full bg-sky-500 transition-[width] duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>
      <p className="mb-2 hidden text-[11px] text-zinc-500 sm:block dark:text-zinc-400">
        {"█".repeat(Math.floor(progressPct / 10))}
        {"░".repeat(10 - Math.floor(progressPct / 10))} {progressPct}%
      </p>
      {completedLabels.length ? (
        <p className="mb-2 line-clamp-2 text-[11px] text-emerald-700 dark:text-emerald-300">
          ✓ {completedLabels.join(" · ")}
        </p>
      ) : null}
      <div className="space-y-1 pr-1">
        {checklistRows.map(({ id, label, unlocked, complete, active }) => {
          const expanded = expandedId === id;
          const canExpand = unlocked;
          const state = complete ? "completed" : active ? "current" : "upcoming";
          if (state === "completed") return null;
          const prog = sectionProgress[id];
          return (
            <div
              key={id}
              className={`overflow-hidden rounded-xl border ${
                state === "current"
                  ? "border-sky-300 bg-sky-50/60 shadow-sm dark:border-sky-800 dark:bg-sky-950/20"
                  : "border-zinc-200 bg-white/60 dark:border-zinc-700 dark:bg-zinc-900/40"
              }`}
            >
              <button
                type="button"
                disabled={!canExpand}
                onClick={() =>
                  canExpand &&
                  setExpandedId((prev) => (prev === id ? null : id))
                }
                className="flex w-full items-center gap-2 px-2.5 py-2 text-left disabled:cursor-not-allowed"
                aria-expanded={expanded && canExpand}
              >
                {!unlocked ? (
                  <Lock className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
                ) : (
                  <span
                    className={`mt-0.5 inline-block h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                      state === "current"
                        ? "border-sky-500 bg-sky-500/20"
                        : "border-zinc-300 bg-transparent dark:border-zinc-600"
                    }`}
                    aria-hidden
                  />
                )}
                <span
                  className={`flex-1 text-sm font-medium ${
                    state === "current"
                      ? "text-sky-800 dark:text-sky-200"
                      : !unlocked
                        ? "text-zinc-400 dark:text-zinc-500"
                        : "text-zinc-600 dark:text-zinc-300"
                  }`}
                >
                  {state === "current" ? `▶ ${label}` : !unlocked ? `🔒 ${label}` : `○ ${label}`}
                  {prog ? ` (${prog.done}/${prog.total})` : ""}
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
  );

  const writingPanel = (
    <div className="flex min-h-0 flex-1 flex-col p-3">
      <div className="flex min-h-0 flex-1 flex-col pr-1">
        {renderWritingPanel()}
      </div>
    </div>
  );

  const frameworkCompactBar =
    progress.preWriteDone && !frameworkExpanded ? (
      <button
        type="button"
        onClick={() => setFrameworkExpanded(true)}
        className="flex w-full items-center justify-between gap-2 border-t border-zinc-200 bg-zinc-50/90 px-3 py-2.5 text-left text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900/80 dark:text-zinc-300 dark:hover:bg-zinc-800"
      >
        <span>
          {t("writingGuideFrameworkToggle")} · {progress.currentStep}/{total} ·{" "}
          {progressPct}%
        </span>
        <ChevronDown className="h-4 w-4 shrink-0" aria-hidden />
      </button>
    ) : null;

  return (
    <div
      className={`grid gap-0 rounded-xl border border-zinc-200 dark:border-zinc-700 ${gridCols}`}
    >
      {mergedGuideAndWriting ? (
        <div className="flex min-h-[min(70vh,32rem)] flex-col md:min-h-[28rem]">
          {progress.preWriteDone ? (
            <>
              {writingPanel}
              {frameworkCompactBar}
              {frameworkExpanded ? (
                <div className="max-h-[38vh] shrink-0 overflow-y-auto border-t border-zinc-200 dark:border-zinc-700">
                  {guidePanel}
                </div>
              ) : null}
            </>
          ) : (
            <>
              {guidePanel}
              <div className="border-t border-zinc-200 dark:border-zinc-700" />
              {writingPanel}
            </>
          )}
        </div>
      ) : (
        <>
          {guidePanel}
          {writingPanel}
        </>
      )}
    </div>
  );
}
