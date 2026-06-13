"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "react-toastify";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import {
  PreplyLoginPanel,
  type PreplyLoginPanelHandle,
} from "@/components/dolphin/preply-login-panel";
import { PreplySectionTabs } from "@/components/dolphin/preply-section-tabs";
import {
  DOLPHIN_TOOL_ADD_SLOT_BTN_CLASS,
  DOLPHIN_TOOL_PRIMARY_BTN_INLINE_CLASS,
  DOLPHIN_TOOL_TOOLBAR_CLASS,
  DOLPHIN_TOOL_TOOLBAR_PRIMARY_CELL_CLASS,
} from "@/components/dolphin/shared/field";
import { useI18n } from "@/components/i18n-provider";
import { authFetch, useAuth } from "@/lib/auth-context";
import {
  MAIL_LOGIN_SLOTS,
  type MailLoginSlot,
} from "@/lib/dolphin/mail-login-draft";
import {
  loadPreplyLoginVisibleSlotCount,
  savePreplyLoginVisibleSlotCount,
} from "@/lib/dolphin/preply-login-draft";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export default function PreplyLoginPage() {
  const { t } = useI18n();
  const { user, isLoading: authLoading } = useAuth();
  const allowed =
    Boolean(user) && userHasPreplyFeatureAccess(user?.username);
  const panelRefs = useRef<Record<MailLoginSlot, PreplyLoginPanelHandle | null>>({
    A: null,
    B: null,
    C: null,
  });
  const [visibleCount, setVisibleCount] = useState(1);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchStep, setBatchStep] = useState<MailLoginSlot | null>(null);
  const [dolphinProfiles, setDolphinProfiles] = useState<DolphinProfileOption[] | null>(
    null,
  );
  const [dolphinProfilesLoading, setDolphinProfilesLoading] = useState(false);
  const [dolphinProfilesError, setDolphinProfilesError] = useState<string | null>(
    null,
  );

  useEffect(() => {
    setVisibleCount(loadPreplyLoginVisibleSlotCount());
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
      savePreplyLoginVisibleSlotCount(next);
      return next;
    });
  }, []);

  const loadDolphinProfiles = useCallback(async () => {
    if (authLoading || !allowed) return;
    setDolphinProfilesError(null);
    setDolphinProfilesLoading(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 45_000);
    try {
      const res = await authFetch("/api/dolphin/list-profiles", {
        signal: controller.signal,
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; profiles: DolphinProfileOption[] }
        | { ok: false; reason?: string }
        | null;
      if (!res.ok || !json?.ok) {
        setDolphinProfiles(null);
        setDolphinProfilesError(
          json && "reason" in json && json.reason
            ? json.reason
            : t("dolphinOpenProfileListLoadError"),
        );
        return;
      }
      setDolphinProfiles(json.profiles);
    } catch (e) {
      setDolphinProfiles(null);
      const aborted =
        e instanceof DOMException && e.name === "AbortError";
      setDolphinProfilesError(
        aborted
          ? t("dolphinOpenProfileListLoadTimeout")
          : t("dolphinOpenProfileListLoadError"),
      );
    } finally {
      window.clearTimeout(timer);
      setDolphinProfilesLoading(false);
    }
  }, [allowed, authLoading, t]);

  useEffect(() => {
    void loadDolphinProfiles();
  }, [loadDolphinProfiles]);

  const runAllSlots = useCallback(async () => {
    if (batchBusy) return;
    const slots = visibleSlots.filter((slot) =>
      panelRefs.current[slot]?.isReady(),
    );
    if (slots.length === 0) {
      toast.info(t("preplyLoginBatchNothingReady"));
      return;
    }

    setBatchBusy(true);
    let ok = 0;
    let failed = 0;

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i]!;
      setBatchStep(slot);
      const result = await panelRefs.current[slot]!.runIfReady({
        quietToasts: true,
      });
      if (result === "success") ok += 1;
      else if (result === "failed") failed += 1;
    }

    setBatchStep(null);
    setBatchBusy(false);

    if (ok > 0 && failed === 0) {
      toast.success(t("preplyLoginBatchDone").replace("{n}", String(ok)));
    } else if (ok > 0) {
      toast.warning(
        t("preplyLoginBatchPartial")
          .replace("{ok}", String(ok))
          .replace("{failed}", String(failed)),
      );
    } else {
      toast.error(t("preplyLoginBatchFailed"));
    }
  }, [batchBusy, t, visibleSlots]);

  return (
    <section className="mx-auto w-full max-w-6xl rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-700 dark:bg-zinc-900 md:p-5">
      <PreplySectionTabs />
      <h1 className="sr-only">{t("preplyLogin")}</h1>

      <div className={DOLPHIN_TOOL_TOOLBAR_CLASS}>
        <div>
          {canAddSlot ? (
            <button
              type="button"
              onClick={addSlot}
              disabled={batchBusy}
              title={t("preplyLoginAddSlot")}
              aria-label={t("preplyLoginAddSlot")}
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
              ? t("preplyLoginBatchRunning").replace("{slot}", batchStep)
              : t("preplyLoginBatchSubmit")}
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
            <PreplyLoginPanel
              ref={(handle) => {
                panelRefs.current[slot] = handle;
              }}
              slot={slot}
              dolphinProfiles={dolphinProfiles}
              dolphinProfilesLoading={dolphinProfilesLoading}
              dolphinProfilesError={dolphinProfilesError}
              onRetryDolphinProfiles={loadDolphinProfiles}
              hideSubmit
            />
          </div>
        ))}
      </div>
    </section>
  );
}
