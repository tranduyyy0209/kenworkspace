"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { Check, Loader2, RefreshCw, UserPlus } from "lucide-react";
import { toast } from "react-toastify";
import { useI18n } from "@/components/i18n-provider";
import { authFetch, useAuth } from "@/lib/auth-context";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import {
  readCachedDolphinWsEndpoint,
  writeCachedDolphinWsEndpoint,
} from "@/lib/dolphin/dolphin-ws-session-cache";
import {
  loadRefLinkPool,
  type RefLinkPoolEntry,
} from "@/lib/dolphin/preply-ref-link-pool";
import type { MailLoginSlot } from "@/lib/dolphin/mail-login-draft";
import {
  DEFAULT_PREPLY_SIGNUP_DRAFT,
  loadPreplySignupDraft,
  savePreplySignupDraft,
} from "@/lib/dolphin/preply-signup-draft";
import {
  DOLPHIN_TOOL_COMPACT_BTN_SECONDARY_CLASS,
  DOLPHIN_TOOL_COMPACT_MONO_CLASS,
  DOLPHIN_TOOL_DENSE_PRIMARY_BTN_CLASS,
  DOLPHIN_TOOL_DENSE_SECTION_CLASS,
  DOLPHIN_TOOL_DENSE_SELECT_CLASS,
  DOLPHIN_TOOL_DENSE_STACK_CLASS,
  DOLPHIN_INPUT_CLASS,
  DOLPHIN_SELECT_COMPACT_CLASS,
  Field,
} from "@/components/dolphin/shared/field";

type FarmProfile = { profileId: string; profileName: string };

function parseNotesLine(line: string): {
  email: string;
  password: string;
  totp: string;
  preplyDisplayName?: string;
} | null {
  const parts = line.split("|").map((s) => s.trim());
  if (parts.length < 4) return null;
  const [email, password, , totp, displayName] = parts;
  if (!email || !password || !totp) return null;
  return {
    email,
    password,
    totp,
    ...(displayName ? { preplyDisplayName: displayName } : {}),
  };
}

export type PreplySignupRunResult =
  | "success"
  | "failed"
  | "skipped"
  | "invalid";

export type SignupSlotPanelHandle = {
  isReady: () => boolean;
  isBusy: () => boolean;
  runIfReady: (opts?: { quietToasts?: boolean }) => Promise<PreplySignupRunResult>;
};

type PanelProps = {
  slot?: MailLoginSlot;
  dense?: boolean;
  hideSubmit?: boolean;
  refPool: RefLinkPoolEntry[];
  onReloadRefPool: () => void;
  profiles: DolphinProfileOption[] | null;
  profilesLoading?: boolean;
  profilesError?: string | null;
  onReloadProfiles?: () => void;
};

