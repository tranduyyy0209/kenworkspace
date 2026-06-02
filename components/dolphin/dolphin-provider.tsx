"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { authFetch } from "@/lib/auth-context";
import { DolphinContext, type DolphinState } from "@/lib/dolphin/context";
import {
  DolphinClient,
  describeFetchError,
  staggerJitterMs,
} from "@/lib/dolphin/client";
import { createLimiter, sleep } from "@/lib/dolphin/concurrency";
import {
  BULK_CREATE_CONCURRENCY,
  PREPLY_RANDOM_TUTOR_TABS_PER_PROFILE,
} from "@/lib/dolphin/constants";
import {
  readCachedDolphinWsEndpoint,
  writeCachedDolphinWsEndpoint,
} from "@/lib/dolphin/dolphin-ws-session-cache";
import {
  diversifiedCanvasWebgl,
  randomCpuMemoryPair,
  randomDolphinBrowserVersion,
  randomDolphinPlatform,
  randomDoNotTrack,
  randomWindowsOsVersion,
} from "@/lib/dolphin/profile-diversity";
import {
  takeNextBulkTutor,
  type BulkTutorQueueEntry,
} from "@/lib/dolphin/bulk-tutor-rotation";
import {
  coherentPreplyTabSessionForTutorId,
  pickRandomCoherentPreplyTabSession,
  type CoherentPreplyTabSession,
} from "@/lib/dolphin/preply-tutor-urls";
import { parseProfileLoginCreds } from "@/lib/dolphin/parse-profile-login-creds";
import type {
  BulkCreateFormValues,
  CreateResult,
  DolphinCanvas,
  DolphinCreateProfilePayload,
  DolphinPlatform,
  DolphinWebgl,
  LoginResult,
  ProfilePair,
} from "@/lib/dolphin/types";

const INITIAL_STATE: DolphinState = {
  status: "idle",
  results: [],
  totalCount: 0,
  pauseRemainingMs: 0,
  pauseReason: null,
  errorMessage: null,
};

const PAUSE_TICK_MS = 250;
const MAX_PAUSE_RETRIES_PER_TASK = 3;

type RunRefs = {
  ac: AbortController;
  cancelledByUser: boolean;
  authStopped: boolean;
  pausePromise: Promise<void> | null;
};

