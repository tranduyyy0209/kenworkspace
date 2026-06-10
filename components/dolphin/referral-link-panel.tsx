"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Link, Loader2, RefreshCw, UserPlus } from "lucide-react";
import { toast } from "react-toastify";
import { useI18n } from "@/components/i18n-provider";
import { authFetch, useAuth } from "@/lib/auth-context";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import {
  DOLPHIN_TOOL_ACTION_BTN_CLASS,
  DOLPHIN_INPUT_CLASS,
  DOLPHIN_TOOL_GROW_MONO_CLASS,
  DOLPHIN_TOOL_SELECT_CLASS,
  DOLPHIN_TOOL_SELECT_ROW_CLASS,
  DOLPHIN_TOOL_ICON_BTN_CLASS,
  DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS,
  DOLPHIN_TOOL_PRIMARY_BTN_CLASS,
  DOLPHIN_TOOL_ROW_CLASS,
  DOLPHIN_TOOL_STACK_CLASS,
  Field,
} from "@/components/dolphin/shared/field";
import {
  formatDolphinProfileOptionLabel,
  isDolphinBuffProfileName,
} from "@/lib/dolphin/dolphin-profile-role-hints";
import {
  clearCachedDolphinWsEndpoint,
  readCachedDolphinWsEndpoint,
} from "@/lib/dolphin/dolphin-ws-session-cache";
import { loadMailLoginDraft } from "@/lib/dolphin/mail-login-draft";
import { loadMailLoginHandoff } from "@/lib/dolphin/mail-login-handoff";
import { parseMailLoginLine } from "@/lib/dolphin/mail-login-line";
import { normalizePreplyReferralLink } from "@/lib/dolphin/parsers";
import type { GmailVerificationMode } from "@/lib/dolphin/parse-profile-login-creds";
import type { NotesMailProvider } from "@/lib/dolphin/types";
import {
  loadReferralLinkDraft,
  saveReferralLinkDraft,
} from "@/lib/dolphin/referral-link-draft";
import { pushRefToBulkCreateDraft } from "@/lib/dolphin/preply-ref-draft-sync";

type FarmProfile = { profileId: string; profileName: string };

type AccountOption = {
  key: string;
  profileId: string;
  profileName: string;
  email: string;
  mailReaderLine: string;
  provider: NotesMailProvider;
  gmailVerificationMode: GmailVerificationMode;
};

function accountOptionKey(profileId: string, mailReaderLine: string): string {
  return `${profileId}::${mailReaderLine}`;
}

function formatBuffProfileSelectLabel(
  profile: FarmProfile,
  account?: AccountOption,
): string {
  const base = formatDolphinProfileOptionLabel({
    id: profile.profileId,
    name: profile.profileName,
  });
  if (!account) return base;
  return `${base} — ${account.mailReaderLine}`;
}

