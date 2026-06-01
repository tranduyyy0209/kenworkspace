"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ClipboardCopy, Link, Loader2, RefreshCw } from "lucide-react";
import { authFetch, useAuth } from "@/lib/auth-context";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import {
  readCachedDolphinWsEndpoint,
  writeCachedDolphinWsEndpoint,
} from "@/lib/dolphin/dolphin-ws-session-cache";
import {
  addToRefLinkPool,
  loadRefLinkPool,
} from "@/lib/dolphin/preply-ref-link-pool";

type FarmProfile = { profileId: string; profileName: string };

export function ReferralLinkPanel() {
  const { user } = useAuth();
  const allowed = Boolean(user) && userHasPreplyFeatureAccess(user?.username);

  const [profiles, setProfiles] = useState<DolphinProfileOption[] | null>(null);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [profilesError, setProfilesError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastLink, setLastLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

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

  const selectedProfile = farmProfiles.find((p) => p.profileId === selectedId);

  async function handleRun() {
    if (!selectedProfile || running) return;
    setError(null);
    setLastLink(null);
    setRunning(true);
    try {
      const knownWs = readCachedDolphinWsEndpoint(selectedProfile.profileId);
      const res = await authFetch("/api/dolphin/preply-referral-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: selectedProfile.profileId,
          ...(knownWs ? { knownWsEndpoint: knownWs } : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; referralLink: string; wsEndpoint?: string }
        | { ok: false; reason: string }
        | null;
      if (!res.ok || !json?.ok) {
        setError(
          json && "reason" in json ? json.reason : "Failed to get referral link",
        );
        return;
      }
      if (json.wsEndpoint) {
        writeCachedDolphinWsEndpoint(selectedProfile.profileId, json.wsEndpoint);
      }
      // Save to pool silently (used by Signup & Bulk Create)
      addToRefLinkPool(selectedProfile.profileName, json.referralLink);
      setLastLink(json.referralLink);
      // Auto-advance to next profile that doesn't have a link yet
      const poolNames = new Set(
        loadRefLinkPool().map((e) => e.farmProfileName),
      );
      const next = farmProfiles.find(
        (p) => p.profileId !== selectedId && !poolNames.has(p.profileName),
      );
      setSelectedId(next?.profileId ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unknown error");
    } finally {
      setRunning(false);
    }
  }

  async function copyLink() {
    if (!lastLink) return;
    await navigator.clipboard.writeText(lastLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (!user)
    return (
      <p className="text-sm text-zinc-500">Sign in to use this tool.</p>
    );
  if (!userHasPreplyFeatureAccess(user.username))
    return <p className="text-sm text-zinc-500">Access restricted.</p>;

  return (
    <div className="space-y-3">
      {/* Farm profile row */}
      <div className="flex items-center gap-2">
        {profilesLoading ? (
          <div className="flex flex-1 items-center gap-2 text-sm text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading profiles…
          </div>
        ) : profilesError ? (
          <p className="flex-1 text-sm text-red-500">{profilesError}</p>
        ) : (
          <select
            value={selectedId}
            onChange={(e) => { setSelectedId(e.target.value); setLastLink(null); }}
            disabled={running}
            className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200/60 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
          >
            <option value="">— Select Farm profile —</option>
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
          disabled={profilesLoading || running}
          title="Refresh"
          className="rounded-lg border border-zinc-200 p-2 text-zinc-500 transition hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
        >
          <RefreshCw className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => void handleRun()}
          disabled={!selectedId || running || !allowed}
          className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
        >
          {running ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Link className="h-4 w-4" />
          )}
          {running ? "Getting…" : "Get Link"}
        </button>
      </div>

      {/* Error */}
      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </p>
      )}

      {/* Result */}
      {lastLink && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 dark:border-emerald-800/50 dark:bg-emerald-950/20">
          <p className="min-w-0 flex-1 truncate text-xs text-emerald-800 dark:text-emerald-200 font-mono">
            {lastLink}
          </p>
          <button
            type="button"
            onClick={() => void copyLink()}
            className="shrink-0 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 dark:hover:bg-emerald-900"
          >
            {copied ? (
              <span className="flex items-center gap-1"><Check className="h-3 w-3" /> Copied</span>
            ) : (
              <span className="flex items-center gap-1"><ClipboardCopy className="h-3 w-3" /> Copy</span>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
