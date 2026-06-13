"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "react-toastify";
import {
  MailLoginPanel,
  type MailLoginPanelHandle,
} from "@/components/dolphin/mail-login-panel";
import { MailLoginPoolProvider } from "@/components/dolphin/mail-login-pool-provider";
import { PreplySectionTabs } from "@/components/dolphin/preply-section-tabs";
import {
  DOLPHIN_TOOL_ADD_SLOT_BTN_CLASS,
  DOLPHIN_TOOL_PRIMARY_BTN_INLINE_CLASS,
  DOLPHIN_TOOL_TOOLBAR_CLASS,
  DOLPHIN_TOOL_TOOLBAR_PRIMARY_CELL_CLASS,
} from "@/components/dolphin/shared/field";
import { useI18n } from "@/components/i18n-provider";
import {
  MAIL_LOGIN_SLOTS,
  loadMailLoginVisibleSlotCount,
  saveMailLoginVisibleSlotCount,
  type MailLoginSlot,
} from "@/lib/dolphin/mail-login-draft";

export default function DolphinMailLoginPage() {
  const { t } = useI18n();
  const panelRefs = useRef<Record<MailLoginSlot, MailLoginPanelHandle | null>>({
    A: null,
    B: null,
    C: null,
  });
  const [visibleCount, setVisibleCount] = useState(1);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchStep, setBatchStep] = useState<MailLoginSlot | null>(null);

  useEffect(() => {
    setVisibleCount(loadMailLoginVisibleSlotCount());
  }, []);

  const visibleSlots = useMemo(
    () => MAIL_LOGIN_SLOTS.slice(0, visibleCount),
    [visibleCount],
  );

  const canAddSlot = visibleCount < MAIL_LOGIN_SLOTS.length;

  const addSlot = useCallback(() => {
    setVisibleCount((prev) => {
      if (prev >= MAIL_LOGIN_SLOTS.length) return prev;
      const next = prev + 1;
      saveMailLoginVisibleSlotCount(next);
      return next;
    });
  }, []);

  const runAllSlots = useCallback(async () => {
    if (batchBusy) return;
    const slots = visibleSlots.filter((slot) =>
      panelRefs.current[slot]?.isReady(),
    );
    if (slots.length === 0) {
      toast.info(t("mailLoginBatchNothingReady"));
      return;
    }

    setBatchBusy(true);
    let ok = 0;
    let failed = 0;

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i]!;
      setBatchStep(slot);
      const stopAfter = i < slots.length - 1;
      const result = await panelRefs.current[slot]!.runIfReady({
        quietToasts: true,
        stopProfileAfter: stopAfter,
      });
      if (result === "success") ok += 1;
      else if (result === "failed") failed += 1;
    }

    setBatchStep(null);
    setBatchBusy(false);

    if (ok > 0 && failed === 0) {
      toast.success(t("mailLoginBatchDone").replace("{n}", String(ok)));
    } else if (ok > 0) {
      toast.warning(
        t("mailLoginBatchPartial")
          .replace("{ok}", String(ok))
          .replace("{failed}", String(failed)),
      );
    } else {
      toast.error(t("mailLoginBatchFailed"));
    }
  }, [batchBusy, t, visibleSlots]);

  return (
    <MailLoginPoolProvider>
      <section className="mx-auto w-full max-w-6xl rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-700 dark:bg-zinc-900 md:p-5">
        <PreplySectionTabs />
        <h1 className="sr-only">{t("mailLoginNav")}</h1>

        <div className={DOLPHIN_TOOL_TOOLBAR_CLASS}>
          <div>
            {canAddSlot ? (
              <button
                type="button"
                onClick={addSlot}
                disabled={batchBusy}
                title={t("mailLoginAddSlot")}
                aria-label={t("mailLoginAddSlot")}
                className={DOLPHIN_TOOL_ADD_SLOT_BTN_CLASS}
              >
                <Plus className="h-4 w-4" aria-hidden />
              </button>
            ) : null}
          </div>
          <div className={DOLPHIN_TOOL_TOOLBAR_PRIMARY_CELL_CLASS}>
            <button
              type="button"
              onClick={() => void runAllSlots()}
              disabled={batchBusy}
              className={DOLPHIN_TOOL_PRIMARY_BTN_INLINE_CLASS}
            >
              {batchBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : null}
              {batchBusy && batchStep
                ? t("mailLoginBatchRunning").replace("{slot}", batchStep)
                : t("mailLoginBatchSubmit")}
            </button>
          </div>
          <div aria-hidden="true" />
        </div>

        <div className="flex flex-col gap-8">
          {visibleSlots.map((slot, index) => (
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
              <MailLoginPanel
                ref={(handle) => {
                  panelRefs.current[slot] = handle;
                }}
                slot={slot}
                showBanner={slot === "A"}
                hideSubmit
              />
            </div>
          ))}
        </div>
      </section>
    </MailLoginPoolProvider>
  );
}
