"use client";

import { MailLoginPanel } from "@/components/dolphin/mail-login-panel";
import { MailLoginPoolProvider } from "@/components/dolphin/mail-login-pool-provider";
import { PreplySectionTabs } from "@/components/dolphin/preply-section-tabs";
import { useI18n } from "@/components/i18n-provider";
import { MAIL_LOGIN_SLOTS } from "@/lib/dolphin/mail-login-draft";

export default function DolphinMailLoginPage() {
  const { t } = useI18n();

  return (
    <MailLoginPoolProvider>
      <section className="mx-auto w-full max-w-6xl rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-700 dark:bg-zinc-900 md:p-5">
        <PreplySectionTabs />
        <h1 className="sr-only">{t("mailLoginNav")}</h1>
        <div className="flex flex-col gap-8">
          {MAIL_LOGIN_SLOTS.map((slot, index) => (
            <div
              key={slot}
              className={
                index > 0
                  ? "border-t border-zinc-200 pt-8 dark:border-zinc-700"
                  : undefined
              }
            >
              <h2 className="mb-4 text-sm font-bold tracking-wide text-zinc-500 dark:text-zinc-400">
                {slot}
              </h2>
              <MailLoginPanel slot={slot} showBanner={slot === "A"} />
            </div>
          ))}
        </div>
      </section>
    </MailLoginPoolProvider>
  );
}