export function ReferralLinkPanel() {
  const { t } = useI18n();
  const { user } = useAuth();
  const allowed = Boolean(user) && userHasPreplyFeatureAccess(user?.username);

  const [profiles, setProfiles] = useState<DolphinProfileOption[] | null>(null);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [profilesError, setProfilesError] = useState<string | null>(null);

  const draftHydratedRef = useRef(false);
  const signupAbortRef = useRef<AbortController | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [linkInput, setLinkInput] = useState("");
  const [farmLinks, setFarmLinks] = useState<Record<string, string>>({});
  const [linkError, setLinkError] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [signupRunning, setSignupRunning] = useState(false);
  const [saved, setSaved] = useState(false);

  const [buffProfileId, setBuffProfileId] = useState("");
  const [accountOptions, setAccountOptions] = useState<AccountOption[]>([]);
  const [notesLine, setNotesLine] = useState("");
  const [mailProvider, setMailProvider] = useState<NotesMailProvider>("gmail");
  const [gmailVerificationMode, setGmailVerificationMode] =
    useState<GmailVerificationMode>("recovery_email");

  const applyAccountOption = useCallback((opt: AccountOption) => {
    setNotesLine(opt.mailReaderLine);
    setMailProvider(opt.provider);
    setGmailVerificationMode(opt.gmailVerificationMode);
  }, []);

  const mergeAccountOptions = useCallback(
    (
      items: Array<{
        profileId: string;
        profileName: string | null;
        email: string;
        mailReaderLine: string;
        provider: NotesMailProvider;
        gmailVerificationMode: GmailVerificationMode | null;
      }>,
    ): AccountOption[] => {
      const out: AccountOption[] = [];
      const seen = new Set<string>();
      for (const row of items) {
        const line = row.mailReaderLine.trim();
        if (!line) continue;
        const key = accountOptionKey(row.profileId, line);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          key,
          profileId: row.profileId,
          profileName: row.profileName?.trim() || "Buff",
          email: row.email.trim(),
          mailReaderLine: line,
          provider: row.provider,
          gmailVerificationMode: row.gmailVerificationMode ?? "recovery_email",
        });
      }
      const handoff = loadMailLoginHandoff();
      if (handoff) {
        const line = (handoff.mailReaderLine || handoff.notesLine).trim();
        if (line) {
          const key = accountOptionKey(handoff.profileId, line);
          if (!seen.has(key)) {
            out.unshift({
              key,
              profileId: handoff.profileId,
              profileName: handoff.profileName || "Buff",
              email: handoff.email,
              mailReaderLine: line,
              provider: handoff.mailProvider,
              gmailVerificationMode: handoff.gmailVerificationMode,
            });
          }
        }
      }
      return out;
    },
    [],
  );

  useEffect(() => {
    const draft = loadReferralLinkDraft();
    setSelectedId(draft.selectedFarmProfileId);
    setFarmLinks(draft.linksByFarmName);
    setBuffProfileId(draft.buffProfileId);
    if (draft.notesLine.trim()) setNotesLine(draft.notesLine);
    draftHydratedRef.current = true;
  }, []);

  useEffect(() => {
    if (!allowed) return;
    void authFetch("/api/dolphin/profile-mail-creds", { cache: "no-store" })
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as
          | {
              ok: true;
              items: Array<{
                profileId: string;
                profileName: string | null;
                email: string;
                mailReaderLine: string;
                provider: NotesMailProvider;
                gmailVerificationMode: GmailVerificationMode | null;
              }>;
            }
          | { ok: false }
          | null;
        if (!res.ok || !json?.ok) return;
        const merged = mergeAccountOptions(json.items);
        setAccountOptions(merged);

        const draft = loadReferralLinkDraft();
        const handoff = loadMailLoginHandoff();
        const savedLine = draft.notesLine.trim();
        if (savedLine) {
          if (draft.buffProfileId || handoff?.profileId) {
            setBuffProfileId(draft.buffProfileId || handoff!.profileId);
          }
          const parsed = parseMailLoginLine(savedLine);
          if (parsed) {
            setMailProvider(parsed.mailProvider);
            setGmailVerificationMode(parsed.gmailVerificationMode);
          }
          return;
        }

        const preferredKey = handoff
          ? accountOptionKey(
              handoff.profileId,
              handoff.mailReaderLine || handoff.notesLine,
            )
          : "";
        const preferred =
          merged.find((o) => o.key === preferredKey) ?? merged[0];
        if (preferred) {
          applyAccountOption(preferred);
          if (draft.buffProfileId || handoff?.profileId) {
            setBuffProfileId(draft.buffProfileId || handoff!.profileId);
          } else {
            setBuffProfileId(preferred.profileId);
          }
        } else {
          const mailDraft = loadMailLoginDraft();
          if (mailDraft?.notesLine.trim()) {
            setNotesLine(mailDraft.notesLine);
            setMailProvider(mailDraft.mailProvider);
            setGmailVerificationMode(mailDraft.gmailVerificationMode);
          }
        }
      })
      .catch(() => {});
  }, [allowed, applyAccountOption, mergeAccountOptions]);

  useEffect(() => {
    if (!draftHydratedRef.current) return;
    saveReferralLinkDraft({
      selectedFarmProfileId: selectedId,
      linksByFarmName: farmLinks,
      buffProfileId,
      notesLine,
    });
  }, [selectedId, farmLinks, buffProfileId, notesLine]);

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
          json && "reason" in json ? json.reason : "Could not load profiles",
        );
        return;
      }
      setProfiles(json.profiles);
    } catch {
      setProfilesError("Network error");
    } finally {
      setProfilesLoading(false);
    }
  }, [allowed]);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  const farmProfiles = useMemo<FarmProfile[]>(() => {
    if (!profiles) return [];
    return profiles
      .filter((p) => /farm/i.test(p.profileName))
      .map((p) => ({ profileId: p.profileId, profileName: p.profileName }));
  }, [profiles]);

  const accountByProfileId = useMemo(() => {
    const map = new Map<string, AccountOption>();
    for (const opt of accountOptions) {
      if (!map.has(opt.profileId)) map.set(opt.profileId, opt);
    }
    return map;
  }, [accountOptions]);

  const buffProfiles = useMemo<FarmProfile[]>(() => {
    const out: FarmProfile[] = [];
    const seen = new Set<string>();

    for (const opt of accountOptions) {
      if (seen.has(opt.profileId)) continue;
      seen.add(opt.profileId);
      out.push({ profileId: opt.profileId, profileName: opt.profileName });
    }
    for (const p of profiles ?? []) {
      if (!isDolphinBuffProfileName(p.profileName)) continue;
      if (seen.has(p.profileId)) continue;
      seen.add(p.profileId);
      out.push({ profileId: p.profileId, profileName: p.profileName });
    }
    return out.sort((a, b) =>
      a.profileName.localeCompare(b.profileName, undefined, {
        sensitivity: "base",
      }),
    );
  }, [profiles, accountOptions]);

  const selectedProfile = farmProfiles.find((p) => p.profileId === selectedId);

  function handleBuffProfileChange(id: string) {
    setBuffProfileId(id);
    const match = accountOptions.find((o) => o.profileId === id);
    if (match) {
      applyAccountOption(match);
      return;
    }
    if (!id) return;
    void authFetch(
      `/api/dolphin/profile-creds?profileId=${encodeURIComponent(id)}`,
      { cache: "no-store" },
    )
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as
          | {
              ok: true;
              creds: {
                mailReaderLine?: string;
                mailProvider?: NotesMailProvider;
                gmailVerificationMode?: GmailVerificationMode | null;
              } | null;
            }
          | null;
        const creds = json?.ok ? json.creds : null;
        const line = creds?.mailReaderLine?.trim();
        if (!line) return;
        setNotesLine(line);
        if (creds?.mailProvider) setMailProvider(creds.mailProvider);
        if (creds?.gmailVerificationMode) {
          setGmailVerificationMode(creds.gmailVerificationMode);
        }
      })
      .catch(() => {});
  }

  function handleNotesLineChange(raw: string) {
    setNotesLine(raw);
    const parsed = parseMailLoginLine(raw.trim());
    if (parsed) {
      setMailProvider(parsed.mailProvider);
      setGmailVerificationMode(parsed.gmailVerificationMode);
    }
  }

  const parsedCreds = useMemo(
    () => parseMailLoginLine(notesLine, gmailVerificationMode),
    [notesLine, gmailVerificationMode],
  );

  const refLinkReady = Boolean(
    linkInput.trim() && normalizePreplyReferralLink(linkInput),
  );

  const signupReady =
    Boolean(buffProfileId) &&
    Boolean(parsedCreds) &&
    refLinkReady &&
    !running &&
    !signupRunning;

  useEffect(() => {
    if (!selectedId) {
      setLinkInput("");
      setLinkError(null);
      setFetchError(null);
      setSaved(false);
      return;
    }
    if (!selectedProfile) return;
    const existing = farmLinks[selectedProfile.profileName];
    setLinkInput(existing ?? "");
    setLinkError(null);
    setFetchError(null);
    setSaved(Boolean(existing && normalizePreplyReferralLink(existing)));
  }, [selectedId, selectedProfile, farmLinks]);

  const commitLink = useCallback(
    (raw: string) => {
      if (!selectedProfile) return false;
      const trimmed = raw.trim();
      if (!trimmed) {
        setLinkError(null);
        setSaved(false);
        return false;
      }
      const normalized = normalizePreplyReferralLink(trimmed);
      if (!normalized) {
        setLinkError(t("dolphinReferralLinksInvalid"));
        setSaved(false);
        return false;
      }
      setLinkError(null);
      setFarmLinks((prev) => ({
        ...prev,
        [selectedProfile.profileName]: normalized,
      }));
      setLinkInput(normalized);
      setSaved(true);
      void pushRefToBulkCreateDraft({
        link: normalized,
        farmProfileName: selectedProfile.profileName,
        farmProfileId: selectedProfile.profileId,
        dolphinProfiles: profiles,
      });
      return true;
    },
    [profiles, selectedProfile, t],
  );

  async function handleGetLink() {
    if (!selectedProfile || running) return;
    setFetchError(null);
    setLinkError(null);
    setRunning(true);
    try {
      const knownWs = readCachedDolphinWsEndpoint(selectedProfile.profileId);
      const res = await authFetch("/api/dolphin/preply-referral-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: selectedProfile.profileId,
          keepProfileOpen: true,
          ...(knownWs ? { knownWsEndpoint: knownWs } : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; referralLink: string }
        | { ok: false; reason: string }
        | null;
      if (!res.ok || !json?.ok || !json.referralLink?.trim()) {
        setFetchError(
          json && "reason" in json
            ? json.reason
            : "Failed to get referral link",
        );
        return;
      }
      clearCachedDolphinWsEndpoint(selectedProfile.profileId);
      commitLink(json.referralLink.trim());
    } catch (e) {
      setFetchError(e instanceof Error ? e.message : "Unknown error");
    } finally {
      setRunning(false);
    }
  }

  async function handleSignupConfirm() {
    if (!signupReady || !parsedCreds) return;
    const refLink = normalizePreplyReferralLink(linkInput.trim());
    if (!refLink) {
      toast.error(t("dolphinReferralNeedRefLink"));
      return;
    }
    if (!buffProfileId) {
      toast.error(t("dolphinReferralNeedHandoff"));
      return;
    }

    const ac = new AbortController();
    signupAbortRef.current = ac;
    setSignupRunning(true);
    const knownWs = readCachedDolphinWsEndpoint(buffProfileId);
    try {
      const res = await authFetch("/api/dolphin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ac.signal,
        body: JSON.stringify({
          profileId: buffProfileId,
          email: parsedCreds.email,
          password: parsedCreds.password,
          totp:
            parsedCreds.totpSecret.trim() ||
            parsedCreds.recoveryEmail.trim(),
          mailProvider,
          mailReaderLine: parsedCreds.mailReaderLine,
          preplyRefLink: refLink,
          signupConfirmOnly: true,
          ...(knownWs ? { knownWsEndpoint: knownWs } : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; wsEndpoint?: string; email?: string }
        | { ok: false; reason?: string }
        | null;
      if (!res.ok || !json?.ok) {
        toast.error(
          json && "reason" in json && json.reason
            ? json.reason
            : t("dolphinReferralSignupFailed"),
        );
        return;
      }
      clearCachedDolphinWsEndpoint(buffProfileId);
      void authFetch("/api/dolphin/bulk-create-draft")
        .then(async (draftRes) => {
          const draftJson = (await draftRes.json().catch(() => null)) as
            | { ok: true; draft: Record<string, unknown> | null }
            | null;
          const existing = draftJson?.ok ? (draftJson.draft ?? {}) : {};
          await authFetch("/api/dolphin/bulk-create-draft", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...existing,
              studentProfileId: buffProfileId,
              preplyRefLinksText: refLink,
              notesText: parsedCreds.mailReaderLine,
              notesMailProvider: mailProvider,
            }),
          });
        })
        .catch(() => {});
      toast.success(t("dolphinReferralSignupSuccess"));
    } catch (err) {
      if (ac.signal.aborted) return;
      toast.error(t("dolphinReferralSignupFailed"));
    } finally {
      if (signupAbortRef.current === ac) signupAbortRef.current = null;
      if (!ac.signal.aborted) setSignupRunning(false);
    }
  }

  function handleCancelSignup() {
    signupAbortRef.current?.abort();
    signupAbortRef.current = null;
    setSignupRunning(false);
    if (buffProfileId) {
      void authFetch("/api/dolphin/stop-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: buffProfileId }),
      }).catch(() => {});
    }
    toast.info(t("preplyLoginCancelled"));
  }

  function handleLinkChange(raw: string) {
    setLinkInput(raw);
    setSaved(false);
    setFetchError(null);
    if (selectedProfile) {
      setFarmLinks((prev) => {
        const next = { ...prev };
        const trimmed = raw.trim();
        if (!trimmed) {
          delete next[selectedProfile.profileName];
        } else {
          next[selectedProfile.profileName] = raw;
        }
        return next;
      });
    }
    if (!raw.trim()) {
      setLinkError(null);
      return;
    }
    const normalized = normalizePreplyReferralLink(raw);
    if (normalized) {
      commitLink(raw);
      return;
    }
    if (raw.includes("preply.com") || raw.length > 24) {
      setLinkError(t("dolphinReferralLinksInvalid"));
    } else {
      setLinkError(null);
    }
  }

  if (!user)
    return (
      <p className="text-sm text-zinc-500">Sign in to use this tool.</p>
    );
  if (!userHasPreplyFeatureAccess(user.username))
    return <p className="text-sm text-zinc-500">Access restricted.</p>;

  return (
    <div className={DOLPHIN_TOOL_STACK_CLASS}>
      <div className="rounded-xl border border-zinc-200/90 bg-zinc-50/60 p-3 ring-1 ring-inset ring-zinc-950/[0.03] dark:border-zinc-700/80 dark:bg-zinc-800/30 dark:ring-white/[0.04]">
        <div className="flex w-full min-w-0 flex-col gap-2 lg:flex-row lg:items-stretch">
          {profilesLoading ? (
            <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-sm text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading profiles…
            </div>
          ) : profilesError ? (
            <p className="min-h-11 min-w-0 flex-1 text-sm text-red-500">
              {profilesError}
            </p>
          ) : (
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              disabled={running}
              aria-label={t("dolphinReferralLinksFarmLabel")}
              className={`w-full min-w-0 shrink-0 lg:max-w-[15rem] lg:flex-none ${DOLPHIN_INPUT_CLASS}`}
            >
              <option value="">— Farm profile —</option>
              {farmProfiles.map((p) => (
                <option key={p.profileId} value={p.profileId}>
                  {p.profileName}
                  {farmLinks[p.profileName] &&
                  normalizePreplyReferralLink(farmLinks[p.profileName] ?? "")
                    ? " ✓"
                    : ""}
                </option>
              ))}
            </select>
          )}

          <input
            type="url"
            value={linkInput}
            onChange={(e) => handleLinkChange(e.target.value)}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData("text").trim();
              if (!pasted) return;
              e.preventDefault();
              handleLinkChange(pasted);
            }}
            onBlur={() => {
              if (linkInput.trim()) commitLink(linkInput);
            }}
            disabled={!selectedId || running}
            aria-label={t("dolphinBulkRefLinkLabel")}
            placeholder={t("dolphinBulkRefLinkPlaceholder")}
            className={DOLPHIN_TOOL_GROW_MONO_CLASS}
          />

          <div className="flex shrink-0 items-stretch gap-2 self-end lg:self-auto">
            <button
              type="button"
              onClick={() => void loadProfiles()}
              disabled={profilesLoading || running}
              title="Refresh"
              className={DOLPHIN_TOOL_ICON_BTN_CLASS}
            >
              <RefreshCw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => void handleGetLink()}
              disabled={!selectedId || running || profilesLoading}
              className={DOLPHIN_TOOL_ACTION_BTN_CLASS}
            >
              {running ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Link className="h-4 w-4" />
              )}
              {running ? t("dolphinBulkGettingLink") : t("dolphinBulkGetLink")}
            </button>

            {saved && !running ? (
              <span
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:ring-emerald-800/50"
                title={t("dolphinReferralLinksSaved")}
                aria-label={t("dolphinReferralLinksSaved")}
              >
                <Check className="h-4 w-4" strokeWidth={2.5} aria-hidden />
              </span>
            ) : null}
          </div>
        </div>

        {fetchError ? (
          <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">
            {fetchError}
          </p>
        ) : null}
        {linkError ? (
          <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">
            {linkError}
          </p>
        ) : saved ? (
          <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-300">
            {t("dolphinReferralLinksSaved")}
          </p>
        ) : null}
      </div>

      <div className={DOLPHIN_TOOL_SELECT_ROW_CLASS}>
        <Field
          label={t("dolphinReferralBuffLabel")}
          className="min-w-0"
        >
          <select
            value={buffProfileId}
            onChange={(e) => handleBuffProfileChange(e.target.value)}
            disabled={signupRunning || running || profilesLoading}
            className={DOLPHIN_TOOL_SELECT_CLASS}
          >
            <option value="">— Buff —</option>
            {buffProfiles.map((p) => (
              <option key={p.profileId} value={p.profileId}>
                {formatBuffProfileSelectLabel(p, accountByProfileId.get(p.profileId))}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={t("dolphinReferralCredsLabel")}
          className="min-w-0 flex-1"
        >
          <input
            type="text"
            value={notesLine}
            onChange={(e) => handleNotesLineChange(e.target.value)}
            disabled={signupRunning || running}
            placeholder={t("mailLoginPastePlaceholder")}
            spellCheck={false}
            autoComplete="off"
            className={DOLPHIN_TOOL_GROW_MONO_CLASS}
          />
        </Field>
      </div>

      {notesLine.trim() && !parsedCreds ? (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          {t("mailLoginPasteParseFailed")}
        </p>
      ) : null}

      {signupRunning ? (
        <div className={DOLPHIN_TOOL_ROW_CLASS}>
          <button
            type="button"
            disabled
            className={`${DOLPHIN_TOOL_PRIMARY_BTN_CLASS} opacity-70`}
          >
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {t("dolphinReferralSignupRunning")}
          </button>
          <button
            type="button"
            onClick={handleCancelSignup}
            className={DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS}
          >
            {t("cancel")}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void handleSignupConfirm()}
          disabled={!signupReady}
          className={DOLPHIN_TOOL_PRIMARY_BTN_CLASS}
        >
          <UserPlus className="h-4 w-4" aria-hidden />
          {t("dolphinReferralSignupRun")}
        </button>
      )}
    </div>
  );
}
