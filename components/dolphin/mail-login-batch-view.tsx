"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "react-toastify";
import {
  MailLoginPanel,
  type MailLoginPanelHandle,
} from "@/components/dolphin/mail-login-panel";
import { MailLoginPoolProvider } from "@/components/dolphin/mail-login-pool-provider";
import {
  DOLPHIN_TOOL_DENSE_ADD_SLOT_BTN_CLASS,
  DOLPHIN_TOOL_DENSE_PRIMARY_BTN_CLASS,
  DOLPHIN_TOOL_PRIMARY_BTN_CLASS,
  DOLPHIN_TOOL_SECONDARY_BTN_CLASS,
  DOLPHIN_TOOL_COMPACT_BTN_SECONDARY_CLASS,
  DOLPHIN_TOOL_SECTION_CLASS,
  DOLPHIN_TOOL_SECTION_TITLE_CLASS,
  DOLPHIN_TOOL_TERTIARY_BTN_CLASS,
} from "@/components/dolphin/shared/field";
import { useI18n } from "@/components/i18n-provider";
import {
  MAIL_LOGIN_SLOTS,
  loadMailLoginDraft,
  loadMailLoginVisibleSlotCount,
  mailLoginSlotNumber,
  saveMailLoginVisibleSlotCount,
  type MailLoginSlot,
} from "@/lib/dolphin/mail-login-draft";
import type { NotesMailProvider } from "@/lib/dolphin/types";
import type { TranslationKey } from "@/lib/i18n";

function batchSubmitLabelKey(
  providers: NotesMailProvider[],
): TranslationKey {
  if (providers.length === 0) return "mailLoginBatchSubmit";
  if (providers.every((p) => p === "hotmail")) {
    return "mailLoginBatchSubmitOutlook";
  }
  if (providers.every((p) => p === "gmail")) {
    return "mailLoginBatchSubmitGmail";
  }
  return "mailLoginBatchSubmitMixed";
}

