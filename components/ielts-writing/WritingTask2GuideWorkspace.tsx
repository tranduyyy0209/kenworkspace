"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Lock,
  Loader2,
} from "lucide-react";
import type { TranslationKey } from "@/lib/i18n";
import {
  TASK2_GUIDE_STEPS,
  buildAnalysisQuiz,
  buildEssayPlanFromIdeas,
  canCompleteTask2Step,
  completeTask2Step,
  detectTask2EssayType,
  getTask2EssayTypeMeta,
  isTask2StepComplete,
  isTask2StepUnlocked,
  mergeTask2GuideToHtml,
  stepIdToNumber,
  stepNumberToId,
  type Task2GuideStep,
  type Task2GuideStepId,
  type WritingTask2GuideProgress,
} from "@/lib/writing-task2-guide";
import {
  useTask2GuideAi,
  type SectionAction,
  type Task2GuideSectionFeedback,
} from "@/components/ielts-writing/use-task2-guide-ai";

const STEP_LABEL_KEY: Record<Task2GuideStepId, TranslationKey> = {
  analysis: "writingT2StepAnalysis",
  ideas: "writingT2StepIdeas",
  plan: "writingT2StepPlan",
  introduction: "writingT2StepIntroduction",
  body1: "writingT2StepBody1",
  body2: "writingT2StepBody2",
  conclusion: "writingT2StepConclusion",
};

type Props = {
  prompt: string;
  progress: WritingTask2GuideProgress;
  onProgressChange: (next: WritingTask2GuideProgress) => void;
  onEssayHtmlSync: (html: string) => void;
  readOnly?: boolean;
  locale: "en" | "vi";
  t: (key: TranslationKey) => string;
  editorPanel: React.ReactNode;
};

