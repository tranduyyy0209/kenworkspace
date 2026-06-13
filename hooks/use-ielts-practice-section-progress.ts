"use client";

import { useCallback, useEffect, useState } from "react";
import type { IeltsExamKind } from "@/lib/ielts-exam-local-draft";
import {
  buildCompletedByTestFromSectionKeys,
  mergeCompletedByTestMaps,
  readLocalPracticeSectionKeys,
  rowsToCompletedByTest,
} from "@/lib/ielts-practice-section-progress";
import { getListeningProgressList } from "@/lib/listening-progress";
import { getReadingProgressList } from "@/lib/reading-progress";

export function useIeltsPracticeSectionProgress(kind: IeltsExamKind) {
  const [completedByTest, setCompletedByTest] = useState<
    Map<string, Set<string>>
  >(() =>
    buildCompletedByTestFromSectionKeys(readLocalPracticeSectionKeys(kind)),
  );

  const refresh = useCallback(async () => {
    const localMap = buildCompletedByTestFromSectionKeys(
      readLocalPracticeSectionKeys(kind),
    );
    try {
      const rows =
        kind === "reading"
          ? await getReadingProgressList()
          : await getListeningProgressList();
      const remoteMap = rowsToCompletedByTest(rows);
      setCompletedByTest(mergeCompletedByTestMaps(remoteMap, localMap));
    } catch {
      setCompletedByTest(localMap);
    }
  }, [kind]);

  useEffect(() => {
    void refresh();

    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const onPageShow = () => void refresh();

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("focus", onPageShow);

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("focus", onPageShow);
    };
  }, [refresh]);

  return completedByTest;
}
