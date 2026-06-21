"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight, Loader2, Play, Square } from "lucide-react";
import { toast } from "react-toastify";
import { useI18n } from "@/components/i18n-provider";
import { authFetch } from "@/lib/auth-context";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import {
  FormFields,
  type BookLesson1FormStep,
} from "@/components/dolphin/form-fields";
import {
  DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS,
  DOLPHIN_TOOL_PRIMARY_BTN_CLASS,
  DOLPHIN_TOOL_ROW_CLASS,
  DOLPHIN_TOOL_STACK_CLASS,
} from "@/components/dolphin/shared/field";
import type { BulkCreateFormValues } from "@/lib/dolphin/types";
import {
  DEFAULT_NAME_PREFIX,
  DEFAULT_START_INDEX,
} from "@/lib/dolphin/constants";

const INITIAL_FORM: BulkCreateFormValues = {
  useExistingProfiles: true,
  namePrefix: DEFAULT_NAME_PREFIX,
  startIndex: DEFAULT_START_INDEX,
  tag: "",
  proxiesText: "",
  profileNamesText: "",
  notesText: "",
  notesMailProvider: "gmail",
  profileGeoRegion: "vn",
  preplyRefLinksText: "",
  selectedTutorProfileId: "",
  lessonStartInput: "",
  selectedFarmProfileId: "",
  studentProfileId: "",
  studentCatalogSendInput: "",
  studentSendInput: "",
  cardNumber: "",
  cardExpiryDate: "",
  cardCvv: "",
  bookSecondTrialFromCatalog: false,
};

function isCardComplete(values: BulkCreateFormValues): boolean {
  return Boolean(
    values.cardNumber.trim() &&
      values.cardExpiryDate.trim() &&
      values.cardCvv.trim(),
  );
}

async function loadDraftFromServer(): Promise<Partial<BulkCreateFormValues> | null> {
  const res = await authFetch("/api/dolphin/bulk-create-draft");
  const json = (await res.json().catch(() => null)) as
    | { ok: true; draft: Partial<BulkCreateFormValues> | null }
    | { ok: false }
    | null;
  if (!res.ok || !json?.ok) return null;
  return json.draft ?? null;
}

async function saveDraftToServer(values: BulkCreateFormValues): Promise<void> {
  await authFetch("/api/dolphin/bulk-create-draft", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(values),
  }).catch(() => {});
}

