"use client";

import { Suspense, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Globe } from "lucide-react";
import { EngooDailyNewsHomeInner, HomeSkeleton } from "@/components/engoo/engoo-daily-news-home";
import { HBRDailyNewsPanel } from "@/components/engoo/hbr-daily-news-panel";
import type { GuardianListItem } from "@/lib/guardian-content-types";
import type { EngooListApiResponse } from "@/lib/engoo-types";
import type { RssItem } from "@/app/api/rss/route";

type DailyNewsHubProps = {
  guardianSportInitial?: GuardianListItem[] | null;
  engooInitial?: EngooListApiResponse | null;
  hbrInitial?: RssItem[] | null;
};

function SmartReaderInputPanel() {
  const router = useRouter();
  const [urlInput, setUrlInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleGo = () => {
    const raw = urlInput.trim();
    if (!raw) return;
    let url = raw;
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    try {
      new URL(url);
    } catch {
      setError("Please enter a valid URL.");
      inputRef.current?.focus();
      return;
    }
    setError(null);
    router.push(`/news/read?url=${encodeURIComponent(url)}&returnTo=/news?src=reader`);
  };

  return (
    <div className="mx-auto max-w-6xl px-1 pt-4 sm:px-0 sm:pt-6">
      <header className="mb-6 overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-md shadow-zinc-200/40 ring-1 ring-black/[0.03] dark:border-zinc-800 dark:bg-zinc-900/90 dark:shadow-none dark:ring-white/[0.04]">
        <div className="flex flex-col gap-4 px-4 py-5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/news"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </Link>
            <div className="border-l-4 border-l-sky-500 pl-3 dark:border-l-sky-400">
              <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl dark:text-zinc-50">
                Smart Reader
              </h1>
            </div>
          </div>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Paste any article URL to read with highlight, search, translate, and vocab note.
          </p>
          <form
            onSubmit={(e) => { e.preventDefault(); handleGo(); }}
            className="flex gap-2"
          >
            <label className="flex flex-1 items-center gap-2 rounded-xl border border-zinc-200/90 bg-zinc-50/90 px-3 py-2.5 shadow-inner shadow-zinc-200/20 focus-within:border-sky-400 focus-within:ring-2 focus-within:ring-sky-200/40 dark:border-zinc-600 dark:bg-zinc-950/50 dark:focus-within:border-sky-600">
              <Globe className="h-4 w-4 shrink-0 text-zinc-400 dark:text-zinc-500" aria-hidden />
              <input
                ref={inputRef}
                type="url"
                inputMode="url"
                autoFocus
                placeholder="https://www.bbc.com/news/..."
                value={urlInput}
                onChange={(e) => { setUrlInput(e.target.value); setError(null); }}
                onKeyDown={(e) => { if (e.key === "Enter") handleGo(); }}
                className="min-w-0 flex-1 bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </label>
            <button
              type="submit"
              disabled={!urlInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-sky-500 dark:hover:bg-sky-600"
            >
              <ExternalLink className="h-4 w-4 shrink-0" />
              Read
            </button>
          </form>
          {error ? (
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          ) : null}
        </div>
      </header>
    </div>
  );
}

function DailyNewsHubInner({
  guardianSportInitial,
  engooInitial,
  hbrInitial,
}: DailyNewsHubProps) {
  const searchParams = useSearchParams();
  const src = searchParams.get("src");
  const isHBR = src === "hbr";
  const isReader = src === "reader";

  return (
    <div className="w-full">
      {isHBR ? (
        <HBRDailyNewsPanel initialItems={hbrInitial} />
      ) : isReader ? (
        <SmartReaderInputPanel />
      ) : (
        <EngooDailyNewsHomeInner
          initialData={engooInitial}
          initialSportItems={guardianSportInitial}
        />
      )}
    </div>
  );
}

export function DailyNewsHub(props: DailyNewsHubProps) {
  return (
    <Suspense fallback={<HomeSkeleton layout="featured" />}>
      <DailyNewsHubInner {...props} />
    </Suspense>
  );
}
