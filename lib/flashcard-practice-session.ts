import type { Flashcard } from "@/lib/flashcard-storage";
import {
  getSentenceFeedback,
  isCardUsedToday,
  wasRecallCorrectToday,
} from "@/lib/flashcard-study-local";

export type FlashcardWithSet = Flashcard & { setName: string };

export type PracticeFilterId =
  | "all"
  | "active"
  | "recent"
  | "weak"
  | "ielts"
  | "news"
  | "workplace"
  | "relationships"
  | "daily";

export const PRACTICE_FILTERS: {
  id: PracticeFilterId;
  labelEn: string;
  labelVi: string;
}[] = [
  { id: "all", labelEn: "All", labelVi: "Tất cả" },
  { id: "active", labelEn: "Active", labelVi: "Đang học" },
  { id: "recent", labelEn: "Recent", labelVi: "Mới thêm" },
  { id: "weak", labelEn: "Weak", labelVi: "Cần ôn" },
  { id: "ielts", labelEn: "IELTS", labelVi: "IELTS" },
  { id: "news", labelEn: "News", labelVi: "Tin tức" },
  { id: "workplace", labelEn: "Work", labelVi: "Công việc" },
  { id: "relationships", labelEn: "Relationships", labelVi: "Quan hệ" },
  { id: "daily", labelEn: "Daily", labelVi: "Hàng ngày" },
];

const RECENT_MS = 14 * 24 * 60 * 60 * 1000;
const SESSION_CAP = 24;

function matchesTheme(setName: string, filter: PracticeFilterId): boolean {
  const n = setName.toLowerCase();
  switch (filter) {
    case "ielts":
      return /ielts|writing task|task 1|academic/i.test(n);
    case "news":
      return /news|world|geopolit|politic|war/i.test(n);
    case "workplace":
      return /workplace|work|office|career/i.test(n);
    case "relationships":
      return /relationship|dating|family|friend/i.test(n);
    case "daily":
      return /daily|routine|travel|places|errand/i.test(n);
    default:
      return true;
  }
}

function isRecentCard(card: Flashcard): boolean {
  const t = Date.parse(card.createdAt);
  if (Number.isNaN(t)) return false;
  return Date.now() - t <= RECENT_MS;
}

function isWeakCard(card: Flashcard): boolean {
  const fb = getSentenceFeedback(card.id);
  if (fb?.status === "wrong" || fb?.status === "minor") return true;
  if (card.isActive && !isCardUsedToday(card.id)) return true;
  if (card.isActive && !wasRecallCorrectToday(card.id)) return true;
  return false;
}

function priorityScore(card: FlashcardWithSet): number {
  let score = 0;
  if (card.isActive) score += 40;
  if (!isCardUsedToday(card.id)) score += 30;
  if (isWeakCard(card)) score += 25;
  if (isRecentCard(card)) score += 15;
  return score;
}

export function filterPracticeCards(
  cards: FlashcardWithSet[],
  filter: PracticeFilterId,
): FlashcardWithSet[] {
  let list = cards;
  if (filter === "active") {
    list = list.filter((c) => c.isActive);
  } else if (filter === "recent") {
    list = list.filter((c) => isRecentCard(c));
  } else if (filter === "weak") {
    list = list.filter((c) => isWeakCard(c));
  } else if (
    filter === "ielts" ||
    filter === "news" ||
    filter === "workplace" ||
    filter === "relationships" ||
    filter === "daily"
  ) {
    list = list.filter((c) => matchesTheme(c.setName, filter));
  }
  return list;
}

/** Build a practice session: prioritize due/weak/recent, then shuffle within tiers. */
export function buildPracticeSession(
  cards: FlashcardWithSet[],
  filter: PracticeFilterId,
): FlashcardWithSet[] {
  const filtered = filterPracticeCards(cards, filter);
  if (filtered.length === 0) return [];

  const sorted = [...filtered].sort((a, b) => priorityScore(b) - priorityScore(a));
  const session = sorted.slice(0, SESSION_CAP);
  for (let i = session.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [session[i], session[j]] = [session[j]!, session[i]!];
  }
  return session;
}

export function practiceFilterHint(
  filter: PracticeFilterId,
  total: number,
  sessionSize: number,
): string {
  if (total === 0) return "No words match this filter.";
  if (sessionSize < total) {
    return `${sessionSize} of ${total} words in this round (prioritizing active & due).`;
  }
  return `${total} word${total === 1 ? "" : "s"} ready.`;
}
