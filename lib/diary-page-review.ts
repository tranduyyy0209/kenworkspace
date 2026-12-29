import type { DiaryChatFix } from "@/lib/diary-chat/shared";

/** `text`: the page as it was when it was checked. */
export type DiaryPageReview = { id: string; text: string; fixes: DiaryChatFix[] };

const KEY = "diary-page-reviews";
const KEEP = 14;

/** The last checked pages, newest first (kept in this browser). */
export function getDiaryPageReviews(): DiaryPageReview[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? (list as DiaryPageReview[]) : [];
  } catch {
    return [];
  }
}

export function saveDiaryPageReview(review: DiaryPageReview): DiaryPageReview[] {
  const next = [review, ...getDiaryPageReviews().filter((r) => r.id !== review.id)].slice(0, KEEP);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full or blocked: shown until the page is closed */
  }
  return next;
}
