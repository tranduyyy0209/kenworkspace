"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, ChevronRight, ExternalLink, Loader2 } from "lucide-react";

import { ChessListPage } from "@/components/chess/chess-list-page";
import { ChessStudiesInner } from "@/components/chess/chess-studies-inner";
import {
  CHESS_BTN_SECONDARY_CLS,
  CHESS_TRAINING_CARD_CLS,
  CHESS_TRAINING_ROW_CHEVRON_CLS,
  CHESS_TRAINING_ROW_CLS,
  CHESS_TRAINING_ROW_ICON_CLS,
} from "@/components/chess/chess-theme";
import { useChessI18n } from "@/hooks/use-chess-i18n";
import {
  fetchStudyChapters,
  lichessStudyUrl,
  readStudyChapters,
  readStudyMeta,
  saveStudyChapters,
} from "@/lib/chess/lichess-studies/client";
import type { StudyChapterSummary } from "@/lib/chess/lichess-studies/types";

export default function ChessStudyDetailPage() {
  const { ct } = useChessI18n();
  const params = useParams();
  const router = useRouter();
  const studyId = typeof params.studyId === "string" ? params.studyId : "";

  const cached = studyId ? readStudyChapters(studyId) : null;
  const meta = studyId ? readStudyMeta(studyId) : null;

  const [loading, setLoading] = useState(!cached);
  const [error, setError] = useState<string | null>(null);
  const [chapters, setChapters] = useState<StudyChapterSummary[]>(cached?.chapters ?? []);
  const [studyName, setStudyName] = useState(cached?.studyName ?? meta?.name ?? "");

  useEffect(() => {
    if (!studyId) return;
    const sessionHit = readStudyChapters(studyId);
    if (sessionHit) {
      setChapters(sessionHit.chapters);
      setStudyName(sessionHit.studyName);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchStudyChapters(studyId)
      .then((data) => {
        if (cancelled) return;
        setChapters(data.chapters);
        setStudyName(data.studyName);
        saveStudyChapters(studyId, data.studyName, data.chapters);
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : ct("chessStudiesError"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [studyId, ct]);

  function openChapter(chapterId: string) {
    if (studyName && chapters.length > 0) {
      saveStudyChapters(studyId, studyName, chapters);
    }
    router.push(`/chess/studies/${studyId}/${chapterId}`);
  }

  if (loading && chapters.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-zinc-400">
        <Loader2 className="h-8 w-8 animate-spin" />
        <p className="text-sm">{ct("chessStudiesLoadingChapters")}</p>
      </div>
    );
  }

  if (error && chapters.length === 0) {
    return (
      <ChessListPage>
        <ChessStudiesInner>
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          <Link
            href="/chess/studies"
            className="text-sm font-medium text-zinc-500 hover:text-zinc-800"
          >
            {ct("chessStudiesBackToStudies")}
          </Link>
        </ChessStudiesInner>
      </ChessListPage>
    );
  }

  return (
    <ChessListPage>
      <ChessStudiesInner>
        <Link
          href="/chess/studies"
          className="flex items-center gap-1.5 text-sm font-medium text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          {ct("chessStudiesNavBack")}
        </Link>

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              {studyName || ct("chessStudiesTitle")}
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              {loading ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  {ct("chessStudiesLoadingChapters")}
                </span>
              ) : (
                <>
                  {chapters.length} {ct("chessStudiesChapters")}
                </>
              )}
            </p>
          </div>
          <a
            href={lichessStudyUrl(studyId)}
            target="_blank"
            rel="noopener noreferrer"
            className={`shrink-0 gap-1 px-2.5 py-1.5 text-xs ${CHESS_BTN_SECONDARY_CLS}`}
          >
            {ct("chessStudiesOpenLichess")}
            <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        </div>

        <div className={`${CHESS_TRAINING_CARD_CLS} space-y-2`}>
          {chapters.map((ch, i) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => openChapter(ch.id)}
              className={CHESS_TRAINING_ROW_CLS}
            >
              <div
                className={`${CHESS_TRAINING_ROW_ICON_CLS} text-sm font-bold text-emerald-700 dark:text-emerald-300`}
              >
                {i + 1}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">{ch.name}</p>
                <p className="mt-0.5 text-xs text-zinc-500">
                  {ch.chapterMode === "gamebook"
                    ? ct("chessStudiesChapterInteractive")
                    : ct("chessStudiesChapterLesson")}
                </p>
              </div>
              <ChevronRight className={CHESS_TRAINING_ROW_CHEVRON_CLS} aria-hidden />
            </button>
          ))}
        </div>
      </ChessStudiesInner>
    </ChessListPage>
  );
}
