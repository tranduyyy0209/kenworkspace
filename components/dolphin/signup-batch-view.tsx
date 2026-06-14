"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "react-toastify";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import {
  SignupSlotPanel,
  type SignupSlotPanelHandle,
} from "@/components/dolphin/signup-slot-panel";
import {
  DOLPHIN_TOOL_COMPACT_BTN_SECONDARY_CLASS,
  DOLPHIN_TOOL_DENSE_ADD_SLOT_BTN_CLASS,
  DOLPHIN_TOOL_DENSE_PRIMARY_BTN_CLASS,
  DOLPHIN_TOOL_PRIMARY_BTN_CLASS,
  DOLPHIN_TOOL_SECONDARY_BTN_CLASS,
  DOLPHIN_TOOL_SECTION_CLASS,
  DOLPHIN_TOOL_SECTION_TITLE_CLASS,
  DOLPHIN_TOOL_TERTIARY_BTN_CLASS,
} from "@/components/dolphin/shared/field";
import { useI18n } from "@/components/i18n-provider";
import { authFetch, useAuth } from "@/lib/auth-context";
import {
  MAIL_LOGIN_SLOTS,
  type MailLoginSlot,
} from "@/lib/dolphin/mail-login-draft";
import { loadRefLinkPool } from "@/lib/dolphin/preply-ref-link-pool";
import {
  loadPreplySignupVisibleSlotCount,
  savePreplySignupVisibleSlotCount,
} from "@/lib/dolphin/preply-signup-draft";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export function SignupBatchView({ compact }: { compact?: boolean }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const allowed =
    Boolean(user) && userHasPreplyFeatureAccess(user?.username);
  const panelRefs = useRef<Record<MailLoginSlot, SignupSlotPanelHandle | null>>({
    A: null,
    B: null,
    C: null,
  });
  const [visibleCount, setVisibleCount] = useState(1);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchStep, setBatchStep] = useState<MailLoginSlot | null>(null);
  const [refPool, setRefPool] = useState(() => loadRefLinkPool());
  const [profiles, setProfiles] = useState<DolphinProfileOption[] | null>(null);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [profilesError, setProfilesError] = useState<string | null>(null);

  useEffect(() => {
    setVisibleCount(loadPreplySignupVisibleSlotCount());
  }, []);

  const loadProfiles = useCallback(async () => {
    if (!allowed) return;
    setProfilesError(null);
    setProfilesLoading(true);
    try {
      const res = await authFetch("/api/dolphin/list-profiles");
      const json = (await res.json().catch(() => null)) as
        | { ok: true; profiles: DolphinProfileOption[] }
        | { ok: false; reason: string }
        | null;
      if (!res.ok || !json?.ok) {
        setProfilesError(
          json && "reason" in json
            ? json.reason
            : t("preplySignupLoadProfilesFailed"),
        );
        return;
      }
      setProfiles(json.profiles);
    } catch {
      setProfilesError(t("preplySignupNetworkError"));
    } finally {
      setProfilesLoading(false);
    }
  }, [allowed, t]);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  const visibleSlots = useMemo(
    () => MAIL_LOGIN_SLOTS.slice(0, visibleCount),
    [visibleCount],
  );
  const canAddSlot = visibleCount < MAIL_LOGIN_SLOTS.length;
  const nextSlot = MAIL_LOGIN_SLOTS[visibleCount] ?? null;

  const addSlot = useCallback(() => {
    setVisibleCount((prev) => {
      if (prev >= MAIL_LOGIN_SLOTS.length) return prev;
      const next = prev + 1;
      savePreplySignupVisibleSlotCount(next);
      return next;
    });
  }, []);

  const runAllSlots = useCallback(async () => {
    if (batchBusy) return;
    const slots = visibleSlots.filter((slot) =>
      panelRefs.current[slot]?.isReady(),
    );
    if (slots.length === 0) {
      toast.info(t("preplySignupBatchNothingReady"));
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
      toast.success(t("preplySignupBatchDone").replace("{n}", String(ok)));
    } else if (ok > 0) {
      toast.warning(
        t("preplySignupBatchPartial")
          .replace("{ok}", String(ok))
          .replace("{failed}", String(failed)),
      );
    } else {
      toast.error(t("preplySignupBatchFailed"));
    }
  }, [batchBusy, t, visibleSlots]);

  const slotGap = compact ? "gap-3" : "gap-6";
  const slotDivider = compact
    ? "border-t border-zinc-200 pt-3 dark:border-zinc-700"
    : "border-t border-zinc-200 pt-6 dark:border-zinc-700";

  return (
    <div className={`flex flex-col ${slotGap}`}>
      {visibleSlots.map((slot, index) => (
        <div key={slot} className={index > 0 ? slotDivider : undefined}>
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
                : t("mailLoginSlotLabel").replace("{n}", slot === "A" ? "1" : slot === "B" ? "2" : "3")}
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
          <SignupSlotPanel
            ref={(handle) => {
              panelRefs.current[slot] = handle;
            }}
            slot={slot}
            dense={compact}
            hideSubmit
            refPool={refPool}
            onReloadRefPool={() => setRefPool(loadRefLinkPool())}
            profiles={profiles}
            profilesLoading={profilesLoading}
            profilesError={profilesError}
            onReloadProfiles={() => void loadProfiles()}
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
              ? t("preplySignupBatchRunning").replace("{slot}", batchStep)
              : t("preplySignupBatchSubmit")}
          </button>
          {batchBusy ? (
            <button
              type="button"
              onClick={() => {
                setBatchBusy(false);
                setBatchStep(null);
              }}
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
      </section>
    </div>
  );
}