export function DolphinProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DolphinState>(INITIAL_STATE);
  const runRef = useRef<RunRefs | null>(null);

  const cancelRun = useCallback(() => {
    const refs = runRef.current;
    if (!refs) return;
    refs.cancelledByUser = true;
    refs.ac.abort();
    setState((s) =>
      s.status === "running" || s.status === "paused"
        ? {
            ...s,
            status: "cancelled",
            pauseRemainingMs: 0,
            pauseReason: null,
          }
        : s,
    );
  }, []);

  const resetResults = useCallback(() => {
    if (
      runRef.current &&
      (state.status === "running" || state.status === "paused")
    ) {
      return;
    }
    setState(INITIAL_STATE);
  }, [state.status]);

  const runBulkCreate = useCallback(
    async (pairs: ProfilePair[], form: BulkCreateFormValues) => {
      if (pairs.length === 0) return;
      if (runRef.current) return;

      const ac = new AbortController();
      const refs: RunRefs = {
        ac,
        cancelledByUser: false,
        authStopped: false,
        pausePromise: null,
      };
      runRef.current = refs;

      const signal = ac.signal;
      const client = new DolphinClient(signal);
      const limit = createLimiter(BULK_CREATE_CONCURRENCY);
      // Login (Playwright automation) must be serialized: concurrent CDP sessions
      // can interfere with Dolphin's local API auth and tab opening.
      const loginLimit = createLimiter(1);

      setState({
        ...INITIAL_STATE,
        status: "running",
        totalCount: pairs.length,
        pauseReason: "Resolving tutor Dolphin profile…",
      });

      let tutorId: string;
      let tutorPublicUrl: string;
      let bulkCatalogSession: CoherentPreplyTabSession;
      try {
        const listRes = await authFetch("/api/dolphin/list-tutor-profiles", {
          signal,
        });
        const listJson = (await listRes.json().catch(() => null)) as
          | { ok: true; tutors: BulkTutorQueueEntry[] }
          | { ok: false; reason: string }
          | null;

        if (!listRes.ok || !listJson?.ok || listJson.tutors.length === 0) {
          const reason =
            listJson && "reason" in listJson
              ? listJson.reason
              : "Could not list tutor Dolphin profiles.";
          setState({
            ...INITIAL_STATE,
            status: "failed",
            totalCount: pairs.length,
            errorMessage: reason,
          });
          runRef.current = null;
          return;
        }

        const rotation = takeNextBulkTutor(listJson.tutors, {
          preferredProfileId: form.selectedTutorProfileId.trim() || null,
        });
        if (!rotation) {
          setState({
            ...INITIAL_STATE,
            status: "failed",
            totalCount: pairs.length,
            errorMessage: "No tutor left in rotation queue.",
          });
          runRef.current = null;
          return;
        }

        // list-tutor-profiles already validated tags; resolve would re-fetch the
        // same Dolphin cloud list — skip it and open the tutor browser immediately.
        tutorId = rotation.picked.profileId.trim();
        tutorPublicUrl = rotation.picked.tutorPublicUrl.trim();
        const campaignTutorPreplyId =
          tutorPublicUrl.match(/\/tutor\/(\d{5,12})/i)?.[1] ?? "";
        bulkCatalogSession = campaignTutorPreplyId
          ? coherentPreplyTabSessionForTutorId("en", campaignTutorPreplyId)
          : pickRandomCoherentPreplyTabSession(
              "en",
              PREPLY_RANDOM_TUTOR_TABS_PER_PROFILE,
            );
        console.info(
          "[bulk-create] tutor rotation:",
          rotation.picked.profileName,
          `tutor/${rotation.pickedTutorKey}`,
          rotation.picked.profileId,
          `${rotation.remainingTutorKeys.length} Preply tutor(s) left in queue`,
        );
      } catch (err) {
        if (signal.aborted) {
          runRef.current = null;
          setState((s) => ({
            ...s,
            status: "cancelled",
            pauseReason: null,
          }));
          return;
        }
        setState({
          ...INITIAL_STATE,
          status: "failed",
          totalCount: pairs.length,
          errorMessage:
            err instanceof Error ? err.message : "Tutor resolve failed.",
        });
        runRef.current = null;
        return;
      }

      // Step 0 — fetch Preply ref link from Farm profile (if farm selected and pairs lack link).
      {
        const farmId = form.selectedFarmProfileId?.trim();
        const pairsNeedLink = farmId && pairs.some((p) => !p.preplyRefLink?.trim());
        if (pairsNeedLink) {
          setState((s) => ({
            ...s,
            pauseReason: "Step 0 — fetching Preply ref link from Farm profile…",
          }));
          try {
            const cachedFarmWs = readCachedDolphinWsEndpoint(farmId);
            const refRes = await authFetch("/api/dolphin/preply-referral-link", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                profileId: farmId,
                ...(cachedFarmWs ? { knownWsEndpoint: cachedFarmWs } : {}),
              }),
              signal,
            });
            const refJson = (await refRes.json().catch(() => null)) as
              | { ok: true; referralLink: string; wsEndpoint?: string }
              | { ok: false; reason: string }
              | null;
            if (refJson?.ok) {
              if (refJson.wsEndpoint) {
                writeCachedDolphinWsEndpoint(farmId, refJson.wsEndpoint);
              }
              // Inject the fetched link into every pair that lacks one.
              for (const p of pairs) {
                if (!p.preplyRefLink?.trim()) {
                  p.preplyRefLink = refJson.referralLink;
                }
              }
            } else {
              console.warn(
                "[bulk-create] ref link fetch failed (non-fatal):",
                refJson && "reason" in refJson ? refJson.reason : "unknown",
              );
            }
          } catch (err) {
            if (signal.aborted) {
              runRef.current = null;
              setState((s) => ({ ...s, status: "cancelled", pauseReason: null }));
              return;
            }
            console.warn("[bulk-create] ref link fetch error (non-fatal):", err);
          }
        }
      }

      setState((s) => ({
        ...s,
        pauseReason: "Step 1 — opening tutor Dolphin profile…",
      }));

      {
        const tutorProfileId = tutorId;
        try {
          const cachedTutorWs = readCachedDolphinWsEndpoint(tutorProfileId);
          const prepRes = await authFetch("/api/dolphin/start-profile", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              profileId: tutorProfileId,
              preplyTutorMakeVisibleOnly: true,
              preplyLocale: "en",
              // Reuse existing CDP connection if available — avoids cold-starting the browser.
              ...(cachedTutorWs
                ? { knownWsEndpoint: cachedTutorWs, profileAlreadyOpen: true }
                : {}),
            }),
            signal,
          });
          const prepJson = (await prepRes.json().catch(() => null)) as
            | {
                ok?: boolean;
                reason?: string;
                preplyTutorMadeVisible?: boolean;
              }
            | null;

          if (signal.aborted) {
            runRef.current = null;
            setState((s) => ({
              ...s,
              status: "cancelled",
              pauseReason: null,
            }));
            return;
          }

          if (!prepRes.ok || !prepJson?.ok) {
            const reason =
              prepJson?.reason ??
              (prepRes.status === 401 || prepRes.status === 403
                ? "Sign in required for Dolphin automation."
                : "Tutor Make visible step failed.");
            setState((s) => ({
              ...s,
              status: "failed",
              pauseReason: null,
              errorMessage: reason,
              results: [
                {
                  kind: "tutor_prep",
                  ok: false,
                  profileId: tutorProfileId,
                  reason,
                },
              ],
            }));
            runRef.current = null;
            return;
          }

          if (!prepJson.preplyTutorMadeVisible) {
            const reason =
              "Tutor profile still hidden — open the tutor Dolphin profile on Preply home and click Make visible manually, then retry.";
            setState((s) => ({
              ...s,
              status: "failed",
              pauseReason: null,
              errorMessage: reason,
              results: [
                {
                  kind: "tutor_prep",
                  ok: false,
                  profileId: tutorProfileId,
                  reason,
                },
              ],
            }));
            runRef.current = null;
            return;
          }

          setState((s) => ({
            ...s,
            pauseReason: null,
            results: [
              {
                kind: "tutor_prep",
                ok: true,
                profileId: tutorProfileId,
                madeVisible: true,
              },
            ],
          }));
        } catch (err) {
          if (signal.aborted) {
            runRef.current = null;
            setState((s) => ({
              ...s,
              status: "cancelled",
              pauseReason: null,
            }));
            return;
          }
          const reason =
            err instanceof Error ? err.message : "Tutor prep network error";
          setState((s) => ({
            ...s,
            status: "failed",
            pauseReason: null,
            errorMessage: reason,
            results: [
              {
                kind: "tutor_prep",
                ok: false,
                profileId: tutorProfileId,
                reason,
              },
            ],
          }));
          runRef.current = null;
          return;
        }
      }

      setState((s) =>
        s.pauseReason ? { ...s, pauseReason: null } : s,
      );

      const tag = form.tag.trim();
      const tags = tag.length > 0 ? [tag] : undefined;

      const triggerPause = (
        reason: string,
        durationMs: number,
      ): Promise<void> => {
        if (refs.pausePromise) return refs.pausePromise;
        const promise = new Promise<void>((resolve) => {
          const start = Date.now();
          let interval: ReturnType<typeof setInterval> | null = null;
          let timer: ReturnType<typeof setTimeout> | null = null;

          const finish = () => {
            if (interval) clearInterval(interval);
            if (timer) clearTimeout(timer);
            signal.removeEventListener("abort", onAbort);
            resolve();
          };

          const onAbort = () => finish();

          interval = setInterval(() => {
            const remaining = Math.max(0, durationMs - (Date.now() - start));
            setState((s) =>
              s.status === "paused" ? { ...s, pauseRemainingMs: remaining } : s,
            );
          }, PAUSE_TICK_MS);

          timer = setTimeout(() => {
            finish();
            setState((s) =>
              s.status === "paused"
                ? {
                    ...s,
                    status: "running",
                    pauseRemainingMs: 0,
                    pauseReason: null,
                  }
                : s,
            );
          }, durationMs);

          signal.addEventListener("abort", onAbort, { once: true });
        });

        refs.pausePromise = promise;
        promise.finally(() => {
          if (refs.pausePromise === promise) refs.pausePromise = null;
        });

        setState((s) => ({
          ...s,
          status: "paused",
          pauseRemainingMs: durationMs,
          pauseReason: reason,
        }));
        return promise;
      };

      const buildPayload = (
        pair: ProfilePair,
        useragent: string,
        webglInfo: DolphinCreateProfilePayload["webglInfo"],
        profileShape: {
          platform: DolphinPlatform;
          cpu: number;
          memory: number;
          canvas: DolphinCanvas;
          webgl: DolphinWebgl;
          doNotTrack: boolean;
          osVersion?: string;
        },
      ): DolphinCreateProfilePayload => {
        if (!pair.proxy) {
          throw new Error("Missing proxy (create mode requires a proxy).");
        }
        const payload: DolphinCreateProfilePayload = {
          name: pair.name,
          platform: profileShape.platform,
          browserType: "anty",
          useragent: { mode: "manual", value: useragent },
          mainWebsite: "",
          webrtc: { mode: "altered", ipAddress: null },
          canvas: profileShape.canvas,
          webgl: profileShape.webgl,
          webglInfo,
          timezone: { mode: "auto", value: null },
          locale: { mode: "auto", value: null },
          cpu: { mode: "manual", value: profileShape.cpu },
          memory: { mode: "manual", value: profileShape.memory },
          doNotTrack: profileShape.doNotTrack,
          ...(profileShape.osVersion
            ? { osVersion: profileShape.osVersion }
            : {}),
          proxy: {
            name: `${pair.proxy.type}://${pair.proxy.host}:${pair.proxy.port}`,
            type: pair.proxy.type,
            host: pair.proxy.host,
            port: String(pair.proxy.port),
            login: pair.proxy.user,
            password: pair.proxy.pass,
          },
        };
        if (tags) payload.tags = tags;
        if (pair.notes) {
          const content = pair.notes
            .split("|")
            .map((s) => s.trim())
            .filter((s) => s.length > 0)
            .join("<br>");
          payload.notes = {
            content,
            color: "blue",
            style: "text",
          };
        }
        return payload;
      };

      const stopReason = (): string =>
        refs.cancelledByUser
          ? "Cancelled"
          : refs.authStopped
            ? "Stopped (auth failure)"
            : "Cancelled";

      const processOne = async (pair: ProfilePair): Promise<CreateResult> => {
        if (!pair.proxy) {
          return {
            ok: false,
            name: pair.name,
            proxy: null,
            reason: "Missing proxy",
          };
        }
        const proxySummary = {
          type: pair.proxy.type,
          host: pair.proxy.host,
          port: pair.proxy.port,
        };

        let pauseRetries = 0;

        while (true) {
          if (signal.aborted) {
            return {
              ok: false,
              name: pair.name,
              proxy: proxySummary,
              reason: stopReason(),
            };
          }

          if (refs.pausePromise) {
            await refs.pausePromise;
          }
          await sleep(staggerJitterMs(), signal).catch(() => {});

          if (signal.aborted) {
            return {
              ok: false,
              name: pair.name,
              proxy: proxySummary,
              reason: stopReason(),
            };
          }

          const platform = randomDolphinPlatform();
          const browserVersion = randomDolphinBrowserVersion();
          const { cpu, memory } = randomCpuMemoryPair();
          const { canvas, webgl } = diversifiedCanvasWebgl();
          const doNotTrack = randomDoNotTrack();
          const osVersion =
            platform === "windows" ? randomWindowsOsVersion() : undefined;

          let useragent = "";
          let webglInfo: DolphinCreateProfilePayload["webglInfo"] = {
            mode: "manual",
            vendor: "Google Inc.",
            renderer: "ANGLE",
          };

          const fp = await client.generateFingerprint(platform, browserVersion);
          if (!fp.ok) {
            if (fp.error.kind === "auth") {
              refs.authStopped = true;
              ac.abort();
              return {
                ok: false,
                name: pair.name,
                proxy: proxySummary,
                reason: describeFetchError(fp.error),
              };
            }
            if (
              fp.error.kind === "rate_limit" &&
              pauseRetries < MAX_PAUSE_RETRIES_PER_TASK
            ) {
              pauseRetries++;
              await triggerPause(fp.error.message, fp.error.retryAfterMs);
              continue;
            }
            if (fp.error.kind === "aborted") {
              return {
                ok: false,
                name: pair.name,
                proxy: proxySummary,
                reason: stopReason(),
              };
            }
            return {
              ok: false,
              name: pair.name,
              proxy: proxySummary,
              reason: describeFetchError(fp.error),
            };
          }
          useragent = fp.data.useragent;
          const wi = await client.generateWebglInfo(platform);
          if (!wi.ok) {
            if (wi.error.kind === "auth") {
              refs.authStopped = true;
              ac.abort();
              return {
                ok: false,
                name: pair.name,
                proxy: proxySummary,
                reason: describeFetchError(wi.error),
              };
            }
            if (
              wi.error.kind === "rate_limit" &&
              pauseRetries < MAX_PAUSE_RETRIES_PER_TASK
            ) {
              pauseRetries++;
              await triggerPause(wi.error.message, wi.error.retryAfterMs);
              continue;
            }
            if (wi.error.kind === "aborted") {
              return {
                ok: false,
                name: pair.name,
                proxy: proxySummary,
                reason: stopReason(),
              };
            }
            return {
              ok: false,
              name: pair.name,
              proxy: proxySummary,
              reason: describeFetchError(wi.error),
            };
          }
          webglInfo = wi.data;

          const payload = buildPayload(pair, useragent, webglInfo, {
            platform,
            cpu,
            memory,
            canvas,
            webgl,
            doNotTrack,
            osVersion,
          });
          const created = await client.createProfile(payload);
          if (!created.ok) {
            if (created.error.kind === "auth") {
              refs.authStopped = true;
              ac.abort();
              return {
                ok: false,
                name: pair.name,
                proxy: proxySummary,
                reason: describeFetchError(created.error),
              };
            }
            if (
              created.error.kind === "rate_limit" &&
              pauseRetries < MAX_PAUSE_RETRIES_PER_TASK
            ) {
              pauseRetries++;
              await triggerPause(
                created.error.message,
                created.error.retryAfterMs,
              );
              continue;
            }
            if (created.error.kind === "aborted") {
              return {
                ok: false,
                name: pair.name,
                proxy: proxySummary,
                reason: stopReason(),
              };
            }
            return {
              ok: false,
              name: pair.name,
              proxy: proxySummary,
              reason: describeFetchError(created.error),
            };
          }

          return {
            ok: true,
            name: pair.name,
            profileId: created.data.profileId,
            proxy: proxySummary,
          };
        }
      };

      const tryLogin = async (
        pair: ProfilePair,
        profileId: string,
        session?: CoherentPreplyTabSession,
      ): Promise<LoginResult | null> => {
        const coherent =
          session ??
          pickRandomCoherentPreplyTabSession(
            "en",
            PREPLY_RANDOM_TUTOR_TABS_PER_PROFILE,
          );
        const creds = parseProfileLoginCreds(pair.notes);
        if (!creds) return null;
        const { preplyDisplayName, ...loginFields } = creds;
        const catalogUrl = coherent.catalogSearchUrl?.trim();
        const combinedAfterPreplyUrls = catalogUrl ? [catalogUrl] : [];
        try {
          const res = await fetch("/api/dolphin/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              profileId,
              ...loginFields,
              mailProvider: form.notesMailProvider,
              ...(pair.notes?.trim()
                ? { mailReaderLine: pair.notes.trim() }
                : {}),
              preplyRefLink: pair.preplyRefLink,
              preplyTutorPublicProfileUrl: tutorPublicUrl,
              ...(preplyDisplayName ? { preplyDisplayName } : {}),
              ...(combinedAfterPreplyUrls.length > 0
                ? { afterPreplyUrls: combinedAfterPreplyUrls }
                : {}),
              ...(readCachedDolphinWsEndpoint(profileId)
                ? { knownWsEndpoint: readCachedDolphinWsEndpoint(profileId) }
                : {}),
              // Card details for Preply checkout (optional — skipped if empty).
              ...(form.cardNumber?.trim() ? { cardNumber: form.cardNumber.trim() } : {}),
              ...(form.cardExpiryDate?.trim() ? { cardExpiryDate: form.cardExpiryDate.trim() } : {}),
              ...(form.cardCvv?.trim() ? { cardCvv: form.cardCvv.trim() } : {}),
              // Auto-book trial lesson when card info is filled.
              ...(form.cardNumber?.trim() &&
              form.cardExpiryDate?.trim() &&
              form.cardCvv?.trim()
                ? { bookTrialLesson: true }
                : {}),
            }),
            signal,
          });
          const data = (await res.json()) as
            | {
                ok: true;
                profileId: string;
                email: string;
                wsEndpoint?: string;
              }
            | { ok: false; profileId: string; reason: string };
          if (data.ok) {
            if (data.wsEndpoint) {
              writeCachedDolphinWsEndpoint(profileId, data.wsEndpoint);
            }
            return {
              ok: true,
              name: pair.name,
              profileId,
              email: data.email,
            };
          }
          return {
            ok: false,
            name: pair.name,
            profileId,
            reason: data.reason,
          };
        } catch (err) {
          if (signal.aborted) return null;
          return {
            ok: false,
            name: pair.name,
            profileId,
            reason: err instanceof Error ? err.message : "Network error",
          };
        }
      };

      // Existing mode: treat "name" as profileId and only run the login routine.
      if (form.useExistingProfiles) {
        const tasks = pairs.map((pair) =>
          loginLimit(async () => {
            const profileId = pair.name.trim();
            if (!profileId) return;
            const loginResult = await tryLogin(pair, profileId, bulkCatalogSession);
            if (loginResult) {
              setState((s) => ({
                ...s,
                results: [...s.results, { kind: "login", ...loginResult }],
              }));
            } else {
              setState((s) => ({
                ...s,
                results: [
                  ...s.results,
                  {
                    kind: "login",
                    ok: false,
                    name: pair.name,
                    profileId,
                    reason:
                      "Missing creds in Notes. Use: email|password|recovery|totp",
                  },
                ],
              }));
            }
          }),
        );
        try {
          await Promise.all(tasks);
        } catch (err) {
          setState((s) => ({
            ...s,
            errorMessage: err instanceof Error ? err.message : "Unknown error",
          }));
        } finally {
          runRef.current = null;
          if (refs.cancelledByUser) {
            setState((s) => ({
              ...s,
              status: "cancelled",
              pauseRemainingMs: 0,
              pauseReason: null,
            }));
          } else if (refs.authStopped) {
            setState((s) => ({
              ...s,
              status: "failed",
              pauseRemainingMs: 0,
              pauseReason: null,
              errorMessage:
                s.errorMessage ??
                "Authentication failed; check your Dolphin token.",
            }));
          } else {
            setState((s) => ({
              ...s,
              status: "done",
              pauseRemainingMs: 0,
              pauseReason: null,
            }));
          }
        }
        return;
      }

      const tasks = pairs.map((pair) =>
        limit(async () => {
          const createResult = await processOne(pair);
          setState((s) => ({
            ...s,
            results: [...s.results, { kind: "create", ...createResult }],
          }));
          if (createResult.ok && !signal.aborted) {
            const loginResult = await loginLimit(async () => {
              const loginRes = await tryLogin(
                pair,
                createResult.profileId,
                bulkCatalogSession,
              );
              // Warm-up is now embedded inside the login route (same browser session).
              return loginRes;
            });
            if (loginResult) {
              setState((s) => ({
                ...s,
                results: [...s.results, { kind: "login", ...loginResult }],
              }));
            }
          }
          return createResult;
        }),
      );

      try {
        await Promise.all(tasks);
      } catch (err) {
        setState((s) => ({
          ...s,
          errorMessage: err instanceof Error ? err.message : "Unknown error",
        }));
      } finally {
        runRef.current = null;
        if (refs.cancelledByUser) {
          setState((s) => ({
            ...s,
            status: "cancelled",
            pauseRemainingMs: 0,
            pauseReason: null,
          }));
        } else if (refs.authStopped) {
          setState((s) => ({
            ...s,
            status: "failed",
            pauseRemainingMs: 0,
            pauseReason: null,
            errorMessage:
              s.errorMessage ?? "Authentication failed — bulk run stopped.",
          }));
        } else {
          setState((s) => ({
            ...s,
            status: "done",
            pauseRemainingMs: 0,
            pauseReason: null,
          }));
        }
      }
    },
    [],
  );

  const runBulkLogin = useCallback(
    async (
      pairs: ProfilePair[],
      form: BulkCreateFormValues,
      opts?: { studentProfileId?: string },
    ) => {
      if (pairs.length === 0) return;
      if (runRef.current) return;

      const profileId =
        opts?.studentProfileId?.trim() || pairs[0]?.name.trim() || "";
      if (!profileId) return;

      const ac = new AbortController();
      const refs: RunRefs = {
        ac,
        cancelledByUser: false,
        authStopped: false,
        pausePromise: null,
      };
      runRef.current = refs;
      const signal = ac.signal;

      setState({
        ...INITIAL_STATE,
        status: "running",
        totalCount: 1,
        pauseReason: "Logging into Preply…",
      });

      let bulkCatalogSession: CoherentPreplyTabSession;
      let tutorPublicUrl = "";
      try {
        const listRes = await authFetch("/api/dolphin/list-tutor-profiles", {
          signal,
        });
        const listJson = (await listRes.json().catch(() => null)) as
          | { ok: true; tutors: BulkTutorQueueEntry[] }
          | { ok: false; reason: string }
          | null;

        if (!listRes.ok || !listJson?.ok || listJson.tutors.length === 0) {
          bulkCatalogSession = pickRandomCoherentPreplyTabSession(
            "en",
            PREPLY_RANDOM_TUTOR_TABS_PER_PROFILE,
          );
        } else {
          const rotation = takeNextBulkTutor(listJson.tutors, {
            preferredProfileId: form.selectedTutorProfileId.trim() || null,
          });
          if (rotation) {
            tutorPublicUrl = rotation.picked.tutorPublicUrl.trim();
            const campaignTutorPreplyId =
              tutorPublicUrl.match(/\/tutor\/(\d{5,12})/i)?.[1] ?? "";
            bulkCatalogSession = campaignTutorPreplyId
              ? coherentPreplyTabSessionForTutorId("en", campaignTutorPreplyId)
              : pickRandomCoherentPreplyTabSession(
                  "en",
                  PREPLY_RANDOM_TUTOR_TABS_PER_PROFILE,
                );
          } else {
            bulkCatalogSession = pickRandomCoherentPreplyTabSession(
              "en",
              PREPLY_RANDOM_TUTOR_TABS_PER_PROFILE,
            );
          }
        }
      } catch {
        bulkCatalogSession = pickRandomCoherentPreplyTabSession(
          "en",
          PREPLY_RANDOM_TUTOR_TABS_PER_PROFILE,
        );
      }

      const pair = pairs[0];
      const creds = parseProfileLoginCreds(pair.notes);
      if (!creds) {
        runRef.current = null;
        setState({
          ...INITIAL_STATE,
          status: "failed",
          totalCount: 1,
          errorMessage:
            "Missing creds in Notes. Use: email|password|recovery|totp",
        });
        return;
      }

      const coherent = bulkCatalogSession;
      const { preplyDisplayName, ...loginFields } = creds;
      const catalogUrl = coherent.catalogSearchUrl?.trim();
      const combinedAfterPreplyUrls = catalogUrl ? [catalogUrl] : [];

      try {
        const res = await fetch("/api/dolphin/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            profileId,
            ...loginFields,
            mailProvider: form.notesMailProvider,
            ...(pair.notes?.trim()
              ? { mailReaderLine: pair.notes.trim() }
              : {}),
            preplyRefLink: pair.preplyRefLink,
            preplyTutorPublicProfileUrl: tutorPublicUrl || undefined,
            ...(preplyDisplayName ? { preplyDisplayName } : {}),
            ...(combinedAfterPreplyUrls.length > 0
              ? { afterPreplyUrls: combinedAfterPreplyUrls }
              : {}),
            ...(readCachedDolphinWsEndpoint(profileId)
              ? { knownWsEndpoint: readCachedDolphinWsEndpoint(profileId) }
              : {}),
            ...(form.cardNumber?.trim() ? { cardNumber: form.cardNumber.trim() } : {}),
            ...(form.cardExpiryDate?.trim()
              ? { cardExpiryDate: form.cardExpiryDate.trim() }
              : {}),
            ...(form.cardCvv?.trim() ? { cardCvv: form.cardCvv.trim() } : {}),
          }),
          signal,
        });
        const data = (await res.json()) as
          | { ok: true; profileId: string; email: string; wsEndpoint?: string }
          | { ok: false; profileId: string; reason: string };
        if (data.ok) {
          if (data.wsEndpoint) {
            writeCachedDolphinWsEndpoint(profileId, data.wsEndpoint);
          }
          setState({
            ...INITIAL_STATE,
            status: "done",
            totalCount: 1,
            results: [
              {
                kind: "login",
                ok: true,
                name: pair.name,
                profileId,
                email: data.email,
              },
            ],
          });
        } else {
          setState({
            ...INITIAL_STATE,
            status: "failed",
            totalCount: 1,
            errorMessage: data.reason,
            results: [
              {
                kind: "login",
                ok: false,
                name: pair.name,
                profileId,
                reason: data.reason,
              },
            ],
          });
        }
      } catch (err) {
        if (!signal.aborted) {
          setState({
            ...INITIAL_STATE,
            status: "failed",
            totalCount: 1,
            errorMessage:
              err instanceof Error ? err.message : "Login network error",
          });
        }
      } finally {
        runRef.current = null;
      }
    },
    [],
  );

  useEffect(() => {
    return () => {
      const refs = runRef.current;
      if (refs) {
        refs.cancelledByUser = true;
        refs.ac.abort();
        runRef.current = null;
      }
    };
  }, []);

  const value = useMemo(
    () => ({
      state,
      runBulkCreate,
      runBulkLogin,
      cancelRun,
      resetResults,
    }),
    [state, runBulkCreate, runBulkLogin, cancelRun, resetResults],
  );

  return (
    <DolphinContext.Provider value={value}>{children}</DolphinContext.Provider>
  );
}
