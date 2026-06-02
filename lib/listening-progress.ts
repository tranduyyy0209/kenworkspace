import { authFetch } from "@/lib/auth-context";
import type { Highlight } from "@/components/ielts";
import {
  countCompletedParts,
  getIeltsExamHubStatus,
  ieltsExamHubBadgeClass,
  ieltsExamHubRowClass,
  parseHighlights,
  parseStoredAnswers,
  serializeAnswers,
  type IeltsExamHubStatus,
  type IeltsExamProgressEntry,
} from "@/lib/ielts-exam-progress-shared";

export { parseStoredAnswers, parseHighlights };
import {
  getChooseTwoBlocksForPart,
  getPartContent,
  type PartContentMap,
} from "@/lib/listening-part-content";
import {
  normalizeListeningAnswer,
  rawScoreToBand,
} from "@/lib/listening-utils";

export const LISTENING_PART_COUNT = 4;
export const LISTENING_QUESTIONS_PER_PART = 10;

export type ListeningProgressEntry = IeltsExamProgressEntry & {
  currentPart: 1 | 2 | 3 | 4;
};

export type { IeltsExamHubStatus as ListeningHubStatus };

export {
  getIeltsExamHubStatus as getListeningHubStatus,
  ieltsExamHubRowClass as listeningHubRowClass,
  ieltsExamHubBadgeClass as listeningHubBadgeClass,
};

type PartQuestionItem =
  | { type: "single"; qNum: number }
  | { type: "pair"; qNums: [number, number] };

export function buildPartQuestionItems(
  partContent: PartContentMap | null,
  part: 1 | 2 | 3 | 4,
): PartQuestionItem[] {
  const start = (part - 1) * LISTENING_QUESTIONS_PER_PART + 1;
  const end = part * LISTENING_QUESTIONS_PER_PART;
  const chooseTwoBlocks =
    partContent && (part === 2 || part === 3)
      ? getChooseTwoBlocksForPart(partContent, part)
      : undefined;
  const pairFirstSet = new Set(chooseTwoBlocks?.map((b) => b.qNums[0]) ?? []);
  const pairSecondSet = new Set(
    chooseTwoBlocks?.flatMap((b) =>
      b.qNums.length >= 2 ? [b.qNums[1]] : [],
    ) ?? [],
  );
  const items: PartQuestionItem[] = [];
  for (let qNum = start; qNum <= end; qNum++) {
    if (pairFirstSet.has(qNum)) {
      const block = chooseTwoBlocks?.find((b) => b.qNums[0] === qNum);
      if (block && block.qNums.length >= 2) {
        items.push({
          type: "pair",
          qNums: [block.qNums[0], block.qNums[1]] as [number, number],
        });
      } else {
        items.push({ type: "single", qNum });
      }
    } else if (!pairSecondSet.has(qNum)) {
      items.push({ type: "single", qNum });
    }
  }
  return items;
}

export function isListeningPartComplete(
  answers: Record<number, string>,
  setId: string,
  testId: string,
  part: 1 | 2 | 3 | 4,
): boolean {
  const partContent = getPartContent(setId, testId);
  const items = buildPartQuestionItems(partContent, part);
  if (items.length === 0) {
    const start = (part - 1) * LISTENING_QUESTIONS_PER_PART + 1;
    return Array.from({ length: LISTENING_QUESTIONS_PER_PART }, (_, i) => start + i).every(
      (q) => (answers[q] ?? "").trim() !== "",
    );
  }
  return items.every((item) => {
    if (item.type === "single") {
      return (answers[item.qNum] ?? "").trim() !== "";
    }
    return item.qNums.every((n) => (answers[n] ?? "").trim() !== "");
  });
}

export function computeListeningPartsBitmask(
  answers: Record<number, string>,
  setId: string,
  testId: string,
): number {
  let mask = 0;
  for (const part of [1, 2, 3, 4] as const) {
    if (isListeningPartComplete(answers, setId, testId, part)) {
      mask |= 1 << (part - 1);
    }
  }
  return mask;
}

export function countListeningCompletedParts(mask: number): number {
  return countCompletedParts(mask, LISTENING_PART_COUNT);
}

export function computeListeningCorrectCount(
  answers: Record<number, string>,
  correctAnswers: Record<number, string | string[]>,
): number {
  return Object.keys(correctAnswers)
    .map(Number)
    .filter((qNum) => {
      const userAnswer = normalizeListeningAnswer(answers[qNum] ?? "");
      const expected = correctAnswers[qNum];
      if (expected === undefined) return false;
      if (Array.isArray(expected)) {
        return expected.some(
          (item) => normalizeListeningAnswer(String(item)) === userAnswer,
        );
      }
      return normalizeListeningAnswer(String(expected)) === userAnswer;
    }).length;
}

