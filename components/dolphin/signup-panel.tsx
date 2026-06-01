"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Loader2, RefreshCw, UserPlus } from "lucide-react";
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
import { pickRandomCoherentPreplyTabSession } from "@/lib/dolphin/preply-tutor-urls";
import { DOLPHIN_INPUT_CLASS, DOLPHIN_SELECT_COMPACT_CLASS, Field } from "@/components/dolphin/shared/field";

type FarmProfile = { profileId: string; profileName: string };

/** Parse a notes line: email|password|recovery|totp[|displayName] */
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

type SignupStatus =
  | { kind: "idle" }
  | { kind: "running"; step: string }
  | { kind: "done"; email: string; profileId: string }
  | { kind: "error"; reason: string };

export function SignupPanel() {
  const { user } = useAuth();
  const allowed = Boolean(user) && userHasPreplyFeatureAccess(user?.username);

  const [profiles, setProfiles] = useState<DolphinProfileOption[] | null>(null);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [profilesError, setProfilesError] = useState<string | null>(null);

  const [selectedFarmId, setSelectedFarmId] = useState("");
  const [refPool, setRefPool] = useState<RefLinkPoolEntry[]>([]);
  const [selectedRefId, setSelectedRefId] = useState("");
  const [mailProvider, setMailProvider] = useState<"gmail" | "hotmail">("hotmail");
  const [notesLine, setNotesLine] = useState("");
  const [drawingCreds, setDrawingCreds] = useState(false);
  const [drawMsg, setDrawMsg] = useState<string | null>(null);
  const [status, setStatus] = useState<SignupStatus>({ kind: "idle" });

  useEffect(() => {
    const pool = loadRefLinkPool();
    setRefPool(pool);
    if (pool.length > 0 && !selectedRefId) {
      setSelectedRefId(pool[0]!.id);
    }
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
        setProfilesError(json && "reason" in json ? json.reason : "Could not load profiles");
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

  const selectedRef = refPool.find((e) => e.id === selectedRefId);
  const parsedCreds = notesLine.trim() ? parseNotesLine(notesLine.trim()) : null;

  const canRun =
    status.kind !== "running" &&
    Boolean(selectedFarmId) &&
    Boolean(selectedRefId) &&
    Boolean(parsedCreds);

  async function drawCredentials() {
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
        setDrawMsg(data?.error ?? "Failed to draw credentials");
        return;
      }
      const line = typeof data?.line === "string" ? data.line : null;
      if (!line) {
        setDrawMsg("Mail pool is empty.");
        return;
      }
      setNotesLine(line);
      setDrawMsg(`Drawn (${data?.count ?? "?"} remaining in pool)`);
    } catch {
      setDrawMsg("Network error");
    } finally {
      setDrawingCreds(false);
    }
  }

  async function handleRun() {
    if (!canRun || !parsedCreds || !selectedRef) return;
    const selectedProfile = farmProfiles.find((p) => p.profileId === selectedFarmId);
    if (!selectedProfile) return;

    setStatus({ kind: "running", step: "Starting profile…" });

    const coherent = pickRandomCoherentPreplyTabSession("en", 1);
    const catalogUrl = coherent.catalogSearchUrl;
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
          preplyRefLink: selectedRef.link,
          afterPreplyUrls: [catalogUrl],
          ...(preplyDisplayName ? { preplyDisplayName } : {}),
          ...(knownWs ? { knownWsEndpoint: knownWs } : {}),
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok: true; profileId: string; email: string; wsEndpoint?: string }
        | { ok: false; profileId: string; reason: string }
        | null;

      if (!data) {
        setStatus({ kind: "error", reason: "No response from server" });
        return;
      }
      if (!data.ok) {
        setStatus({ kind: "error", reason: data.reason });
        return;
      }
      if (data.wsEndpoint) {
        writeCachedDolphinWsEndpoint(selectedProfile.profileId, data.wsEndpoint);
      }
      setStatus({ kind: "done", email: data.email, profileId: data.profileId });
      // Remove used ref link from pool selection
      setSelectedRefId("");
    } catch (e) {
      setStatus({ kind: "error", reason: e instanceof Error ? e.message : "Unknown error" });
    }
  }

  if (!user) {
    return <p className="text-sm text-zinc-600 dark:text-zinc-400">Sign in to use this tool.</p>;
  }
  if (!userHasPreplyFeatureAccess(user.username)) {
    return <p className="text-sm text-zinc-600 dark:text-zinc-400">Access restricted.</p>;
  }

  return (
    <div className="space-y-6">
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
        <div className="border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
          <h2 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            Tạo tài khoản Preply
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            1 Farm profile → signup → wishlist 0–3 tutors tự động.
          </p>
        </div>

        <div className="space-y-5 p-4">
          {/* Farm profile */}
          <Field label="Farm Profile" htmlFor="signup-farm-profile">
            <div className="flex gap-2">
              {profilesLoading ? (
                <div className="flex flex-1 items-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-500 dark:border-zinc-700">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading…
                </div>
              ) : profilesError ? (
                <p className="text-xs text-red-600 dark:text-red-400">{profilesError}</p>
              ) : (
                <select
                  id="signup-farm-profile"
                  value={selectedFarmId}
                  onChange={(e) => setSelectedFarmId(e.target.value)}
                  disabled={status.kind === "running"}
                  className={`flex-1 ${DOLPHIN_INPUT_CLASS}`}
                >
                  <option value="">— Chọn Farm profile —</option>
                  {farmProfiles.map((p) => (
                    <option key={p.profileId} value={p.profileId}>
                      {p.profileName}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => void loadProfiles()}
                disabled={profilesLoading || status.kind === "running"}
                title="Refresh"
                className="rounded-lg border border-zinc-300 bg-white p-2.5 text-zinc-500 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
          </Field>

          {/* Ref link */}
          <Field label="Ref link" htmlFor="signup-ref-link">
            {refPool.length === 0 ? (
              <p className="text-xs text-zinc-400 dark:text-zinc-500">
                Pool trống —{" "}
                <a
                  href="/dolphin/referral-links"
                  target="_blank"
                  rel="noreferrer"
                  className="underline hover:text-zinc-600"
                >
                  lấy link ref
                </a>{" "}
                trước.
              </p>
            ) : (
              <div className="flex gap-2">
                <select
                  id="signup-ref-link"
                  value={selectedRefId}
                  onChange={(e) => setSelectedRefId(e.target.value)}
                  disabled={status.kind === "running"}
                  className={`flex-1 ${DOLPHIN_INPUT_CLASS}`}
                >
                  <option value="">— Chọn ref link —</option>
                  {refPool.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.farmProfileName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setRefPool(loadRefLinkPool())}
                  disabled={status.kind === "running"}
                  title="Reload pool"
                  className="rounded-lg border border-zinc-300 bg-white p-2.5 text-zinc-500 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>
            )}
            {selectedRef && (
              <p className="mt-1 truncate font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                {selectedRef.link}
              </p>
            )}
          </Field>

          {/* Mail provider */}
          <Field label="Mail provider" htmlFor="signup-mail-provider">
            <select
              id="signup-mail-provider"
              value={mailProvider}
              onChange={(e) => setMailProvider(e.target.value === "gmail" ? "gmail" : "hotmail")}
              disabled={status.kind === "running"}
              className={DOLPHIN_SELECT_COMPACT_CLASS}
            >
              <option value="gmail">Gmail</option>
              <option value="hotmail">Hotmail / Outlook</option>
            </select>
          </Field>

          {/* Credentials (notes line) */}
          <Field label="Credentials" htmlFor="signup-notes-line">
            <div className="space-y-2">
              <div className="flex gap-2">
                <textarea
                  id="signup-notes-line"
                  value={notesLine}
                  onChange={(e) => setNotesLine(e.target.value)}
                  disabled={status.kind === "running"}
                  rows={2}
                  spellCheck={false}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  data-1p-ignore="true"
                  data-lpignore="true"
                  data-form-type="other"
                  placeholder={
                    mailProvider === "hotmail"
                      ? "email|pass|refresh_token|client_id"
                      : "email|password|recovery|totp_secret"
                  }
                  className={`flex-1 ${DOLPHIN_INPUT_CLASS} font-mono`}
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void drawCredentials()}
                  disabled={drawingCreds || status.kind === "running"}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                >
                  {drawingCreds ? (
                    <span className="flex items-center gap-1">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Drawing…
                    </span>
                  ) : (
                    "Draw from pool"
                  )}
                </button>
                {drawMsg && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">{drawMsg}</p>
                )}
                {notesLine.trim() && (
                  <p className={`text-xs ${parsedCreds ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
                    {parsedCreds ? `✓ ${parsedCreds.email}` : "Invalid format"}
                  </p>
                )}
              </div>
            </div>
          </Field>

          {/* Status */}
          {status.kind === "error" && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300">
              {status.reason}
            </div>
          )}
          {status.kind === "done" && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 dark:border-emerald-900/40 dark:bg-emerald-950/30">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <Check className="h-3.5 w-3.5" />
                Account created: {status.email}
              </p>
              <p className="mt-0.5 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                Profile: {status.profileId}
              </p>
            </div>
          )}

          {/* Run */}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={!canRun}
              className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              {status.kind === "running" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {status.step}
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" />
                  Create Account
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
