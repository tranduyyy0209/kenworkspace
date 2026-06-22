"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
} from "lucide-react";

import { Chess } from "chess.js";
import { ChessBoardWrapper } from "@/components/chess/ChessBoardWrapper";
import { BoardLayoutShell } from "@/components/chess/board-layout-shell";
import { ChessListPage } from "@/components/chess/chess-list-page";
import {
  CHESS_BTN_PRIMARY_CLS,
  CHESS_BTN_SECONDARY_CLS,
  CHESS_LABEL_CLS,
} from "@/components/chess/chess-theme";
import { useChessI18n } from "@/hooks/use-chess-i18n";
import { squareStylesForLastMove } from "@/components/chess/move-highlight-styles";
import {
  fetchChapterPgn,
  fetchStudyChapterNav,
  lichessStudyUrl,
  readStudyChapters,
  type ChapterNavItem,
} from "@/lib/chess/lichess-studies/client";
import { parseChapterPgn, createStudyBoard } from "@/lib/chess/lichess-studies/parse-study-pgn";
import type { ParsedStudyChapter } from "@/lib/chess/lichess-studies/types";

const PLY_STORAGE_KEY = "ken_chess_study_ply_v1";

function readSavedPly(studyId: string, chapterId: string): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(PLY_STORAGE_KEY);
    if (!raw) return 0;
    const map = JSON.parse(raw) as Record<string, number>;
    const v = map[`${studyId}/${chapterId}`];
    return typeof v === "number" && v >= 0 ? v : 0;
  } catch {
    return 0;
  }
}

