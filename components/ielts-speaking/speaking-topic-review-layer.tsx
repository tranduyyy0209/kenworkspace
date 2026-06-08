"use client";

import { SpeakingCamReviewLayer } from "@/components/ielts-speaking/speaking-cam-review-layer";
import { TOPIC_SHARED_TEST_ID } from "@/lib/custom-speaking-topic";
import type { ReactNode } from "react";

/** Shared public review notes for a custom speaking topic folder. */
export function SpeakingTopicReviewLayer({
  topicId,
  children,
}: {
  topicId: string;
  children: ReactNode;
}) {
  return (
    <SpeakingCamReviewLayer
      setId={topicId}
      testId={TOPIC_SHARED_TEST_ID}
      examType="speaking_topic"
    >
      {children}
    </SpeakingCamReviewLayer>
  );
}
