import { authFetch } from "@/lib/auth-context";
import type { Highlight } from "@/components/ielts";
import { countWordsFromHtml } from "@/lib/diary-stats";
import {
  countCompletedParts,
  type IeltsExamHubStatus,
  ieltsExamHubBadgeClass,
  ieltsExamHubRowClass,
} from "@/lib/ielts-exam-progress-shared";
import type { WritingTask1GuideProgress } from "@/lib/writing-task1-guide";
import type { WritingTask2GuideProgress } from "@/lib/writing-task2-guide";

export type WritingProgressFeedback = {
  task1?: unknown;
  task2?: unknown;
  task1Guide?: WritingTask1GuideProgress;
  task2Guide?: WritingTask2GuideProgress;
  /** Free-form Task 1 notes (tagged words highlighted separately). */
  task1NoteText?: string;
  task2NoteText?: string;
};

export type WritingProgressEntry = {
  setId: string;
  testId: string;
  task1Html: string;
  task2Html: string;
  tasksCompleted: number;
  highlights: Highlight[];
  isPublic: boolean;
  feedback: WritingProgressFeedback;
  updatedAt: string;
};

export type PublicWritingListItem = {
  username: string;
  setId: string;
  testId: string;
  tasksCompleted: number;
  updatedAt: string;
};

export type PublicWritingCustomPrompt = {
  id: string;
  task: number;
  prompt_text: string;
  image_url: string | null;
  sort_order: number;
};

export type PublicWritingDetail = {
  username: string;
  userId: string;
  setId: string;
  testId: string;
  task1Html: string;
  task2Html: string;
  tasksCompleted: number;
  updatedAt: string;
  isOwner: boolean;
  feedback?: WritingProgressFeedback;
  customTopic?: {
    title: string;
    topicId: string;
    prompts: PublicWritingCustomPrompt[];
  };
};

export type UpsertWritingProgressInput = {
  setId: string;
  testId: string;
  task1Html: string;
  task2Html: string;
  highlights?: Highlight[];
  feedback?: WritingProgressFeedback;
  isPublic?: boolean;
};

export const WRITING_TASK_COUNT = 2;
export const WRITING_TASK1_MIN_WORDS = 150;
export const WRITING_TASK2_MIN_WORDS = 250;

export {
  ieltsExamHubBadgeClass as writingHubBadgeClass,
  ieltsExamHubRowClass as writingHubRowClass,
};

export function computeWritingTasksBitmask(
  task1Html: string,
  task2Html: string,
): number {
  let mask = 0;
  if (countWordsFromHtml(task1Html) >= WRITING_TASK1_MIN_WORDS) mask |= 1;
  if (countWordsFromHtml(task2Html) >= WRITING_TASK2_MIN_WORDS) mask |= 2;
  return mask;
}

export function countWritingCompletedTasks(mask: number): number {
  return countCompletedParts(mask, WRITING_TASK_COUNT);
}

export function writingHasAnyDraft(
  task1Html: string,
  task2Html: string,
): boolean {
  return countWordsFromHtml(task1Html) > 0 || countWordsFromHtml(task2Html) > 0;
}

export function getWritingHubStatus(
  entry: WritingProgressEntry | undefined,
): IeltsExamHubStatus {
  if (!entry) return "not_started";
  const mask =
    entry.tasksCompleted ||
    computeWritingTasksBitmask(entry.task1Html, entry.task2Html);
  if (mask === (1 | 2)) return "done_strong";
  if (writingHasAnyDraft(entry.task1Html, entry.task2Html)) {
    return "in_progress";
  }
  return "not_started";
}

function parseHighlights(raw: unknown): Highlight[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (h): h is Highlight =>
      h != null &&
      typeof h === "object" &&
      typeof (h as Highlight).id === "string" &&
      typeof (h as Highlight).segmentId === "string" &&
      typeof (h as Highlight).start === "number" &&
      typeof (h as Highlight).end === "number",
  );
}

function mapRow(row: Record<string, unknown>): WritingProgressEntry {
  return {
    setId: String(row.setId ?? ""),
    testId: String(row.testId ?? ""),
    task1Html: typeof row.task1Html === "string" ? row.task1Html : "",
    task2Html: typeof row.task2Html === "string" ? row.task2Html : "",
    tasksCompleted: Number(row.tasksCompleted) || 0,
    highlights: parseHighlights(row.highlights),
    isPublic: row.isPublic !== false,
    feedback:
      row.feedback &&
      typeof row.feedback === "object" &&
      !Array.isArray(row.feedback)
        ? (row.feedback as WritingProgressFeedback)
        : {},
    updatedAt: String(row.updatedAt ?? ""),
  };
}

export async function getPublicWritingList(): Promise<PublicWritingListItem[]> {
  try {
    const res = await fetch("/api/writing/public", { cache: "no-store" });
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data.filter(
      (r): r is PublicWritingListItem =>
        r != null &&
        typeof r === "object" &&
        typeof (r as PublicWritingListItem).username === "string" &&
        typeof (r as PublicWritingListItem).setId === "string" &&
        typeof (r as PublicWritingListItem).testId === "string",
    );
  } catch {
    return [];
  }
}

