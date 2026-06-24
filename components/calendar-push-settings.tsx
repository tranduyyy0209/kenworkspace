"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, BellOff, ChevronDown, ChevronUp, Loader2, Send } from "lucide-react";
import { toast } from "react-toastify";
import { authFetch } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import {
  addPushInboxItem,
  loadPushInbox,
  markAllPushInboxRead,
  markPushInboxRead,
  unreadPushInboxCount,
  type PushInboxItem,
} from "@/lib/push-inbox";

function applicationServerKeyFromVapidBase64(
  base64String: string,
): ArrayBuffer {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const buf = new ArrayBuffer(rawData.length);
  const view = new Uint8Array(buf);
  for (let i = 0; i < rawData.length; ++i) {
    view[i] = rawData.charCodeAt(i);
  }
  return buf;
}

function isNumericIpHostname(hostname: string): boolean {
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname);
}

function formatInboxTime(at: number, locale: string): string {
  try {
    return new Date(at).toLocaleString(locale === "vi" ? "vi-VN" : "en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function CalendarPushSettings() {
  const { t, locale } = useI18n();
  const [serverConfigured, setServerConfigured] = useState<boolean | null>(
    null,
  );
  const [subscriptionCount, setSubscriptionCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [testBusy, setTestBusy] = useState(false);
  const [testVocabBusy, setTestVocabBusy] = useState(false);
  const isDev = process.env.NODE_ENV === "development";
  const [browserSubscribed, setBrowserSubscribed] = useState(false);
  const enableInFlight = useRef(false);
  const autoRecoveredRef = useRef(false);
  const [notifPermission, setNotifPermission] = useState<
    "default" | "granted" | "denied" | "unsupported"
  >("default");
  const [inbox, setInbox] = useState<PushInboxItem[]>([]);
  const [inboxOpen, setInboxOpen] = useState(true);

  const refreshInbox = useCallback(() => {
    setInbox(loadPushInbox());
  }, []);

  useEffect(() => {
    refreshInbox();
  }, [refreshInbox]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("Notification" in window)) {
      setNotifPermission("unsupported");
      return;
    }
    setNotifPermission(Notification.permission as "default" | "granted" | "denied");
    try {
      navigator.permissions
        .query({ name: "notifications" })
        .then((status) => {
          status.onchange = () => {
            setNotifPermission(
              status.state === "denied"
                ? "denied"
                : status.state === "granted"
                  ? "granted"
                  : "default",
            );
          };
        })
        .catch(() => {});
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        title?: string;
        body?: string;
        url?: string;
        at?: number;
      };
      if (data?.type !== "push-received") return;
      const next = addPushInboxItem({
        title: typeof data.title === "string" ? data.title : "Ken Workspace",
        body: typeof data.body === "string" ? data.body : "",
        url: typeof data.url === "string" ? data.url : "/calendar",
        at: typeof data.at === "number" ? data.at : Date.now(),
      });
      setInbox(next);
      setInboxOpen(true);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", onMessage);
    };
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await authFetch("/api/push/status");
      if (!res.ok) return;
      const data = (await res.json()) as {
        configured?: boolean;
        subscriptionCount?: number;
      };
      setServerConfigured(data.configured ?? false);
      setSubscriptionCount(data.subscriptionCount ?? 0);
    } catch {
      setServerConfigured(false);
    }
  }, []);

  const syncBrowserSubscription = useCallback(async () => {
    if (!("serviceWorker" in navigator)) {
      setBrowserSubscribed(false);
      return;
    }
    try {
      await navigator.serviceWorker.ready;
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const reg of regs) {
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          setBrowserSubscribed(true);
          return;
        }
      }
      setBrowserSubscribed(false);
    } catch {
      setBrowserSubscribed(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    void syncBrowserSubscription();
  }, [syncBrowserSubscription, subscriptionCount]);

  useEffect(() => {
    if (!isDev) return;
    const id = setInterval(() => {
      fetch("/api/push/dev-cron", { method: "POST" }).catch(() => {});
    }, 15_000);
    return () => clearInterval(id);
  }, [isDev]);

  const registerSw = useCallback(async () => {
    if (!("serviceWorker" in navigator)) return null;
    return navigator.serviceWorker.register("/sw.js", { scope: "/" });
  }, []);

  // Auto-recover: server dropped the subscription (404/410) but browser still has it.
  // Silently create a fresh subscription and re-register without prompting.
  const silentResubscribe = useCallback(async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
    if (Notification.permission !== "granted") return;
    try {
      const vapidRes = await fetch("/api/push/vapid-public-key");
      const vapidJson = (await vapidRes.json()) as { configured?: boolean; publicKey?: string | null };
      if (!vapidJson.configured || !vapidJson.publicKey) return;
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await reg.update();
      const old = await reg.pushManager.getSubscription();
      if (old) await old.unsubscribe().catch(() => {});
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKeyFromVapidBase64(vapidJson.publicKey),
      });
      await authFetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });
      setBrowserSubscribed(true);
      await refreshStatus();
    } catch {
      // silent — user can manually re-enable if needed
    }
  }, [refreshStatus]);

  useEffect(() => {
    if (autoRecoveredRef.current) return;
    if (serverConfigured !== true) return;
    if (subscriptionCount !== 0) return;
    if (notifPermission !== "granted") return;
    autoRecoveredRef.current = true;
    void silentResubscribe();
  }, [serverConfigured, subscriptionCount, notifPermission, silentResubscribe]);

  const recordTestInbox = useCallback(
    (title: string, body: string, url = "/calendar") => {
      const next = addPushInboxItem({
        title,
        body,
        url,
        at: Date.now(),
      });
      setInbox(next);
      setInboxOpen(true);
    },
    [],
  );

  const enablePush = async () => {
    if (enableInFlight.current) return;
    enableInFlight.current = true;
    setBusy(true);
    try {
      if (!("Notification" in window)) {
        toast.error(t("calendarPushUnsupported"), {
          containerId: "cal",
          autoClose: 8000,
        });
        return;
      }
      const perm = await Notification.requestPermission();
      setNotifPermission(perm as "default" | "granted" | "denied");
      if (perm !== "granted") {
        return;
      }
      const vapidRes = await fetch("/api/push/vapid-public-key");
      const vapidJson = (await vapidRes.json()) as {
        configured?: boolean;
        publicKey?: string | null;
      };
      if (!vapidJson.configured || !vapidJson.publicKey) {
        toast.error(t("calendarPushVapidMissing"), {
          containerId: "cal",
          autoClose: 10000,
        });
        return;
      }
      const reg = await registerSw();
      if (!reg) {
        toast.error(t("calendarPushSwFailed"), {
          containerId: "cal",
          autoClose: 8000,
        });
        return;
      }
      await reg.update();
      const existingSub = await reg.pushManager.getSubscription();
      if (existingSub) {
        const oldEndpoint = existingSub.endpoint;
        await existingSub.unsubscribe().catch(() => {});
        await authFetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: oldEndpoint }),
        }).catch(() => {});
      }
      let sub: PushSubscription;
      try {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: applicationServerKeyFromVapidBase64(
            vapidJson.publicKey,
          ),
        });
      } catch (err) {
        console.error("pushManager.subscribe error:", err);
        const host =
          typeof window !== "undefined" ? window.location.hostname : "";
        toast.warning(
          isNumericIpHostname(host)
            ? t("calendarPushUnavailableLoopback")
            : t("calendarPushUnavailableOther"),
          {
            containerId: "cal",
            autoClose: 8000,
            toastId: "push-unavailable",
          },
        );
        return;
      }
      const json = sub.toJSON();
      const save = await authFetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: json }),
      });
      if (!save.ok) {
        await sub.unsubscribe().catch(() => {});
        toast.error(t("calendarPushSaveFailed").replace("{status}", String(save.status)), {
          containerId: "cal",
          autoClose: 8000,
        });
        return;
      }
      setBrowserSubscribed(true);
      await refreshStatus();
      await syncBrowserSubscription();
      toast.success(t("calendarPushEnabledOk"), { containerId: "cal" });
    } finally {
      setBusy(false);
      enableInFlight.current = false;
    }
  };

  const disablePush = async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      const endpoint = sub?.endpoint;
      if (sub) await sub.unsubscribe().catch(() => {});
      await authFetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(endpoint ? { endpoint } : {}),
      });
      await refreshStatus();
      await syncBrowserSubscription();
    } finally {
      setBusy(false);
    }
  };

  const testVocabPush = async () => {
    setTestVocabBusy(true);
    try {
      const res = await authFetch("/api/push/test-vocab", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        sent?: number;
        failed?: number;
        usedSample?: boolean;
        error?: string;
        ieltsCount?: number;
        flashcardCount?: number;
      };
      if (res.status === 400 && data.error === "No subscription") {
        toast.info(t("calendarPushTestNoSub"), {
          containerId: "cal",
          toastId: "push-test-vocab",
        });
        return;
      }
      if (!res.ok) {
        toast.error(t("calendarPushTestFailed"), {
          containerId: "cal",
          toastId: "push-test-vocab",
        });
        return;
      }
      const sent = data.sent ?? 0;
      const failed = data.failed ?? 0;
      if (sent > 0) {
        recordTestInbox(
          t("calendarPushTestVocab"),
          data.usedSample
            ? t("calendarPushTestVocabSample")
            : t("calendarPushTestVocabOk").replace("{n}", String(sent)),
          "/flashcards",
        );
      }
      if (failed > 0) {
        toast.warning(
          t("calendarPushTestPartial")
            .replace("{sent}", String(sent))
            .replace("{failed}", String(failed)),
          { containerId: "cal", autoClose: 10000, toastId: "push-test-vocab" },
        );
      } else if (data.usedSample) {
        toast.info(t("calendarPushTestVocabSample"), {
          containerId: "cal",
          autoClose: 10000,
          toastId: "push-test-vocab",
        });
      } else {
        toast.success(t("calendarPushTestVocabOk").replace("{n}", String(sent)), {
          containerId: "cal",
          toastId: "push-test-vocab",
        });
      }
    } catch {
      toast.error(t("calendarPushTestFailed"), {
        containerId: "cal",
        toastId: "push-test-vocab",
      });
    } finally {
      setTestVocabBusy(false);
      void refreshStatus().then(() => syncBrowserSubscription());
    }
  };

  const testPush = async () => {
    setTestBusy(true);
    try {
      const res = await authFetch("/api/push/test", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        sent?: number;
        failed?: number;
        error?: string;
        lastStatusCode?: number;
        lastDetail?: string;
      };
      if (res.status === 400 && data.error === "No subscription") {
        toast.info(t("calendarPushTestNoSub"), { containerId: "cal" });
        return;
      }
      if (!res.ok) {
        toast.error(t("calendarPushTestFailed"), { containerId: "cal" });
        return;
      }
      const sent = data.sent ?? 0;
      const failed = data.failed ?? 0;
      if (sent > 0) {
        recordTestInbox(
          t("calendarPushTest"),
          t("calendarPushTestOk").replace("{n}", String(sent)),
          "/calendar",
        );
      }
      if (failed > 0) {
        const base = t("calendarPushTestPartial")
          .replace("{sent}", String(sent))
          .replace("{failed}", String(failed));
        const bits = [base];
        if (data.lastStatusCode != null) bits.push(`HTTP ${data.lastStatusCode}`);
        if (data.lastDetail) bits.push(data.lastDetail);
        toast.warning(bits.join(" — "), {
          containerId: "cal",
          autoClose: 12000,
          toastId: "push-test-result",
        });
      } else {
        toast.success(
          () => (
            <div className="text-sm">
              <div className="font-semibold">
                {t("calendarPushTestOk").replace("{n}", String(sent))}
              </div>
              <div className="mt-1.5 max-w-[min(92vw,22rem)] text-xs font-normal leading-snug opacity-95">
                {t("calendarPushTestOkHint")}
              </div>
            </div>
          ),
          { containerId: "cal", autoClose: 11000 },
        );
      }
    } catch {
      toast.error(t("calendarPushTestFailed"), { containerId: "cal" });
    } finally {
      setTestBusy(false);
      void refreshStatus().then(() => syncBrowserSubscription());
    }
  };

  const active = subscriptionCount > 0 && browserSubscribed;
  const permDenied =
    notifPermission === "denied" || notifPermission === "unsupported";
  const unread = unreadPushInboxCount(inbox);
  const bcp47 = locale === "vi" ? "vi-VN" : "en-US";

  return (
    <div
      id="calendar-push-settings"
      className="scroll-mt-24 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div className="flex items-start gap-3">
        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900/10 text-zinc-900 dark:bg-zinc-100/15 dark:text-zinc-100">
          <Bell className="h-5 w-5" aria-hidden />
          {unread > 0 ? (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {t("calendarPushTitle")}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
            {t("calendarPushInboxHint")}
          </p>

          {serverConfigured === null ? (
            <div className="mt-3 h-9 animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800" />
          ) : null}

          {serverConfigured === false ? (
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 dark:border-amber-800/60 dark:bg-amber-950/40">
              <p className="text-xs font-medium text-amber-900 dark:text-amber-200">
                {t("calendarPushServerOffTitle")}
              </p>
              <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                {t("calendarPushServerOffHint")}
              </p>
            </div>
          ) : null}

          {serverConfigured === true && permDenied ? (
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 dark:border-amber-800/60 dark:bg-amber-950/40">
              <p className="text-xs font-medium text-amber-900 dark:text-amber-200">
                {notifPermission === "unsupported"
                  ? t("calendarPushUnsupported")
                  : t("calendarPushDeniedTitle")}
              </p>
              <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                {t("calendarPushDeniedHint")}
              </p>
            </div>
          ) : null}

          {serverConfigured === true && !permDenied ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {active ? (
                <>
                  <button
                    type="button"
                    disabled={busy || testBusy || testVocabBusy}
                    onClick={() => void testPush()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    {testBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    {t("calendarPushTest")}
                  </button>
                  <button
                    type="button"
                    disabled={busy || testBusy || testVocabBusy}
                    onClick={() => void testVocabPush()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-violet-300/90 bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-900 hover:bg-violet-100 disabled:opacity-50 dark:border-violet-700 dark:bg-violet-950/50 dark:text-violet-100 dark:hover:bg-violet-900/40"
                  >
                    {testVocabBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    {t("calendarPushTestVocab")}
                  </button>
                  <button
                    type="button"
                    disabled={busy || testBusy || testVocabBusy}
                    onClick={() => void disablePush()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <BellOff className="h-3.5 w-3.5" />
                    )}
                    {t("calendarPushDisable")}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void enablePush()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Bell className="h-3.5 w-3.5" />
                  )}
                  {t("calendarPushEnable")}
                </button>
              )}
            </div>
          ) : null}

          {serverConfigured === true && active && notifPermission === "granted" ? (
            <p className="mt-2 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
              {t("calendarPushDesktopHint")}
            </p>
          ) : null}

          <div className="mt-4 border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setInboxOpen((o) => !o)}
              className="flex w-full items-center justify-between gap-2 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-200"
            >
              <span>
                {t("calendarPushInboxTitle")}
                {unread > 0 ? ` (${unread})` : ""}
              </span>
              {inboxOpen ? (
                <ChevronUp className="h-4 w-4 shrink-0 opacity-60" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 opacity-60" />
              )}
            </button>
            {inboxOpen ? (
              <div className="mt-2 max-h-52 space-y-2 overflow-y-auto">
                {inbox.length === 0 ? (
                  <p className="py-2 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    {t("calendarPushInboxEmpty")}
                  </p>
                ) : (
                  <>
                    {unread > 0 ? (
                      <button
                        type="button"
                        onClick={() => setInbox(markAllPushInboxRead())}
                        className="text-[11px] font-medium text-zinc-600 underline hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                      >
                        {t("calendarPushInboxMarkAllRead")}
                      </button>
                    ) : null}
                    {inbox.map((item) => (
                      <Link
                        key={item.id}
                        href={item.url.startsWith("/") ? item.url : "/calendar"}
                        onClick={() => setInbox(markPushInboxRead(item.id))}
                        className={`block rounded-lg border px-3 py-2 text-left transition hover:bg-zinc-50 dark:hover:bg-zinc-800/80 ${
                          item.read
                            ? "border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
                            : "border-blue-200 bg-blue-50/80 dark:border-blue-800/50 dark:bg-blue-950/30"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                            {item.title}
                          </p>
                          <span className="shrink-0 text-[10px] text-zinc-500">
                            {formatInboxTime(item.at, locale)}
                          </span>
                        </div>
                        {item.body ? (
                          <p className="mt-0.5 line-clamp-2 text-xs text-zinc-600 dark:text-zinc-400">
                            {item.body}
                          </p>
                        ) : null}
                      </Link>
                    ))}
                  </>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