export function computeListeningBandFromAnswers(
  answers: Record<number, string>,
  correctAnswers: Record<number, string | string[]>,
): { correctCount: number; totalCount: number; band: number | null } {
  const totalCount = Object.keys(correctAnswers).length;
  const correctCount = computeListeningCorrectCount(answers, correctAnswers);
  return {
    correctCount,
    totalCount,
    band: rawScoreToBand(correctCount),
  };
}

export async function getListeningProgressList(): Promise<ListeningProgressEntry[]> {
  try {
    const res = await authFetch("/api/listening/progress");
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data as ListeningProgressEntry[];
  } catch {
    return [];
  }
}

export async function getListeningProgressMap(): Promise<
  Map<string, ListeningProgressEntry>
> {
  const list = await getListeningProgressList();
  const map = new Map<string, ListeningProgressEntry>();
  for (const row of list) {
    map.set(`${row.setId}:${row.testId}`, row);
  }
  return map;
}

export type UpsertListeningProgressInput = {
  setId: string;
  testId: string;
  answers: Record<number, string>;
  currentPart: 1 | 2 | 3 | 4;
  submitted?: boolean;
  correctCount?: number;
  totalCount?: number;
  band?: number | null;
  highlights?: Highlight[];
};

export async function upsertListeningProgress(
  input: UpsertListeningProgressInput,
): Promise<boolean> {
  try {
    const res = await authFetch("/api/listening/progress", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        setId: input.setId,
        testId: input.testId,
        answers: serializeAnswers(input.answers),
        currentPart: input.currentPart,
        submitted: Boolean(input.submitted),
        correctCount: input.correctCount,
        totalCount: input.totalCount,
        band: input.band,
        ...(input.highlights ? { highlights: input.highlights } : {}),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export type PublicListeningListItem = {
  username: string;
  setId: string;
  testId: string;
  partsCompleted: number;
  submittedAt: string | null;
  highlightCount: number;
  updatedAt: string;
};

export type PublicListeningDetail = {
  username: string;
  setId: string;
  testId: string;
  answers: Record<number, string>;
  currentPart: 1 | 2 | 3 | 4;
  submittedAt: string | null;
  highlights: Highlight[];
  isOwner: boolean;
};

export async function getPublicListeningList(): Promise<PublicListeningListItem[]> {
  try {
    const res = await fetch("/api/listening/public", { cache: "no-store" });
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data.filter(
      (r): r is PublicListeningListItem =>
        r != null &&
        typeof r === "object" &&
        typeof (r as PublicListeningListItem).username === "string" &&
        typeof (r as PublicListeningListItem).setId === "string" &&
        typeof (r as PublicListeningListItem).testId === "string",
    );
  } catch {
    return [];
  }
}

export async function getPublicListening(
  username: string,
  setId: string,
  testId: string,
): Promise<PublicListeningDetail | null> {
  try {
    const q = new URLSearchParams({ username, setId, testId });
    const res = await fetch(`/api/listening/public?${q}`, { cache: "no-store" });
    if (!res.ok) return null;
    const row = await res.json();
    if (!row || typeof row !== "object") return null;
    const r = row as Record<string, unknown>;
    const part = Number(r.currentPart);
    return {
      username: String(r.username ?? ""),
      setId: String(r.setId ?? ""),
      testId: String(r.testId ?? ""),
      answers: parseStoredAnswers(
        (r.answers as Record<string, string> | null) ?? {},
      ),
      currentPart: (part >= 1 && part <= 4 ? part : 1) as 1 | 2 | 3 | 4,
      submittedAt: typeof r.submittedAt === "string" ? r.submittedAt : null,
      highlights: parseHighlights(r.highlights),
      isOwner: Boolean(r.isOwner),
    };
  } catch {
    return null;
  }
}

export type UpsertPublicListeningInput = {
  username: string;
  setId: string;
  testId: string;
  answers?: Record<number, string>;
  currentPart?: 1 | 2 | 3 | 4;
  submitted?: boolean;
  correctCount?: number;
  totalCount?: number;
  band?: number | null;
  highlights?: Highlight[];
};

export async function upsertPublicListening(
  input: UpsertPublicListeningInput,
): Promise<boolean> {
  try {
    const res = await fetch("/api/listening/public", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: input.username,
        setId: input.setId,
        testId: input.testId,
        ...(input.answers ? { answers: serializeAnswers(input.answers) } : {}),
        ...(input.currentPart ? { currentPart: input.currentPart } : {}),
        ...(input.submitted !== undefined ? { submitted: input.submitted } : {}),
        ...(input.correctCount !== undefined
          ? { correctCount: input.correctCount }
          : {}),
        ...(input.totalCount !== undefined
          ? { totalCount: input.totalCount }
          : {}),
        ...(input.band !== undefined ? { band: input.band } : {}),
        ...(input.highlights ? { highlights: input.highlights } : {}),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