export function MailLoginBatchView({ compact }: { compact?: boolean }) {
  const { t } = useI18n();
  const panelRefs = useRef<Record<MailLoginSlot, MailLoginPanelHandle | null>>({
    A: null,
    B: null,
    C: null,
  });
  const [visibleCount, setVisibleCount] = useState(1);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchStep, setBatchStep] = useState<MailLoginSlot | null>(null);
  const batchCancelRef = useRef(false);
  const [slotProviders, setSlotProviders] = useState<
    Record<MailLoginSlot, NotesMailProvider>
  >(() => ({
    A: loadMailLoginDraft("A")?.mailProvider ?? "gmail",
    B: loadMailLoginDraft("B")?.mailProvider ?? "gmail",
    C: loadMailLoginDraft("C")?.mailProvider ?? "gmail",
  }));

  const handleProviderChange = useCallback(
    (slot: MailLoginSlot, provider: NotesMailProvider) => {
      setSlotProviders((prev) =>
        prev[slot] === provider ? prev : { ...prev, [slot]: provider },
      );
    },
    [],
  );

  useEffect(() => {
    setVisibleCount(loadMailLoginVisibleSlotCount());
  }, []);

  const visibleSlots = useMemo(
    () => MAIL_LOGIN_SLOTS.slice(0, visibleCount),
    [visibleCount],
  );

  const batchSubmitLabel = useMemo(() => {
    const providers = visibleSlots.map((slot) => slotProviders[slot]);
    return t(batchSubmitLabelKey(providers));
  }, [slotProviders, t, visibleSlots]);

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

    batchCancelRef.current = false;
    setBatchBusy(true);
    let ok = 0;
    let failed = 0;
    let cancelled = false;

    for (let i = 0; i < slots.length; i++) {
      if (batchCancelRef.current) {
        cancelled = true;
        break;
      }
      const slot = slots[i]!;
      setBatchStep(slot);
      const stopAfter = i < slots.length - 1;
      const result = await panelRefs.current[slot]!.runIfReady({
        quietToasts: true,
        stopProfileAfter: stopAfter,
      });
      if (batchCancelRef.current || result === "cancelled") {
        cancelled = true;
        break;
      }
      if (result === "success") ok += 1;
      else if (result === "failed") failed += 1;
    }

    setBatchStep(null);
    setBatchBusy(false);

    if (cancelled) {
      toast.info(t("mailLoginBatchCancelled"));
      return;
    }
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

  const cancelBatch = useCallback(() => {
    batchCancelRef.current = true;
    if (batchStep) {
      panelRefs.current[batchStep]?.cancel();
    } else {
      for (const slot of visibleSlots) {
        if (panelRefs.current[slot]?.isBusy()) {
          panelRefs.current[slot]?.cancel();
          break;
        }
      }
    }
  }, [batchStep, visibleSlots]);

  const slotGap = compact ? "gap-3" : "gap-6";
  const slotDivider = compact
    ? "border-t border-zinc-200 pt-3 dark:border-zinc-700"
    : "border-t border-zinc-200 pt-6 dark:border-zinc-700";
  const nextSlot = MAIL_LOGIN_SLOTS[visibleCount] ?? null;

  return (
    <MailLoginPoolProvider>
      <div className={`flex flex-col ${slotGap}`}>
        {visibleSlots.map((slot, index) => (
          <div
            key={slot}
            className={index > 0 ? slotDivider : undefined}
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2
                className={
                  compact
                    ? "text-xs font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
                    : "text-sm font-semibold text-zinc-800 dark:text-zinc-100"
                }
              >
                {compact
                  ? slot
                  : t("mailLoginSlotLabel").replace(
                      "{n}",
                      String(mailLoginSlotNumber(slot)),
                    )}
              </h2>
              {index === visibleSlots.length - 1 && canAddSlot && nextSlot ? (
                <button
                  type="button"
                  onClick={addSlot}
                  disabled={batchBusy}
                  className={
                    compact
                      ? DOLPHIN_TOOL_DENSE_ADD_SLOT_BTN_CLASS
                      : DOLPHIN_TOOL_TERTIARY_BTN_CLASS
                  }
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden />
                  {compact
                    ? t("mailLoginAddSlotLetter").replace("{slot}", nextSlot)
                    : t("mailLoginAddSlot")}
                </button>
              ) : null}
            </div>
            <MailLoginPanel
              ref={(handle) => {
                panelRefs.current[slot] = handle;
              }}
              slot={slot}
              showBanner={slot === "A" && !compact}
              hideSubmit
              dense={compact}
              onProviderChange={(provider) =>
                handleProviderChange(slot, provider)
              }
            />
          </div>
        ))}

        <section className={compact ? undefined : DOLPHIN_TOOL_SECTION_CLASS}>
          {!compact ? (
            <h3 className={DOLPHIN_TOOL_SECTION_TITLE_CLASS}>
              {t("mailLoginSectionRun")}
            </h3>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void runAllSlots()}
              disabled={batchBusy}
              className={
                compact
                  ? DOLPHIN_TOOL_DENSE_PRIMARY_BTN_CLASS
                  : DOLPHIN_TOOL_PRIMARY_BTN_CLASS
              }
            >
              {batchBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : null}
              {batchBusy && batchStep
                ? t("mailLoginBatchRunning").replace(
                    "{n}",
                    compact
                      ? batchStep
                      : String(mailLoginSlotNumber(batchStep)),
                  )
                : batchSubmitLabel}
            </button>
            {batchBusy ? (
              <button
                type="button"
                onClick={cancelBatch}
                className={
                  compact
                    ? DOLPHIN_TOOL_COMPACT_BTN_SECONDARY_CLASS
                    : DOLPHIN_TOOL_SECONDARY_BTN_CLASS
                }
              >
                {t("mailLoginBatchCancel")}
              </button>
            ) : null}
          </div>
          {!compact ? (
            <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              {visibleSlots.every((slot) => slotProviders[slot] === "hotmail")
                ? t("mailLoginUseSmail1sForOutlook")
                : t("mailLoginBatchHint")}
            </p>
          ) : null}
        </section>
      </div>
    </MailLoginPoolProvider>
  );
}
