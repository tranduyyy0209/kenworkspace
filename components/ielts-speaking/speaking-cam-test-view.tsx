"use client";

import { useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { SpeakingExamRunner } from "@/components/ielts-speaking/exam-runner";
import type { SpeakingPartContent } from "@/lib/speaking-cam-content";
import { camExamFromContent } from "@/lib/speaking-cam-questions";

const TEST_LIST = "/ielts/speaking";

/** The page itself was loaded from the server (link in a new tab, reload), not from a list in the app. */
function loadedDirectly(): boolean {
  const nav = performance.getEntriesByType("navigation")[0];
  return !nav || new URL(nav.name).pathname === window.location.pathname;
}

/** Opens straight on the exam: one part (`part`) or the whole test. */
export function SpeakingCamTestView({
  setId,
  testId,
  content,
  topicName,
  part,
}: {
  setId: string;
  testId: string;
  content: SpeakingPartContent;
  topicName: string;
  part?: "1" | "2" | "3";
}) {
  const router = useRouter();

  const exam = useMemo(() => {
    const full = camExamFromContent(setId, testId, content, topicName);
    if (!part) return full;
    return {
      part1: part === "1" ? full.part1 : [],
      part2: part === "2" ? full.part2 : [],
      part3: part === "3" ? full.part3 : [],
    };
  }, [setId, testId, content, topicName, part]);

  // Back keeps the filters and scroll of the list. It must stay an in-app
  // navigation: a full page load would drop scoring still running.
  const leave = useCallback(() => {
    if (loadedDirectly()) router.push(TEST_LIST);
    else router.back();
  }, [router]);

  return (
    <SpeakingExamRunner
      key={`${setId}-${testId}-${part ?? "full"}`}
      exam={exam}
      practiceOnly
      variant="embedded"
      onExit={leave}
    />
  );
}