export async function getPublicWritingByUsername(
  username: string,
  setId: string,
  testId: string,
): Promise<PublicWritingDetail | null> {
  try {
    const q = new URLSearchParams({ username, setId, testId });
    const res = await fetch(`/api/writing/public?${q}`, { cache: "no-store" });
    if (!res.ok) return null;
    const row = await res.json();
    if (!row || typeof row !== "object") return null;
    const r = row as Record<string, unknown>;
    const feedback =
      r.feedback &&
      typeof r.feedback === "object" &&
      !Array.isArray(r.feedback)
        ? (r.feedback as WritingProgressFeedback)
        : undefined;
    const customRaw = r.customTopic;
    const customTopic =
      customRaw &&
      typeof customRaw === "object" &&
      typeof (customRaw as { title?: unknown }).title === "string"
        ? {
            title: String((customRaw as { title: string }).title),
            topicId: String((customRaw as { topicId?: unknown }).topicId ?? ""),
            prompts: Array.isArray((customRaw as { prompts?: unknown }).prompts)
              ? ((customRaw as { prompts: PublicWritingCustomPrompt[] }).prompts ??
                [])
              : [],
          }
        : undefined;
    return {
      username: String(r.username ?? ""),
      userId: String(r.userId ?? ""),
      setId: String(r.setId ?? ""),
      testId: String(r.testId ?? ""),
      task1Html: typeof r.task1Html === "string" ? r.task1Html : "",
      task2Html: typeof r.task2Html === "string" ? r.task2Html : "",
      tasksCompleted: Number(r.tasksCompleted) || 0,
      updatedAt: String(r.updatedAt ?? ""),
      isOwner: Boolean(r.isOwner),
      feedback,
      customTopic,
    };
  } catch {
    return null;
  }
}

export async function getWritingProgress(
  setId: string,
  testId: string,
): Promise<WritingProgressEntry | null> {
  try {
    const res = await authFetch(
      `/api/writing/progress?setId=${encodeURIComponent(setId)}&testId=${encodeURIComponent(testId)}`,
    );
    if (!res.ok) return null;
    const row = await res.json();
    if (!row || typeof row !== "object") return null;
    return mapRow(row as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function getWritingProgressMap(): Promise<
  Map<string, WritingProgressEntry>
> {
  try {
    const res = await authFetch("/api/writing/progress");
    if (!res.ok) return new Map();
    const data = await res.json();
    if (!Array.isArray(data)) return new Map();
    const map = new Map<string, WritingProgressEntry>();
    for (const row of data) {
      if (!row || typeof row !== "object") continue;
      const entry = mapRow(row as Record<string, unknown>);
      map.set(`${entry.setId}:${entry.testId}`, entry);
    }
    return map;
  } catch {
    return new Map();
  }
}

export type UpsertWritingProgressResult = {
  ok: boolean;
  dailyWritingWords: number | null;
  dailyWritingCompleted: boolean;
};

export type UpsertPublicWritingInput = {
  username: string;
  setId: string;
  testId: string;
  task1Html: string;
  task2Html: string;
  highlights?: Highlight[];
};

/** Save via share link — no auth (tutor / anyone with URL). */
export async function upsertPublicWriting(
  input: UpsertPublicWritingInput,
): Promise<{
  ok: boolean;
  updatedAt?: string;
  dailyWritingWords?: number | null;
  dailyWritingCompleted?: boolean;
}> {
  try {
    const res = await fetch("/api/writing/public", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: input.username,
        setId: input.setId,
        testId: input.testId,
        task1Html: input.task1Html,
        task2Html: input.task2Html,
        highlights: input.highlights ?? [],
      }),
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as {
      ok?: boolean;
      updatedAt?: string;
      dailyWritingWords?: number | null;
      dailyWritingCompleted?: boolean;
    };
    return {
      ok: Boolean(data.ok),
      updatedAt: data.updatedAt,
      dailyWritingWords:
        typeof data.dailyWritingWords === "number"
          ? data.dailyWritingWords
          : null,
      dailyWritingCompleted: Boolean(data.dailyWritingCompleted),
    };
  } catch {
    return { ok: false };
  }
}

export async function upsertWritingProgress(
  input: UpsertWritingProgressInput,
): Promise<UpsertWritingProgressResult> {
  const fail = {
    ok: false,
    dailyWritingWords: null,
    dailyWritingCompleted: false,
  };
  try {
    const res = await authFetch("/api/writing/progress", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        setId: input.setId,
        testId: input.testId,
        task1Html: input.task1Html,
        task2Html: input.task2Html,
        highlights: input.highlights ?? [],
        ...(input.feedback ? { feedback: input.feedback } : {}),
        ...(typeof input.isPublic === "boolean"
          ? { isPublic: input.isPublic }
          : {}),
      }),
    });
    if (!res.ok) return fail;
    const data = (await res.json()) as {
      dailyWritingWords?: number | null;
      dailyWritingCompleted?: boolean;
    };
    return {
      ok: true,
      dailyWritingWords:
        typeof data.dailyWritingWords === "number"
          ? data.dailyWritingWords
          : null,
      dailyWritingCompleted: Boolean(data.dailyWritingCompleted),
    };
  } catch {
    return fail;
  }
}
