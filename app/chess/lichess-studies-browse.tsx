"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, BookMarked, ChevronRight, Loader2 } from "lucide-react";

import { ChessListPage } from "@/components/chess/chess-list-page";
import { ChessStudiesInner } from "@/components/chess/chess-studies-inner";
import {
  CHESS_SECTION_LABEL_CLS,
  CHESS_TRAINING_CARD_CLS,
  CHESS_TRAINING_ROW_CHEVRON_CLS,
  CHESS_TRAINING_ROW_CLS,
  CHESS_TRAINING_ROW_ICON_CLS,
} from "@/components/chess/chess-theme";
import { useChessI18n } from "@/hooks/use-chess-i18n";
import { fetchStudyCatalog, saveStudyMeta } from "@/lib/chess/lichess-studies/client";
import type { StudyCatalogSection } from "@/lib/chess/lichess-studies/types";
import type { ChessTranslationKey } from "@/lib/chess/chess-i18n";

function catalogSectionLabel(
  ct: (key: ChessTranslationKey) => string,
  sectionId: string,
): string {
  const keys: Record<string, ChessTranslationKey> = {
    pieces: "chessCatalogPieces",
    strategy: "chessCatalogStrategy",
    tactics: "chessCatalogTactics",
    endgame: "chessCatalogEndgame",
    openings: "chessCatalogOpenings",
    middlegame: "chessCatalogMiddlegame",
    other: "chessCatalogMore",
  };
  const key = keys[sectionId];
  return key ? ct(key) : sectionId;
}

export function LichessStudiesBrowsePage({ onBack }: { onBack?: () => void }) {
  const { ct, ctf } = useChessI18n();
  const [sections, setSections] = useState<StudyCatalogSection[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchStudyCatalog()
      .then((data) => {
        if (!cancelled) setSections(data.sections);
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : ct("chessStudiesError"));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [ct]);

  return (
    <ChessListPage>
      <ChessStudiesInner>
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 text-sm font-medium text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            {ct("chessBack")}
          </button>
        ) : (
          <Link
            href="/chess"
            className="flex items-center gap-1.5 text-sm font-medium text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            {ct("chessStudiesBackToChess")}
          </Link>
        )}

        <div>
          <div className="flex items-center gap-2">
            <BookMarked
              className="h-5 w-5 text-emerald-600 dark:text-emerald-400"
              aria-hidden
            />
            <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              {ct("chessStudiesTitle")}
            </h1>
          </div>
        </div>

        {error ? (
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        ) : null}

        {sections === null ? (
          <div className="flex flex-col items-center gap-3 py-16 text-zinc-400">
            <Loader2 className="h-8 w-8 animate-spin" />
            <p className="text-sm">{ct("chessStudiesLoading")}</p>
          </div>
        ) : (
          <div className={`${CHESS_TRAINING_CARD_CLS} space-y-8`}>
            {sections.map((section) => (
              <section key={section.id}>
                <h2 className={`mb-3 ${CHESS_SECTION_LABEL_CLS}`}>
                  {catalogSectionLabel(ct, section.id)}
                </h2>
                <div className="space-y-2">
                  {section.studies.map((study) => (
                    <Link
                      key={study.id}
                      href={`/chess/studies/${study.id}`}
                      onClick={() => saveStudyMeta(study.id, study.name, study.author)}
                      className={CHESS_TRAINING_ROW_CLS}
                    >
                      <div className={CHESS_TRAINING_ROW_ICON_CLS}>
                        <BookMarked
                          className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                          aria-hidden
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {study.name}
                        </p>
                        <p className="mt-0.5 text-xs text-zinc-500">
                          {ctf("chessStudiesByAuthor", { author: study.author })}
                        </p>
                        {study.description ? (
                          <p className="mt-1.5 text-sm leading-snug text-zinc-600 dark:text-zinc-400 line-clamp-2">
                            {study.description}
                          </p>
                        ) : null}
                        {study.tags.length > 0 ? (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {study.tags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                      <ChevronRight className={CHESS_TRAINING_ROW_CHEVRON_CLS} aria-hidden />
                    </Link>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </ChessStudiesInner>
    </ChessListPage>
  );
}
