import type { Highlight } from "@/components/ielts";
import { parseHighlights } from "@/lib/ielts-exam-progress-shared";

export type IeltsSharedReviewExamType =
  | "reading"
  | "listening"
  | "writing"
  | "speaking_cam"
  | "speaking_topic"
  | "writing_custom";

export async function getSharedIeltsReviews(
  examType: IeltsSharedReviewExamType,
  setId: string,
  testId: string,
): Promise<Highlight[]> {
  try {
    const q = new URLSearchParams({ examType, setId, testId });
    const res = await fetch(`/api/ielts-shared-reviews?${q}`, {
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { highlights?: unknown };
    return parseHighlights(data.highlights);
  } catch {
    return [];
  }
}

export async function saveSharedIeltsReviews(
  examType: IeltsSharedReviewExamType,
  setId: string,
  testId: string,
  highlights: Highlight[],
): Promise<boolean> {
  try {
    const res = await fetch("/api/ielts-shared-reviews", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ examType, setId, testId, highlights }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
