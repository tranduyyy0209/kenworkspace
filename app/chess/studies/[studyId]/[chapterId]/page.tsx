"use client";

import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import { useMemo } from "react";

import { useChessI18n } from "@/hooks/use-chess-i18n";
import { readStudyChapters, toChapterNav } from "@/lib/chess/lichess-studies/client";

function StudyChapterLoading() {
  const { ct } = useChessI18n();
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-zinc-400">
      <p className="text-sm">{ct("chessStudiesLoadingChapter")}</p>
    </div>
  );
}

const LichessStudyChapterViewer = dynamic(
  () =>
    import("@/components/chess/lichess-study-chapter-viewer").then(
      (m) => m.LichessStudyChapterViewer,
    ),
  {
    ssr: false,
    loading: () => <StudyChapterLoading />,
  },
);

export default function ChessStudyChapterPage() {
  const { ct } = useChessI18n();
  const params = useParams();
  const router = useRouter();
  const studyId = typeof params.studyId === "string" ? params.studyId : "";
  const chapterId = typeof params.chapterId === "string" ? params.chapterId : "";

  const chapters = useMemo(() => {
    if (!studyId) return undefined;
    const cached = readStudyChapters(studyId);
    return cached ? toChapterNav(cached.chapters) : undefined;
  }, [studyId]);

  if (!studyId || !chapterId) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-sm text-zinc-500">
        {ct("chessStudiesInvalidUrl")}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col">
      <LichessStudyChapterViewer
      studyId={studyId}
      chapterId={chapterId}
      chapters={chapters}
      onBack={() => router.push(`/chess/studies/${studyId}`)}
    />
    </div>
  );
}
