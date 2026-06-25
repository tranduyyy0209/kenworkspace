"use client";

import { Suspense } from "react";
import { LogIn } from "lucide-react";
import { ReadListenPopupPanel } from "@/components/articles/read-listen-popup-panel";
import { useI18n } from "@/components/i18n-provider";
import { useAuth, useAuthModal } from "@/lib/auth-context";

function closePopupWindow() {
  try {
    window.close();
  } catch {
    /* ignore */
  }
}

function ReadPopupLoginGate({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const { user, isLoading } = useAuth();
  const { openAuthModal } = useAuthModal();

  if (isLoading) {
    return (
      <div className="flex min-h-[200px] items-center justify-center text-xs text-zinc-500">
        {t("loading")}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 px-4 text-center">
        <LogIn className="h-8 w-8 text-zinc-400" strokeWidth={1.5} />
        <p className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
          Log in at Ken Workspace, then run the bookmark again.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal()}
          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
        >
          {t("logIn")}
        </button>
        <button
          type="button"
          onClick={closePopupWindow}
          className="text-[10px] text-zinc-500 underline"
        >
          {t("ariaClose")}
        </button>
      </div>
    );
  }

  return <>{children}</>;
}

export default function ReadPopupPage() {
  return (
    <Suspense
      fallback={
        <div className="p-4 text-xs text-zinc-500">…</div>
      }
    >
      <ReadPopupLoginGate>
        <ReadListenPopupPanel />
      </ReadPopupLoginGate>
    </Suspense>
  );
}
