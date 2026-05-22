"use client";

import { NotebookText } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { FlashcardPracticeHub } from "@/components/flashcards/FlashcardPracticeHub";
import { FlashcardsSubnav } from "@/components/flashcards/FlashcardsSubnav";

export default function FlashcardPracticePage() {
  const { t } = useI18n();

  return (
    <div className="w-full min-w-0 px-4 py-8 sm:px-6">
      <h1 className="mb-4 flex items-center gap-2.5 text-2xl font-bold text-zinc-900 no-underline decoration-transparent dark:text-zinc-100">
        <NotebookText className="h-6 w-6" />
        {t("ieltsVocabNotes")}
      </h1>

      <FlashcardsSubnav />

      <FlashcardPracticeHub />
    </div>
  );
}