function shuffleOptions(options: string[]) {
  const copy = [...options];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

function SectionFeedbackCard({
  feedback,
  t,
}: {
  feedback: Task2GuideSectionFeedback;
  t: (key: TranslationKey) => string;
}) {
  return (
    <div
      className={`mt-3 rounded-lg border p-3 text-sm ${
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
      {feedback.to_improve.length > 0 ? (
        <ul className="mt-2 list-disc pl-4 text-zinc-600 dark:text-zinc-400">
          {feedback.to_improve.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      ) : null}
      {feedback.improved_text ? (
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

export function WritingTask2GuideWorkspace({
  prompt,
  progress,
  onProgressChange,
  onEssayHtmlSync,
  readOnly = false,
  locale,
  t,
  editorPanel,
}: Props) {
  const [mobileTab, setMobileTab] = useState<"guide" | "writing">("guide");
  const [expandedStep, setExpandedStep] = useState<Task2GuideStepId>(
    stepNumberToId(progress.step),
  );
  const [sectionFeedback, setSectionFeedback] =
    useState<Task2GuideSectionFeedback | null>(null);
  const { loading: aiLoading, error: aiError, callGuide, clearError } =
    useTask2GuideAi(locale);

  const essayType =
    progress.essayType || detectTask2EssayType(prompt);
  const meta = getTask2EssayTypeMeta(essayType);

  useEffect(() => {
    if (!progress.essayType) {
      onProgressChange({ ...progress, essayType });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seed essay type once
  }, [prompt]);

  useEffect(() => {
    setExpandedStep(stepNumberToId(progress.step));
  }, [progress.step]);

  useEffect(() => {
    onEssayHtmlSync(mergeTask2GuideToHtml(progress));
  }, [
    progress.introductionText,
    progress.body1Text,
    progress.body2Text,
    progress.conclusionText,
    onEssayHtmlSync,
  ]);

  const quizData = useMemo(() => {
    const { options, correctIndex } = buildAnalysisQuiz(essayType, locale);
    const correctAnswer = options[correctIndex]!;
    return { options: shuffleOptions(options), correctAnswer };
  }, [essayType, locale]);

  const advanceStep = (stepNum: Task2GuideStep) => {
    if (!canCompleteTask2Step(stepNum, progress)) return;
    onProgressChange(completeTask2Step(progress, stepNum));
    setMobileTab("writing");
  };

  const updateSectionText = (
    key: "introductionText" | "body1Text" | "body2Text" | "conclusionText",
    value: string,
  ) => {
    if (readOnly) return;
    onProgressChange({ ...progress, [key]: value });
    setSectionFeedback(null);
  };

  const runSectionAi = async (
    action: SectionAction,
    section: "introduction" | "body1" | "body2" | "conclusion",
    sectionText: string,
  ) => {
    clearError();
    const result = await callGuide({
      action,
      prompt,
      essayType,
      section,
      sectionText,
      essayPlan: progress.essayPlan,
    });
    if (!result.ok || !("feedback" in result)) return;
    setSectionFeedback(result.feedback);
    if (result.feedback.improved_text) {
      const key =
        section === "introduction"
          ? "introductionText"
          : section === "body1"
            ? "body1Text"
            : section === "body2"
              ? "body2Text"
              : "conclusionText";
      onProgressChange({ ...progress, [key]: result.feedback.improved_text! });
    }
  };

  const suggestIdeas = async () => {
    clearError();
    const result = await callGuide({
      action: "suggest_ideas",
      prompt,
      essayType,
    });
    if (!result.ok || !("ideas" in result)) return;
    const { body1, body2 } = result.ideas;
    onProgressChange({
      ...progress,
      body1Idea: `${body1.idea}. ${body1.reason}. Example: ${body1.example}`,
      body2Idea: `${body2.idea}. ${body2.reason}. Example: ${body2.example}`,
    });
  };

  const renderStepBody = (stepNum: Task2GuideStep) => {
    switch (stepNum) {
      case 1:
        return (
          <div className="space-y-4 text-sm">
            <div>
              <p className="text-xs font-semibold uppercase text-zinc-500">
                {t("writingT2EssayTypeLabel")}
              </p>
              <p className="mt-1 font-semibold text-zinc-900 dark:text-zinc-100">
                {locale === "vi" ? meta.labelVi : meta.labelEn}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-zinc-500">
                {t("writingT2QuestionAsks")}
              </p>
              <ul className="mt-1 list-disc pl-4 text-zinc-700 dark:text-zinc-300">
                {(locale === "vi" ? meta.questionAsksVi : meta.questionAsksEn).map(
                  (q) => (
                    <li key={q}>{q}</li>
                  ),
                )}
              </ul>
            </div>
            <fieldset>
              <legend className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                {t("writingT2QuizPrompt")}
              </legend>
              <div className="mt-2 space-y-2">
                {quizData.options.map((opt) => (
                  <label
                    key={opt}
                    className="flex cursor-pointer gap-2 rounded-lg border border-zinc-200 px-3 py-2 dark:border-zinc-700"
                  >
                    <input
                      type="radio"
                      name="t2-quiz"
                      disabled={readOnly}
                      checked={progress.analysisQuizAnswer === opt}
                      onChange={() => {
                        onProgressChange({
                          ...progress,
                          essayType,
                          analysisQuizAnswer: opt,
                          analysisQuizCorrect: opt === quizData.correctAnswer,
                        });
                      }}
                    />
                    <span className="text-zinc-800 dark:text-zinc-200">{opt}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            {!readOnly ? (
              <button
                type="button"
                disabled={!progress.analysisQuizCorrect}
                onClick={() => advanceStep(1)}
                className="inline-flex w-full items-center justify-center gap-1 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-40"
              >
                {t("writingT2Continue")}
                <ChevronRight className="h-4 w-4" aria-hidden />
              </button>
            ) : null}
          </div>
        );
      case 2:
        return (
          <div className="space-y-3 text-sm">
            <label className="block">
              <span className="font-medium">{t("writingT2Body1Idea")}</span>
              <textarea
                rows={3}
                value={progress.body1Idea}
                readOnly={readOnly}
                onChange={(e) =>
                  onProgressChange({ ...progress, body1Idea: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2 dark:border-zinc-600 dark:bg-zinc-900"
              />
            </label>
            <label className="block">
              <span className="font-medium">{t("writingT2Body2Idea")}</span>
              <textarea
                rows={3}
                value={progress.body2Idea}
                readOnly={readOnly}
                onChange={(e) =>
                  onProgressChange({ ...progress, body2Idea: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2 dark:border-zinc-600 dark:bg-zinc-900"
              />
            </label>
            {!readOnly ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void suggestIdeas()}
                  disabled={aiLoading}
                  className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-600 dark:hover:bg-zinc-800"
                >
                  {aiLoading ? t("writingT2AiWorking") : t("writingT2SuggestIdeas")}
                </button>
                <button
                  type="button"
                  disabled={!canCompleteTask2Step(2, progress)}
                  onClick={() => {
                    const plan = buildEssayPlanFromIdeas(
                      progress.body1Idea,
                      progress.body2Idea,
                      essayType,
                    );
                    onProgressChange(
                      completeTask2Step({ ...progress, essayPlan: plan }, 2),
                    );
                  }}
                  className="rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-40"
                >
                  {t("writingT2Continue")}
                </button>
              </div>
            ) : null}
          </div>
        );
      case 3:
        return (
          <div className="space-y-3 text-sm">
            {(
              [
                ["introduction", t("writingT2PlanIntro")],
                ["body1", t("writingT2PlanBody1")],
                ["body2", t("writingT2PlanBody2")],
                ["conclusion", t("writingT2PlanConclusion")],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {label}
                </p>
                <ul className="mt-1 space-y-1">
                  {progress.essayPlan[key].map((line, i) => (
                    <li key={`${key}-${i}`}>
                      <input
                        value={line}
                        readOnly={readOnly}
                        onChange={(e) => {
                          const next = [...progress.essayPlan[key]];
                          next[i] = e.target.value;
                          onProgressChange({
                            ...progress,
                            essayPlan: {
                              ...progress.essayPlan,
                              [key]: next,
                            },
                          });
                        }}
                        className="w-full rounded border border-zinc-200 px-2 py-1 text-sm dark:border-zinc-600 dark:bg-zinc-900"
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {!readOnly ? (
              <button
                type="button"
                disabled={!canCompleteTask2Step(3, progress)}
                onClick={() => advanceStep(3)}
                className="inline-flex w-full items-center justify-center gap-1 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-40"
              >
                {t("writingT2Continue")}
                <ChevronRight className="h-4 w-4" aria-hidden />
              </button>
            ) : null}
          </div>
        );
      case 4:
      case 5:
      case 6:
      case 7: {
        const section =
          stepNum === 4
            ? "introduction"
            : stepNum === 5
              ? "body1"
              : stepNum === 6
                ? "body2"
                : "conclusion";
        const textKey =
          section === "introduction"
            ? "introductionText"
            : section === "body1"
              ? "body1Text"
              : section === "body2"
                ? "body2Text"
                : "conclusionText";
        const planKey =
          section === "introduction"
            ? "introduction"
            : section === "conclusion"
              ? "conclusion"
              : section;
        const text = progress[textKey];
        const hints =
          section === "introduction"
            ? t("writingT2IntroHint")
            : section === "conclusion"
              ? t("writingT2ConclusionHint")
              : t("writingT2BodyHint");

        return (
          <div className="space-y-3 text-sm">
            <div className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-3 dark:border-zinc-700 dark:bg-zinc-800/50">
              <p className="text-xs font-semibold text-zinc-500">
                {t("writingT2YourPlan")}
              </p>
              <ul className="mt-1 list-disc pl-4 text-zinc-700 dark:text-zinc-300">
                {progress.essayPlan[planKey].map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">{hints}</p>
            <textarea
              rows={6}
              value={text}
              readOnly={readOnly}
              onChange={(e) => updateSectionText(textKey, e.target.value)}
              placeholder={t("writingT2SectionPlaceholder")}
              className="w-full rounded-xl border border-zinc-200 px-3 py-2 dark:border-zinc-600 dark:bg-zinc-900"
            />
            {!readOnly ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["check_section", "writingT2CheckParagraph"],
                      ["improve_vocab", "writingT2ImproveVocab"],
                      ["improve_grammar", "writingT2ImproveGrammar"],
                      ["make_natural", "writingT2MakeNatural"],
                    ] as const
                  ).map(([action, labelKey]) => (
                    <button
                      key={action}
                      type="button"
                      disabled={aiLoading || !text.trim()}
                      onClick={() =>
                        void runSectionAi(action, section, text)
                      }
                      className="rounded-lg border border-zinc-300 px-2 py-1 text-[11px] font-medium hover:bg-zinc-50 dark:border-zinc-600 dark:hover:bg-zinc-800"
                    >
                      {t(labelKey)}
                    </button>
                  ))}
                </div>
                {aiLoading ? (
                  <p className="flex items-center gap-2 text-xs text-zinc-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                    {t("writingT2AiWorking")}
                  </p>
                ) : null}
                {aiError ? (
                  <p className="text-xs text-rose-600">{t("writingT2AiError")}</p>
                ) : null}
                {sectionFeedback ? (
                  <SectionFeedbackCard feedback={sectionFeedback} t={t} />
                ) : null}
                <button
                  type="button"
                  disabled={!canCompleteTask2Step(stepNum, progress)}
                  onClick={() => advanceStep(stepNum)}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-40"
                >
                  {stepNum < 7 ? t("writingT2Continue") : t("writingT2Finish")}
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </button>
              </>
            ) : null}
          </div>
        );
      }
      default:
        return null;
    }
  };

  const guidePanel = (
    <div className="flex h-full min-h-0 flex-col">
      <h3 className="mb-3 shrink-0 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
        {t("writingT2GuideTitle")}
      </h3>
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain pr-1">
        {TASK2_GUIDE_STEPS.map((id) => {
          const stepNum = stepIdToNumber(id);
          const unlocked = isTask2StepUnlocked(stepNum, progress);
          const complete = isTask2StepComplete(stepNum, progress);
          const active = progress.step === stepNum;
          const expanded = expandedStep === id;

          return (
            <div
              key={id}
              className={`overflow-hidden rounded-xl border ${
                active
                  ? "border-orange-300 bg-white shadow-sm dark:border-orange-800 dark:bg-zinc-900"
                  : complete
                    ? "border-emerald-200/80 bg-white/80 dark:border-emerald-900/50"
                    : unlocked
                      ? "border-zinc-200 bg-white/60 dark:border-zinc-700"
                      : "border-zinc-200/80 opacity-60 dark:border-zinc-800"
              }`}
            >
              <button
                type="button"
                disabled={!unlocked}
                onClick={() => {
                  if (!unlocked) return;
                  setExpandedStep(id);
                  onProgressChange({ ...progress, step: stepNum });
                }}
                className="flex w-full items-center gap-2 px-3 py-2.5 text-left disabled:cursor-not-allowed"
              >
                {complete ? (
                  <Check className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                ) : active ? (
                  <ChevronRight className="h-4 w-4 shrink-0 text-orange-500" aria-hidden />
                ) : unlocked ? (
                  <span className="inline-block h-4 w-4 shrink-0 rounded-full border-2 border-zinc-300" />
                ) : (
                  <Lock className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
                )}
                <span className="flex-1 text-sm font-medium">{t(STEP_LABEL_KEY[id])}</span>
                {unlocked ? (
                  <ChevronDown
                    className={`h-4 w-4 text-zinc-400 transition ${expanded ? "rotate-180" : ""}`}
                    aria-hidden
                  />
                ) : null}
              </button>
              {expanded && unlocked ? (
                <div className="border-t border-zinc-100 px-3 pb-3 pt-2 dark:border-zinc-800">
                  {renderStepBody(stepNum)}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 lg:hidden dark:border-zinc-700 dark:bg-zinc-800">
        <button
          type="button"
          onClick={() => setMobileTab("guide")}
          className={`flex-1 rounded-md py-2 text-sm font-medium ${
            mobileTab === "guide"
              ? "bg-white shadow dark:bg-zinc-900"
              : "text-zinc-600"
          }`}
        >
          {t("writingTabGuided")}
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("writing")}
          className={`flex-1 rounded-md py-2 text-sm font-medium ${
            mobileTab === "writing"
              ? "bg-white shadow dark:bg-zinc-900"
              : "text-zinc-600"
          }`}
        >
          {t("writingT2EditorTab")}
        </button>
      </div>

      <div className="grid min-h-[520px] overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-700 lg:h-[min(720px,75vh)] lg:grid-cols-[2fr_3fr]">
        <div
          className={`min-h-[320px] border-b border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-700 dark:bg-zinc-950/50 lg:min-h-0 lg:border-b-0 lg:border-r ${
            mobileTab === "writing" ? "hidden lg:flex lg:flex-col" : "flex flex-col"
          }`}
        >
          {guidePanel}
        </div>
        <div
          className={`flex min-h-[320px] flex-col p-4 lg:min-h-0 ${
            mobileTab === "guide" ? "hidden lg:flex" : "flex"
          }`}
        >
          <h3 className="mb-3 shrink-0 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {t("writingT2EditorTitle")}
          </h3>
          <div className="min-h-0 flex-1 overflow-y-auto">{editorPanel}</div>
        </div>
      </div>
    </div>
  );
}
