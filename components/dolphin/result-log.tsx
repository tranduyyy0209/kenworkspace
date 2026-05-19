"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useDolphin } from "@/lib/dolphin/context";
import type { CreateResult, LogEntry } from "@/lib/dolphin/types";

const AUTOSCROLL_THRESHOLD_PX = 32;

function formatLogLine(entry: LogEntry): {
  sign: string;
  toneClass: string;
  text: string;
} {
  if (entry.kind === "tutor_prep") {
    if (entry.ok) {
      return {
        sign: "★",
        toneClass: "text-amber-400",
        text: `Tutor prep · id ${entry.profileId}${
          entry.madeVisible ? " · visible" : ""
        }`,
      };
    }
    return {
      sign: "✗",
      toneClass: "text-rose-400",
      text: `Tutor prep failed · id ${entry.profileId} · ${entry.reason ?? "unknown"}`,
    };
  }
  if (entry.kind === "create") {
    const proxyStr = entry.proxy
      ? `${entry.proxy.host}:${entry.proxy.port}`
      : "—";
    if (entry.ok) {
      return {
        sign: "✓",
        toneClass: "text-emerald-400",
        text: `${entry.name} created · id: ${entry.profileId} · proxy: ${proxyStr}`,
      };
    }
    return {
      sign: "✗",
      toneClass: "text-rose-400",
      text: `${entry.name} create failed · proxy: ${proxyStr} · ${entry.reason}`,
    };
  }
  if (entry.kind === "login") {
    if (entry.ok) {
      return {
        sign: "→",
        toneClass: "text-blue-400",
        text: `${entry.name} logged in · ${entry.email}`,
      };
    }
    return {
      sign: "✗",
      toneClass: "text-rose-400",
      text: `${entry.name} login failed · ${entry.reason}`,
    };
  }
  return {
    sign: "?",
    toneClass: "text-zinc-400",
    text: "Unknown log entry",
  };
}

export function DolphinResultLog() {
  const { state } = useDolphin();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      const distanceFromBottom =
        el.scrollHeight - el.scrollTop - el.clientHeight;
      setAutoScroll(distanceFromBottom <= AUTOSCROLL_THRESHOLD_PX);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!autoScroll) return;
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [state.results.length, autoScroll]);

  const total = state.totalCount;
  const createEntries = state.results.filter((e) => e.kind === "create");
  const loginEntries = state.results.filter((e) => e.kind === "login");
  const done = createEntries.length;
  const success = createEntries.reduce((acc, r) => acc + (r.ok ? 1 : 0), 0);
  const failed = done - success;
  const loginAttempted = loginEntries.length;
  const loginSuccess = loginEntries.reduce((acc, r) => acc + (r.ok ? 1 : 0), 0);
  const hasResults = state.results.length > 0;

  const summary = useMemo(() => {
    if (!hasResults) return null;
    return `${done}/${total} created · ${success} ok · ${failed} fail${
      loginAttempted > 0 ? ` · ${loginSuccess}/${loginAttempted} logged in` : ""
    }`;
  }, [done, failed, hasResults, loginAttempted, loginSuccess, success, total]);

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-zinc-500 dark:text-zinc-400">
          {summary ?? ""}
        </div>
      </div>

      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label="Bulk create log"
        className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-300"
      >
        {hasResults ? (
          state.results.map((r, i) => {
            const { sign, toneClass, text } = formatLogLine(r);
            return (
              <div key={i} className="whitespace-pre-wrap break-words">
                <span className={`${toneClass} mr-2 select-none`}>{sign}</span>
                <span>{text}</span>
              </div>
            );
          })
        ) : (
          <div className="italic text-zinc-500">
            Log lines will appear here as profiles are created…
          </div>
        )}
      </div>

      {!autoScroll && hasResults ? (
        <div className="text-right text-[11px] text-zinc-500 dark:text-zinc-400">
          Auto-scroll paused — scroll to bottom to resume.
        </div>
      ) : null}
    </div>
  );
}
