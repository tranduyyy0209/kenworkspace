"use client";

import { parseExplanation } from "@/lib/ielts-explanation/parse-explanation";
import { ExplanationCard } from "./ExplanationCard";

const SAMPLE_RAW =
  "Excerpt/Passage Explanation:\nThe passage tells us that Georgia O'Keeffe did not follow changing art styles. Instead, she kept her own ideas and style in her paintings.\nAnswer Explanation:\nThe answer is FALSE. This means that Georgia O'Keeffe's style did not change much because of new trends or fashions in art.\nReason For Correctness:\nThe correct answer is FALSE because the passage says Georgia O'Keeffe 'remained independent from shifting art trends' and her work 'stayed true to her own vision.' This means she did not change her style based on what was popular in art at the time.";

/** Static preview for design/dev — no API call. */
export function ExplanationSamplePreview() {
  const parsed = parseExplanation(SAMPLE_RAW, 9);

  return (
    <div className="mx-auto max-w-xl p-4">
      <ExplanationCard
        data={parsed}
        fallbackAnswer="FALSE"
        reviewedKey="ielts-explanation-sample:q9"
        onJumpToEvidence={(quotes) => {
          console.log("Jump to evidence:", quotes);
        }}
      />
    </div>
  );
}

export { SAMPLE_RAW as EXPLANATION_SAMPLE_RAW };