export const SignupSlotPanel = forwardRef<SignupSlotPanelHandle, PanelProps>(
  function SignupSlotPanel(
    {
      slot = "A",
      dense = false,
      hideSubmit = false,
      refPool,
      onReloadRefPool,
      profiles,
      profilesLoading = false,
      profilesError = null,
      onReloadProfiles,
    },
    ref,
  ) {
    const { t } = useI18n();
    const { user } = useAuth();
    const allowed =
      Boolean(user) && userHasPreplyFeatureAccess(user?.username);

    const [selectedFarmId, setSelectedFarmId] = useState(
      DEFAULT_PREPLY_SIGNUP_DRAFT.farmId,
    );
    const [selectedRefId, setSelectedRefId] = useState(
      DEFAULT_PREPLY_SIGNUP_DRAFT.refId,
    );
    const [mailProvider, setMailProvider] = useState<"gmail" | "hotmail">(
      DEFAULT_PREPLY_SIGNUP_DRAFT.mailProvider,
    );
    const [notesLine, setNotesLine] = useState(
      DEFAULT_PREPLY_SIGNUP_DRAFT.notesLine,
    );
    const [drawingCreds, setDrawingCreds] = useState(false);
    const [drawMsg, setDrawMsg] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [runStep, setRunStep] = useState<string | null>(null);
    const [lastError, setLastError] = useState<string | null>(null);
    const [lastDoneEmail, setLastDoneEmail] = useState<string | null>(null);
    const draftHydratedRef = useRef(false);
    const idPrefix = `signup-${slot.toLowerCase()}`;

    useEffect(() => {
      const draft = loadPreplySignupDraft(slot);
      if (draft) {
        setSelectedFarmId(draft.farmId);
        setSelectedRefId(draft.refId);
        setMailProvider(draft.mailProvider);
        setNotesLine(draft.notesLine);
      }
      draftHydratedRef.current = true;
    }, [slot]);

    useEffect(() => {
      if (!draftHydratedRef.current) return;
      savePreplySignupDraft(
        {
          farmId: selectedFarmId,
          refId: selectedRefId,
          mailProvider,
          notesLine,
        },
        slot,
      );
    }, [selectedFarmId, selectedRefId, mailProvider, notesLine, slot]);

    const farmProfiles = useMemo<FarmProfile[]>(() => {
      if (!profiles) return [];
      return profiles
        .filter((p) => /farm/i.test(p.profileName))
        .map((p) => ({ profileId: p.profileId, profileName: p.profileName }));
    }, [profiles]);

    const selectedRef = refPool.find((e) => e.id === selectedRefId);
    const parsedCreds = notesLine.trim()
      ? parseNotesLine(notesLine.trim())
      : null;

    const canRun =
      !busy &&
      Boolean(selectedFarmId) &&
      Boolean(selectedRefId) &&
      Boolean(parsedCreds);

    const drawCredentials = useCallback(async () => {
      setDrawMsg(null);
      setDrawingCreds(true);
      try {
        const res = await authFetch("/api/dolphin/notes-mail-pool/draw", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider: mailProvider }),
          cache: "no-store",
        });
        const data = (await res.json().catch(() => null)) as
          | { line?: string | null; count?: number; error?: string }
          | null;
        if (!res.ok) {
          setDrawMsg(data?.error ?? t("preplySignupDrawFailed"));
          return;
        }
        const line = typeof data?.line === "string" ? data.line : null;
        if (!line) {
          setDrawMsg(t("preplySignupPoolEmpty"));
          return;
        }
        setNotesLine(line);
        setDrawMsg(
          typeof data?.count === "number"
            ? t("preplySignupDrawnLeft").replace("{n}", String(data.count))
            : t("preplySignupDrawn"),
        );
      } catch {
        setDrawMsg(t("preplySignupNetworkError"));
      } finally {
        setDrawingCreds(false);
      }
    }, [mailProvider, t]);

    const handleRun = useCallback(
      async (opts?: { quietToasts?: boolean }): Promise<PreplySignupRunResult> => {
        if (!canRun || !parsedCreds || !selectedRef) {
          return "invalid";
        }
        const selectedProfile = farmProfiles.find(
          (p) => p.profileId === selectedFarmId,
        );
        if (!selectedProfile) return "invalid";

        setBusy(true);
        setRunStep(t("preplySignupStepStarting"));
        setLastError(null);
        setLastDoneEmail(null);

        const knownWs = readCachedDolphinWsEndpoint(selectedProfile.profileId);

        try {
          const { preplyDisplayName, ...loginFields } = parsedCreds;
          const res = await authFetch("/api/dolphin/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              profileId: selectedProfile.profileId,
              ...loginFields,
              mailProvider,
              mailReaderLine: notesLine.trim(),
              poolConsumeLine: notesLine.trim(),
              preplyRefLink: selectedRef.link,
              ...(preplyDisplayName ? { preplyDisplayName } : {}),
              ...(knownWs ? { knownWsEndpoint: knownWs } : {}),
            }),
          });
          const data = (await res.json().catch(() => null)) as
            | { ok: true; profileId: string; email: string; wsEndpoint?: string }
            | { ok: false; profileId: string; reason: string }
            | null;

          if (!data) {
            setLastError(t("preplySignupNoResponse"));
            if (!opts?.quietToasts) toast.error(t("preplySignupNoResponse"));
            return "failed";
          }
          if (!data.ok) {
            setLastError(data.reason);
            if (!opts?.quietToasts) toast.error(data.reason);
            return "failed";
          }
          if (data.wsEndpoint) {
            writeCachedDolphinWsEndpoint(
              selectedProfile.profileId,
              data.wsEndpoint,
            );
          }
          setLastDoneEmail(data.email);
          setSelectedRefId("");
          if (!opts?.quietToasts) {
            toast.success(
              t("preplySignupDoneToast").replace("{email}", data.email),
            );
          }
          return "success";
        } catch (e) {
          const reason =
            e instanceof Error ? e.message : t("preplySignupUnknownError");
          setLastError(reason);
          if (!opts?.quietToasts) toast.error(reason);
          return "failed";
        } finally {
          setBusy(false);
          setRunStep(null);
        }
      },
      [
        canRun,
        farmProfiles,
        mailProvider,
        notesLine,
        parsedCreds,
        selectedFarmId,
        selectedRef,
        t,
      ],
    );

    useImperativeHandle(
      ref,
      () => ({
        isReady: () => canRun,
        isBusy: () => busy,
        runIfReady: async (opts) => {
          if (!canRun) return "skipped";
          if (busy) return "skipped";
          return handleRun(opts);
        },
      }),
      [busy, canRun, handleRun],
    );

    if (!allowed) {
      return (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {t("dolphinOpenProfileForbiddenHint")}
        </p>
      );
    }

    const sectionClass = dense
      ? DOLPHIN_TOOL_DENSE_SECTION_CLASS
      : "rounded-xl border border-zinc-200/90 bg-zinc-50/50 p-3 dark:border-zinc-700/80 dark:bg-zinc-800/30";
    const selectClass = dense
      ? DOLPHIN_TOOL_DENSE_SELECT_CLASS
      : DOLPHIN_INPUT_CLASS;
    const credsClass = dense
      ? DOLPHIN_TOOL_COMPACT_MONO_CLASS
      : `${DOLPHIN_INPUT_CLASS} font-mono`;
    const iconBtnClass =
      "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-300 bg-white text-zinc-500 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700";

    return (
      <div className={dense ? DOLPHIN_TOOL_DENSE_STACK_CLASS : "space-y-4"}>
        <section className={sectionClass}>
          <Field
            label={t("preplySignupFarmLabel")}
            htmlFor={`${idPrefix}-farm`}
            compact={dense}
          >
            <div className="flex gap-2">
              {profilesLoading ? (
                <div className="flex min-h-9 flex-1 items-center gap-2 rounded-lg border border-zinc-200 px-3 text-xs text-zinc-500 dark:border-zinc-700">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {t("preplyTimelineLoading")}
                </div>
              ) : profilesError ? (
                <p className="text-xs text-red-600 dark:text-red-400">
                  {profilesError}
                </p>
              ) : (
                <select
                  id={`${idPrefix}-farm`}
                  value={selectedFarmId}
                  onChange={(e) => setSelectedFarmId(e.target.value)}
                  disabled={busy}
                  className={`min-w-0 flex-1 ${selectClass}`}
                >
                  <option value="">{t("preplySignupFarmPlaceholder")}</option>
                  {farmProfiles.map((p) => (
                    <option key={p.profileId} value={p.profileId}>
                      {p.profileName}
                    </option>
                  ))}
                </select>
              )}
              {onReloadProfiles ? (
                <button
                  type="button"
                  onClick={onReloadProfiles}
                  disabled={profilesLoading || busy}
                  title={t("preplySignupRefresh")}
                  className={iconBtnClass}
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          </Field>
        </section>

        <section className={sectionClass}>
          <Field
            label={t("preplySignupRefLabel")}
            htmlFor={`${idPrefix}-ref`}
            compact={dense}
          >
            {refPool.length === 0 ? (
              <p className="text-xs text-zinc-400 dark:text-zinc-500">
                {t("preplySignupRefEmpty")}
              </p>
            ) : (
              <div className="flex gap-2">
                <select
                  id={`${idPrefix}-ref`}
                  value={selectedRefId}
                  onChange={(e) => setSelectedRefId(e.target.value)}
                  disabled={busy}
                  className={`min-w-0 flex-1 ${selectClass}`}
                >
                  <option value="">{t("preplySignupRefPlaceholder")}</option>
                  {refPool.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.farmProfileName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={onReloadRefPool}
                  disabled={busy}
                  title={t("preplySignupRefresh")}
                  className={iconBtnClass}
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>
            )}
          </Field>
        </section>

        <section className={sectionClass}>
          <div
            className={
              dense ? "grid gap-2 sm:grid-cols-[auto_1fr]" : "space-y-3"
            }
          >
            <Field
              label={t("preplySignupMailProviderLabel")}
              htmlFor={`${idPrefix}-mail`}
              compact={dense}
            >
              <select
                id={`${idPrefix}-mail`}
                value={mailProvider}
                onChange={(e) =>
                  setMailProvider(e.target.value === "gmail" ? "gmail" : "hotmail")
                }
                disabled={busy}
                className={
                  dense
                    ? DOLPHIN_TOOL_DENSE_SELECT_CLASS
                    : DOLPHIN_SELECT_COMPACT_CLASS
                }
              >
                <option value="gmail">Gmail</option>
                <option value="hotmail">Hotmail / Outlook</option>
              </select>
            </Field>
            <Field
              label={t("preplySignupCredsLabel")}
              htmlFor={`${idPrefix}-creds`}
              compact={dense}
              className="min-w-0"
            >
              <input
                id={`${idPrefix}-creds`}
                type="text"
                value={notesLine}
                onChange={(e) => setNotesLine(e.target.value)}
                disabled={busy}
                spellCheck={false}
                autoComplete="off"
                placeholder={
                  mailProvider === "hotmail"
                    ? "email|pass|refresh_token|client_id"
                    : "email|password|recovery|totp_secret"
                }
                className={credsClass}
              />
            </Field>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void drawCredentials()}
              disabled={drawingCreds || busy}
              className={
                dense
                  ? DOLPHIN_TOOL_COMPACT_BTN_SECONDARY_CLASS
                  : "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              }
            >
              {drawingCreds ? (
                <span className="flex items-center gap-1">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  {t("preplySignupDrawing")}
                </span>
              ) : (
                t("preplySignupDraw")
              )}
            </button>
            {drawMsg ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{drawMsg}</p>
            ) : null}
            {notesLine.trim() ? (
              <p
                className={`text-xs ${parsedCreds ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}
              >
                {parsedCreds
                  ? `✓ ${parsedCreds.email}`
                  : t("preplySignupInvalidFormat")}
              </p>
            ) : null}
          </div>
        </section>

        {lastError ? (
          <p className="text-xs text-red-600 dark:text-red-400">{lastError}</p>
        ) : null}
        {lastDoneEmail ? (
          <p className="flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <Check className="h-3.5 w-3.5" />
            {t("preplySignupDoneInline").replace("{email}", lastDoneEmail)}
          </p>
        ) : null}

        {hideSubmit && busy && runStep ? (
          <p className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {runStep}
          </p>
        ) : null}

        {!hideSubmit ? (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={!canRun}
              className={
                dense
                  ? DOLPHIN_TOOL_DENSE_PRIMARY_BTN_CLASS
                  : "inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
              }
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {runStep}
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" />
                  {t("preplySignupSubmit")}
                </>
              )}
            </button>
          </div>
        ) : null}
      </div>
    );
  },
);

/** Single-slot signup — full page default. */
export function SignupPanel() {
  const [refPool, setRefPool] = useState<RefLinkPoolEntry[]>([]);
  const [profiles, setProfiles] = useState<DolphinProfileOption[] | null>(null);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [profilesError, setProfilesError] = useState<string | null>(null);
  const { user } = useAuth();
  const allowed =
    Boolean(user) && userHasPreplyFeatureAccess(user?.username);
  const { t } = useI18n();

  useEffect(() => {
    setRefPool(loadRefLinkPool());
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

  return (
    <SignupSlotPanel
      refPool={refPool}
      onReloadRefPool={() => setRefPool(loadRefLinkPool())}
      profiles={profiles}
      profilesLoading={profilesLoading}
      profilesError={profilesError}
      onReloadProfiles={() => void loadProfiles()}
    />
  );
}
