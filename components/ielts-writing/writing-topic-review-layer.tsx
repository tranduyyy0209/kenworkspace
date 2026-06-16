"use client";

import { SpeakingCamReviewLayer } from "@/components/ielts-speaking/speaking-cam-review-layer";
import { WRITING_TOPIC_SHARED_TEST_ID } from "@/lib/custom-writing-topic";
import type { ReactNode } from "react";

/** Shared public review notes for a custom writing topic folder. */
export function WritingTopicReviewLayer({
  topicId,
  children,
}: {
  topicId: string;
  children: ReactNode;
}) {
  return (
    <SpeakingCamReviewLayer
      setId={topicId}
      testId={WRITING_TOPIC_SHARED_TEST_ID}
      examType="writing_custom"
    >
      {children}
    </SpeakingCamReviewLayer>
  );
}
