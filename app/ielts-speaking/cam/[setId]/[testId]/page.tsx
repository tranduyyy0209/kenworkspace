"use client";

import Link from "next/link";
import { notFound, useParams, useSearchParams } from "next/navigation";
import { ChevronLeft, Mic, Maximize2, Minimize2 } from "lucide-react";
import { IeltsPracticePageShell } from "@/components/ielts/IeltsPracticePageShell";
import { SpeakingCamTestView } from "@/components/ielts-speaking/speaking-cam-test-view";
import { getSpeakingCamTest } from "@/lib/speaking-cam-data";
import { getSpeakingCamContent } from "@/lib/speaking-cam-content";
import { useI18n } from "@/components/i18n-provider";
import { useCallback, useMemo, useState } from "react";

export default function SpeakingCamTestPage() {
  const { t } = useI18n();
  const params = useParams<{ setId: string; testId: string }>();
  const searchParams = useSearchParams();
  const setId = params.setId ?? "";
  const testId = params.testId ?? "";
  const initialPart = (() => {
    const part = searchParams.get("part");
    return part === "1" || part === "2" || part === "3" ? part : undefined;
  })();
  const data = useMemo(() => getSpeakingCamTest(setId, testId), [setId, testId]);
  const content = useMemo(() => getSpeakingCamContent(setId, testId), [setId, testId]);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const topicName = data
    ? `${data.set.examLabel} – ${data.label}`
    : "";

  const toggleFullscreen = useCallback(() => {
    if (typeof document === "undefined") return;
    const doc = document as Document & {
      webkitFullscreenElement?: Element;
      webkitExitFullscreen?: () => Promise<void>;
    };
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
      if (el.requestFullscreen) void el.requestFullscreen();
      else if (el.webkitRequestFullscreen) void el.webkitRequestFullscreen();
      setIsFullscreen(true);
    } else {
      if (doc.exitFullscreen) void doc.exitFullscreen();
      else if (doc.webkitExitFullscreen) void doc.webkitExitFullscreen();
      setIsFullscreen(false);
    }
  }, []);

  if (!data) notFound();

  return (
    <IeltsPracticePageShell>
      <nav className="flex items-center justify-between rounded-b-lg border-b border-zinc-200 bg-zinc-100 px-5 py-3 text-sm text-zinc-700 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded bg-zinc-700 text-zinc-100 dark:bg-zinc-600">
            <Mic className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <p className="font-semibold uppercase tracking-wide text-zinc-900 dark:text-zinc-100">
              {t("ieltsSpeakingTest")}
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">{topicName}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
            aria-label={t("ariaToggleFullscreen")}
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
          <Link
            href="/ielts/speaking"
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-200 px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-300 dark:bg-zinc-700 dark:text-zinc-100"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>{t("testList")}</span>
          </Link>
        </div>
      </nav>

      {content ? (
        <div className="px-5 pb-6">
          <SpeakingCamTestView
            setId={setId}
            testId={testId}
            content={content}
            topicName={topicName}
            examLabel={data.set.examLabel}
            testLabel={data.label}
            initialPart={initialPart}
          />
        </div>
      ) : (
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-zinc-600 dark:text-zinc-400">{t("speakingCamNoContent")}</p>
        </div>
      )}
    </IeltsPracticePageShell>
  );
}
