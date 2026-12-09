"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { LogIn } from "lucide-react";
import { AddFlashcardModal } from "@/components/ielts/AddFlashcardModal";
import { TranslatePopupPanel } from "@/components/lookup/translate-popup-panel";
import { useI18n } from "@/components/i18n-provider";
import { useAuth, useAuthModal } from "@/lib/auth-context";

function closePopupWindow() {
  try {
    window.close();
  } catch {
    /* ignore */
  }
}

function VocabPopupLoginGate({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const { user, isLoading } = useAuth();
  const { openAuthModal } = useAuthModal();

  // A session cached in this browser is enough to start; only wait when there is none.
  if (isLoading && !user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-zinc-500">
        {t("loading")}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <LogIn className="h-10 w-10 text-zinc-400" strokeWidth={1.5} />
        <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
          Log in to Ken Workspace to save vocabulary.
        </p>
        <p className="max-w-xs text-xs text-zinc-500 dark:text-zinc-400">
          Open kentranworkspace.netlify.app, sign in, then run the bookmarklet again.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal()}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
        >
          {t("logIn")}
        </button>
        <button
          type="button"
          onClick={closePopupWindow}
          className="text-xs text-zinc-500 underline"
        >
          {t("ariaClose")}
        </button>
      </div>
    );
  }

  return <>{children}</>;
}

function DefineVocabPopupInner() {
  const { t } = useI18n();
  const searchParams = useSearchParams();
  const initialWord = searchParams.get("word")?.trim() ?? "";
  const initialContext = searchParams.get("context")?.trim() ?? "";

  if (!initialWord) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
          {t("flashcardAddWordMin")}
        </p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Select a word on the page, then run the bookmarklet again.
        </p>
        <button
          type="button"
          onClick={closePopupWindow}
          className="text-xs text-zinc-500 underline hover:text-zinc-700 dark:hover:text-zinc-300"
        >
          {t("ariaClose")}
        </button>
      </div>
    );
  }

  return (
    <VocabPopupLoginGate>
      <AddFlashcardModal
        initialWord={initialWord}
        initialExample={initialContext}
        onClose={closePopupWindow}
        onSaved={closePopupWindow}
        popupWindow
        autoLookupOnMount
      />
    </VocabPopupLoginGate>
  );
}

function DefinePopupRouter() {
  const searchParams = useSearchParams();
  if (searchParams.get("mode") === "translate") {
    return <TranslatePopupPanel />;
  }
  return <DefineVocabPopupInner />;
}

export default function DefinePopupPage() {
  return (
    <Suspense>
      <DefinePopupRouter />
    </Suspense>
  );
}