export function BookLesson1Panel({
  dolphinProfiles,
  profilesLoading = false,
  profilesError = null,
  onRetryProfiles,
}: {
  dolphinProfiles?: DolphinProfileOption[] | null;
  profilesLoading?: boolean;
  profilesError?: string | null;
  onRetryProfiles?: () => void;
}) {
  const { t } = useI18n();
  const [values, setValues] = useState<BulkCreateFormValues>(INITIAL_FORM);
  const [step, setStep] = useState<Exclude<BookLesson1FormStep, "all">>("payment");
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [skipTutorVisible, setSkipTutorVisible] = useState(false);
  const hydratedRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const draft = await loadDraftFromServer().catch(() => null);
      if (!alive) return;
      setValues({ ...INITIAL_FORM, ...(draft ?? {}) });
      hydratedRef.current = true;
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void saveDraftToServer(values);
    }, 650);
  }, [values]);

  const paymentComplete =
    Boolean(values.studentProfileId.trim()) && isCardComplete(values);

  const canRun =
    !running &&
    paymentComplete &&
    Boolean(values.selectedTutorProfileId.trim());

  const postBookLessonStep = useCallback(
    async (
      step: "tutor-visible" | "book-trial" | "pay",
      signal: AbortSignal,
    ) => {
      const res = await authFetch("/api/dolphin/book-lesson-1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          step,
          skipTutorVisible: step === "tutor-visible" ? skipTutorVisible : undefined,
          tutorProfileId: values.selectedTutorProfileId.trim(),
          buffProfileId: values.studentProfileId.trim(),
          cardNumber: values.cardNumber.trim(),
          cardExpiryDate: values.cardExpiryDate.trim(),
          cardCvv: values.cardCvv.trim(),
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true }
        | { ok: false; reason?: string }
        | null;
      if (!res.ok || !json?.ok) {
        throw new Error(
          json && "reason" in json && json.reason
            ? json.reason
            : t("dolphinBookLesson1Failed"),
        );
      }
    },
    [skipTutorVisible, t, values],
  );

  const handleRun = useCallback(async () => {
    if (!canRun) return;
    const ac = new AbortController();
    abortRef.current = ac;
    setRunning(true);

    const phases: Array<{
      step: "tutor-visible" | "book-trial" | "pay";
      statusKey: "dolphinBookLesson1Step1" | "dolphinBookLesson1Step2" | "dolphinBookLesson1Step3";
      skip?: boolean;
    }> = [
      { step: "tutor-visible", statusKey: "dolphinBookLesson1Step1", skip: skipTutorVisible },
      { step: "book-trial", statusKey: "dolphinBookLesson1Step2" },
      { step: "pay", statusKey: "dolphinBookLesson1Step3" },
    ];

    try {
      for (const phase of phases) {
        if (phase.skip) continue;
        setStatus(t(phase.statusKey));
        await postBookLessonStep(phase.step, ac.signal);
      }
      toast.success(t("dolphinBookLesson1Success"));
      setStatus(null);
    } catch (err) {
      if (ac.signal.aborted) return;
      toast.error(err instanceof Error ? err.message : t("dolphinBookLesson1Failed"));
      setStatus(null);
    } finally {
      if (abortRef.current === ac) abortRef.current = null;
      if (!ac.signal.aborted) setRunning(false);
    }
  }, [canRun, postBookLessonStep, skipTutorVisible, t]);

  const handlePaymentContinue = useCallback(async () => {
    if (!paymentComplete) return;
    const profileId = values.studentProfileId.trim();
    const profileName =
      dolphinProfiles?.find((p) => p.profileId === profileId)?.profileName ?? "";
    try {
      const res = await authFetch("/api/dolphin/profile-payment-card", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId,
          profileName,
          cardNumber: values.cardNumber.trim(),
          cardExpiryDate: values.cardExpiryDate.trim(),
          cardCvv: values.cardCvv.trim(),
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true }
        | { ok: false; reason?: string }
        | null;
      if (!res.ok || !json?.ok) {
        toast.error(
          json && "reason" in json && json.reason
            ? json.reason
            : "Failed to save payment card.",
        );
        return;
      }
    } catch {
      toast.error("Failed to save payment card.");
      return;
    }
    setStep("tutor");
  }, [dolphinProfiles, paymentComplete, values]);

  const handleCancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
    setStatus(null);
    toast.info(t("preplyLoginCancelled"));
  }, [t]);

  const stepTabClass = (active: boolean, enabled: boolean) => {
    if (!enabled) {
      return "cursor-not-allowed border-b-2 border-transparent px-4 py-2.5 text-sm font-medium text-zinc-300 dark:text-zinc-600";
    }
    return active
      ? "border-b-2 border-sky-600 px-4 py-2.5 text-sm font-semibold text-sky-900 dark:border-sky-400 dark:text-sky-100"
      : "border-b-2 border-transparent px-4 py-2.5 text-sm font-medium text-zinc-500 transition hover:border-zinc-300 hover:text-zinc-800 dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-zinc-200";
  };

  return (
    <div className={DOLPHIN_TOOL_STACK_CLASS}>
      <nav
        className="flex flex-wrap gap-1 border-b border-zinc-200 dark:border-zinc-700"
        aria-label={t("dolphinBookLesson1StepsAria")}
      >
        <button
          type="button"
          onClick={() => setStep("payment")}
          className={stepTabClass(step === "payment", true)}
          aria-current={step === "payment" ? "step" : undefined}
        >
          {t("dolphinBookLesson1StepPayment")}
        </button>
        <button
          type="button"
          onClick={() => paymentComplete && setStep("tutor")}
          disabled={!paymentComplete || running}
          className={stepTabClass(step === "tutor", paymentComplete && !running)}
          aria-current={step === "tutor" ? "step" : undefined}
        >
          {t("dolphinBookLesson1StepTutor")}
        </button>
      </nav>

      <FormFields
        values={values}
        onChange={setValues}
        disabled={running}
        dolphinProfiles={dolphinProfiles}
        profilesLoading={profilesLoading}
        profilesError={profilesError}
        onRetryProfiles={onRetryProfiles}
        step={step}
      />

      {status ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{status}</p>
      ) : null}

      {step === "payment" && !running ? (
        <button
          type="button"
          onClick={() => void handlePaymentContinue()}
          disabled={!paymentComplete}
          className={DOLPHIN_TOOL_PRIMARY_BTN_CLASS}
        >
          {t("dolphinBookLesson1Continue")}
          <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
      ) : null}

      {step === "tutor" && !running ? (
        <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          <input
            type="checkbox"
            checked={skipTutorVisible}
            onChange={(e) => setSkipTutorVisible(e.target.checked)}
            className="rounded border-zinc-300"
          />
          {t("dolphinBookLesson1SkipTutorVisible")}
        </label>
      ) : null}

      {step === "tutor" ? (
        running ? (
          <div className={DOLPHIN_TOOL_ROW_CLASS}>
            <button
              type="button"
              disabled
              className={`${DOLPHIN_TOOL_PRIMARY_BTN_CLASS} opacity-70`}
            >
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              {t("dolphinBookLesson1Running")}
            </button>
            <button
              type="button"
              onClick={handleCancel}
              className={DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS}
            >
              <Square className="h-4 w-4" aria-hidden />
              {t("cancel")}
            </button>
          </div>
        ) : (
          <div className={DOLPHIN_TOOL_ROW_CLASS}>
            <button
              type="button"
              onClick={() => setStep("payment")}
              className={DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS}
            >
              {t("dolphinBookLesson1Back")}
            </button>
            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={!canRun}
              className={`${DOLPHIN_TOOL_PRIMARY_BTN_CLASS} min-w-0 flex-1`}
            >
              <Play className="h-4 w-4" aria-hidden />
              {t("dolphinBookLesson1Run")}
            </button>
          </div>
        )
      ) : null}
    </div>
  );
}
