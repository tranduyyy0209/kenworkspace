"use client";

import { useState } from "react";
import { Check, NotebookPen } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import type { IeltsQuestionTutorContextPayload } from "@/lib/ielts-question-tutor-types";
import { MistakeFormModal } from "@/components/ielts/mistakes/MistakeFormModal";
import { createMistake } from "@/components/ielts/mistakes/use-ielts-mistakes";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

/**
 * "Log mistake" next to a wrong answer in the Reading / Listening review: opens the
 * mistake form prefilled with this question, and asks the AI to fill it in.
 */
export function LogMistakeButton({ context }: { context: IeltsQuestionTutorContextPayload }) {
  const { user } = useAuth();
  const { t } = useMistakesT();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  if (!user) return null;

  const cambridge = /^cambridge-\d{1,2}$/.test(context.setId) && /^test-\d$/.test(context.testId);
  const userAnswer = context.userAnswer && context.userAnswer !== "(blank)" ? context.userAnswer : "";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
          saved
            ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
            : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200 dark:hover:bg-rose-500/20"
        }`}
        title={t("logButtonTitle")}
      >
        {saved ? <Check className="h-3.5 w-3.5" aria-hidden /> : <NotebookPen className="h-3.5 w-3.5" aria-hidden />}
        {saved ? t("logButtonDone") : t("logButton")}
      </button>
      {open ? (
        <MistakeFormModal
          prefill={{
            skill: context.skill,
            setId: cambridge ? context.setId : null,
            testId: cambridge ? context.testId : null,
            questionNumbers: [context.questionNumber],
            userAnswer,
          }}
          autoSuggest={cambridge}
          source="review"
          onClose={() => setOpen(false)}
          onSave={async (input) => {
            await createMistake(input);
            setSaved(true);
          }}
        />
      ) : null}
    </>
  );
}