function savePly(studyId: string, chapterId: string, ply: number) {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(PLY_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    map[`${studyId}/${chapterId}`] = ply;
    window.localStorage.setItem(PLY_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

function formatStudyComment(text: string, proTipPrefix: string): ReactNode[] {
  const paragraphs = text.split(/\n\n+/).filter(Boolean);
  return paragraphs.map((para, i) => {
    const lines = para.split("\n").map((line) => line.trim()).filter(Boolean);
    const isList = lines.every((l) => l.startsWith("* "));
    if (isList) {
      return (
        <ul key={i} className="mt-2 list-disc space-y-1 pl-4">
          {lines.map((line, j) => (
            <li key={j} className="text-sm leading-relaxed">
              {renderInline(line.replace(/^\*\s+/, ""), proTipPrefix)}
            </li>
          ))}
        </ul>
      );
    }
    return (
      <p key={i} className="text-sm leading-relaxed">
        {renderInline(para, proTipPrefix)}
      </p>
    );
  });
}

function renderInline(text: string, proTipPrefix: string): ReactNode {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, i) => {
    if (/^https?:\/\//.test(part)) {
      return (
        <a
          key={i}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-emerald-700 underline decoration-emerald-500/40 hover:decoration-emerald-600 dark:text-emerald-300"
        >
          {part.replace(/^https?:\/\/(www\.)?lichess\.org\//, "lichess.org/")}
        </a>
      );
    }
    if (part.startsWith("PRO TIP:")) {
      return (
        <span key={i}>
          <span className="font-semibold text-amber-700 dark:text-amber-300">{proTipPrefix}</span>
          {part.slice("PRO TIP:".length)}
        </span>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

function initialChapterNav(
  studyId: string,
  chaptersProp?: ChapterNavItem[],
): ChapterNavItem[] {
  if (chaptersProp && chaptersProp.length > 0) return chaptersProp;
  const cached = readStudyChapters(studyId);
  if (cached) return cached.chapters.map((c) => ({ id: c.id, name: c.name }));
  return [];
}

export function LichessStudyChapterViewer({
  studyId,
  chapterId,
  chapters: chaptersProp,
  onBack,
}: {
  studyId: string;
  chapterId: string;
  chapters?: ChapterNavItem[];
  onBack: () => void;
}) {
  const { ct, ctf } = useChessI18n();
  const proTipPrefix = ct("chessStudiesProTipPrefix");

  const [contentLoading, setContentLoading] = useState(true);
  const [navLoading, setNavLoading] = useState(() => initialChapterNav(studyId, chaptersProp).length === 0);
  const [error, setError] = useState<string | null>(null);
  const [chapter, setChapter] = useState<ParsedStudyChapter | null>(null);
  const [ply, setPly] = useState(0);
  const [chapters, setChapters] = useState<ChapterNavItem[]>(() =>
    initialChapterNav(studyId, chaptersProp),
  );

  // Load only this chapter's PGN — show the board as soon as it parses.
  useEffect(() => {
    let cancelled = false;
    setContentLoading(true);
    setError(null);
    setChapter(null);

    fetchChapterPgn(studyId, chapterId)
      .then((pgn) => {
        if (cancelled) return;
        const parsed = parseChapterPgn(pgn);
        const saved = readSavedPly(studyId, chapterId);
        const maxPly = Math.max(0, parsed.fens.length - 1);
        setChapter(parsed);
        setPly(Math.min(saved, maxPly));
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : ct("chessStudiesError"));
        }
      })
      .finally(() => {
        if (!cancelled) setContentLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [studyId, chapterId, ct]);

  // Sidebar nav — session cache first; full study PGN only on cache miss.
  useEffect(() => {
    if (chapters.length > 0) {
      setNavLoading(false);
      return;
    }
    let cancelled = false;
    setNavLoading(true);
    fetchStudyChapterNav(studyId)
      .then((nav) => {
        if (!cancelled) setChapters(nav);
      })
      .catch(() => {
        // Nav is optional — chapter content still works.
      })
      .finally(() => {
        if (!cancelled) setNavLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [studyId, chapters.length]);

  useEffect(() => {
    if (chapter) savePly(studyId, chapterId, ply);
  }, [studyId, chapterId, ply, chapter]);

  const fen = chapter?.fens[ply] ?? chapter?.initialFen ?? "";
  const comment = chapter ? chapter.commentsByFen.get(fen) ?? "" : "";
  const maxPly = chapter ? chapter.fens.length - 1 : 0;

  const lastMoveSquares = useMemo(() => {
    if (!chapter || ply < 1) return {};
    const san = chapter.mainlineSans[ply - 1];
    if (!san) return {};
    try {
      const board = createStudyBoard(chapter.fens[ply - 1]);
      const m = board.move(san, { strict: false });
      if (!m) return {};
      return squareStylesForLastMove(m.from, m.to, "user");
    } catch {
      return {};
    }
  }, [chapter, ply]);

  const chapterIndex = chapters.findIndex((c) => c.id === chapterId);
  const prevChapter = chapterIndex > 0 ? chapters[chapterIndex - 1] : null;
  const nextChapter =
    chapterIndex >= 0 && chapterIndex < chapters.length - 1
      ? chapters[chapterIndex + 1]
      : null;

  const goPrev = useCallback(() => setPly((p) => Math.max(0, p - 1)), []);
  const goNext = useCallback(
    () => setPly((p) => Math.min(maxPly, p + 1)),
    [maxPly],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowLeft") goPrev();
      if (e.key === "ArrowRight") goNext();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goPrev, goNext]);

  if (error) {
    return (
      <ChessListPage>
        <div className="mx-auto max-w-lg py-8 text-center">
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          <button
            type="button"
            onClick={onBack}
            className="mt-4 text-sm font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
          >
            ← {ct("chessBack")}
          </button>
        </div>
      </ChessListPage>
    );
  }

  const studyTitle = chapter?.summary.studyName ?? "";
  const chapterTitle = chapter?.summary.name ?? ct("chessStudiesLoadingChapter");

  const chapterNavPanel = (
    <div className="flex h-full flex-col gap-2 p-4">
      <p className={CHESS_LABEL_CLS}>{ct("chessStudiesChapters")}</p>
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
        {navLoading && chapters.length === 0 ? (
          <div className="flex items-center gap-2 py-4 text-xs text-zinc-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {ct("chessStudiesLoadingChapters")}
          </div>
        ) : (
          chapters.map((ch) => {
            const active = ch.id === chapterId;
            return (
              <Link
                key={ch.id}
                href={`/chess/studies/${studyId}/${ch.id}`}
                className={`block rounded-lg px-2.5 py-2 text-left text-xs leading-snug transition ${
                  active
                    ? "bg-emerald-100 font-semibold text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
                    : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                }`}
              >
                {ch.name}
              </Link>
            );
          })
        )}
      </div>
      <div className="flex gap-2 border-t border-zinc-200 pt-2 dark:border-zinc-700">
        {prevChapter ? (
          <Link
            href={`/chess/studies/${studyId}/${prevChapter.id}`}
            className={`flex-1 text-center text-[10px] font-medium ${CHESS_BTN_SECONDARY_CLS} py-1.5`}
          >
            ← {ct("chessStudiesPrev")}
          </Link>
        ) : (
          <span className="flex-1" />
        )}
        {nextChapter ? (
          <Link
            href={`/chess/studies/${studyId}/${nextChapter.id}`}
            className={`flex-1 text-center text-[10px] font-medium ${CHESS_BTN_SECONDARY_CLS} py-1.5`}
          >
            {ct("chessStudiesNext")} →
          </Link>
        ) : null}
      </div>
    </div>
  );

  const lessonPanel = (
    <div className="flex h-full flex-col p-4">
      <p className={CHESS_LABEL_CLS}>{ct("chessStudiesLesson")}</p>
      <div className="mt-2 min-h-0 flex-1 overflow-y-auto text-zinc-700 dark:text-zinc-300">
        {contentLoading ? (
          <div className="flex items-center gap-2 py-4 text-xs text-zinc-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {ct("chessStudiesLoadingChapter")}
          </div>
        ) : comment ? (
          <div className="space-y-2">{formatStudyComment(comment, proTipPrefix)}</div>
        ) : (
          <p className="text-sm italic text-zinc-400">
            {ply === 0 ? ct("chessStudiesPressNext") : ct("chessStudiesNoComment")}
          </p>
        )}
        {chapter && chapter.variationSnippets.length > 0 && ply === maxPly ? (
          <details className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50/80 p-2 dark:border-zinc-700 dark:bg-zinc-900/50">
            <summary className="cursor-pointer text-xs font-semibold text-zinc-600 dark:text-zinc-400">
              {ctf("chessStudiesSideVariations", {
                count: chapter.variationSnippets.length,
              })}
            </summary>
            <ul className="mt-2 space-y-2 text-[11px] leading-relaxed text-zinc-500">
              {chapter.variationSnippets.map((v, i) => (
                <li key={i} className="rounded bg-white/80 px-2 py-1 dark:bg-zinc-950/60">
                  {v.length > 180 ? `${v.slice(0, 180)}…` : v}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-700">
        <button
          type="button"
          onClick={goPrev}
          disabled={ply <= 0 || contentLoading}
          className={`h-9 flex-1 ${CHESS_BTN_SECONDARY_CLS}`}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
          {ct("chessStudiesPrev")}
        </button>
        <span className="shrink-0 text-xs tabular-nums text-zinc-500">
          {contentLoading ? "—" : `${ply}/${maxPly}`}
        </span>
        <button
          type="button"
          onClick={goNext}
          disabled={ply >= maxPly || contentLoading}
          className={`h-9 flex-1 ${CHESS_BTN_PRIMARY_CLS}`}
        >
          {ct("chessStudiesNext")}
          <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <div className="shrink-0 border-b border-zinc-200 bg-white px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-900 sm:px-6">
        <div className="mx-auto flex items-center gap-3" style={{ maxWidth: 1200 }}>
          <button
            type="button"
            onClick={onBack}
            className="flex shrink-0 items-center gap-1 text-sm font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">{ct("chessStudiesNavBack")}</span>
          </button>
          <div className="min-w-0 flex-1">
            {studyTitle ? (
              <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{studyTitle}</p>
            ) : null}
            <h1 className="truncate text-sm font-bold text-zinc-900 dark:text-zinc-50 sm:text-base">
              {chapterTitle}
            </h1>
          </div>
          <a
            href={lichessStudyUrl(studyId, chapterId)}
            target="_blank"
            rel="noopener noreferrer"
            className={`shrink-0 gap-1 px-2.5 py-1.5 text-xs ${CHESS_BTN_SECONDARY_CLS}`}
          >
            {ct("chessStudiesOpenLichess")}
            <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden p-2 sm:p-4">
        <BoardLayoutShell
          leftLabel={ct("chessStudiesChapters")}
          rightLabel={ct("chessStudiesLesson")}
          left={chapterNavPanel}
          right={lessonPanel}
        >
          {(boardEdge) => (
            <div className="flex h-full flex-col items-center justify-center gap-2">
              {contentLoading ? (
                <div className="flex flex-col items-center gap-3 text-zinc-400">
                  <Loader2 className="h-8 w-8 animate-spin" />
                  <p className="text-sm">{ct("chessStudiesLoadingChapter")}</p>
                </div>
              ) : (
                <>
                  <ChessBoardWrapper
                    useViewportSizeFallback={false}
                    forcedBoardWidth={boardEdge > 0 ? boardEdge : undefined}
                    fixedEdgeNotation={false}
                    className="overflow-hidden"
                    options={{
                      position: fen,
                      allowDragging: false,
                      squareStyles: lastMoveSquares,
                    }}
                  />
                  {chapter && chapter.mainlineSans.length > 0 ? (
                    <div className="max-w-full overflow-x-auto px-1">
                      <div className="flex flex-wrap justify-center gap-1 text-[11px]">
                        {chapter.mainlineSans.map((san, i) => {
                          const movePly = i + 1;
                          const active = ply === movePly;
                          return (
                            <button
                              key={`${san}-${i}`}
                              type="button"
                              onClick={() => setPly(movePly)}
                              className={`rounded px-1.5 py-0.5 font-mono tabular-nums ${
                                active
                                  ? "bg-emerald-600 text-white"
                                  : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300"
                              }`}
                            >
                              {i % 2 === 0 ? `${Math.floor(i / 2) + 1}.` : ""}
                              {san}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          )}
        </BoardLayoutShell>
      </div>
    </div>
  );
}
