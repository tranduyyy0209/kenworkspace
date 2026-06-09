"use client";

import { MailLoginPanel } from "@/components/dolphin/mail-login-panel";
import { PreplySectionTabs } from "@/components/dolphin/preply-section-tabs";
import { useI18n } from "@/components/i18n-provider";

export default function DolphinMailLoginPage() {
  const { t } = useI18n();

  return (
    <section className="mx-auto w-full max-w-6xl rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-700 dark:bg-zinc-900 md:p-5">
      <PreplySectionTabs />
      <h1 className="sr-only">{t("mailLoginNav")}</h1>
      <div className="mx-auto w-full max-w-xl">
        <MailLoginPanel />
      </div>
    </section>
  );
}
