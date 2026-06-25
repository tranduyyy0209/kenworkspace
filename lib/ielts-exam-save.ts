import {
  upsertPublicReading,
  upsertReadingProgress,
} from "@/lib/reading-progress";
import {
  upsertPublicListening,
  upsertListeningProgress,
} from "@/lib/listening-progress";
import {
  upsertPublicWriting,
  upsertWritingProgress,
} from "@/lib/writing-progress";
import type { ReadingAnswer } from "@/lib/reading-data";
import type { StoredReadingExplanationEntry } from "@/lib/reading-progress-review";
import { notifyIeltsHubProgressChanged } from "@/lib/ielts-hub-progress-events";
import { authFetch } from "@/lib/auth-context";

function formatIeltsLabel(id: string): string {
  return id.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

async function postListeningHistory(
  setId: string,
  testId: string,
  correctCount: number,
  totalCount: number,
  band: number | null | undefined,
  part: number | null,
  answers?: Record<number, string>,
): Promise<void> {
  if (correctCount === 0) return; // submit-to-see-answers, not a real attempt
  try {
    await authFetch("/api/listening/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        setId,
        testId,
        setLabel: formatIeltsLabel(setId),
        testLabel: formatIeltsLabel(testId),
        correctCount,
        totalCount,
        band: band ?? null,
        part: part ?? null,
        date: new Date().toISOString(),
        answers: answers ?? null,
      }),
    });
  } catch {
    // non-critical — don't fail the main save
  }
}

async function postReadingHistory(
  setId: string,
  testId: string,
  correctCount: number,
  totalCount: number,
  band: number | null | undefined,
): Promise<void> {
  try {
    await authFetch("/api/reading/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        setId,
        testId,
        setLabel: formatIeltsLabel(setId),
        testLabel: formatIeltsLabel(testId),
        correctCount,
        totalCount,
        band: band ?? null,
        date: new Date().toISOString(),
      }),
    });
  } catch {
    // non-critical
  }
}

type AuthUser = { username?: string } | null;

type ReadingExamProgressSaveInput = {
  user: AuthUser;
  username: string;
  setId: string;
  testId: string;
  answers: Record<number, string>;
  currentPart: 1 | 2 | 3;
  submitted?: boolean;
  retake?: boolean;
  sectionKey?: string | null;
  correctCount?: number;
  totalCount?: number;
  band?: number | null;
  explanationsByQuestion?: Record<number, StoredReadingExplanationEntry>;
  correctAnswers?: Record<number, ReadingAnswer>;
  timeTakenSeconds?: number | null;
};

export async function saveReadingExamProgress(
  input: ReadingExamProgressSaveInput,
): Promise<boolean> {
  const payload = {
    setId: input.setId,
    testId: input.testId,
    answers: input.answers,
    currentPart: input.currentPart,
    submitted: input.submitted,
    retake: input.retake,
    sectionKey: input.sectionKey,
    correctCount: input.correctCount,
    totalCount: input.totalCount,
    band: input.band,
    explanationsByQuestion: input.explanationsByQuestion,
    correctAnswers: input.correctAnswers,
    timeTakenSeconds: input.timeTakenSeconds,
  };
  if (input.user) {
    const ok = await upsertReadingProgress(payload);
    if (ok) {
      notifyIeltsHubProgressChanged();
      if (input.submitted && typeof input.correctCount === "number" && typeof input.totalCount === "number") {
        void postReadingHistory(input.setId, input.testId, input.correctCount, input.totalCount, input.band);
      }
    }
    return ok;
  }
  const ok = await upsertPublicReading({
    username: input.username,
    ...payload,
  });
  if (ok) notifyIeltsHubProgressChanged();
  return ok;
}

export async function saveListeningExamProgress(input: {
  user: AuthUser;
  username: string;
  setId: string;
  testId: string;
  answers: Record<number, string>;
  currentPart: 1 | 2 | 3 | 4;
  submitted?: boolean;
  sectionKey?: string | null;
  historyPart?: number | null;
  correctCount?: number;
  totalCount?: number;
  band?: number | null;
  historyAnswers?: Record<number, string>;
}): Promise<boolean> {
  const payload = {
    setId: input.setId,
    testId: input.testId,
    answers: input.answers,
    currentPart: input.currentPart,
    submitted: input.submitted,
    sectionKey: input.sectionKey,
    correctCount: input.correctCount,
    totalCount: input.totalCount,
    band: input.band,
  };
  if (input.user) {
    const ok = await upsertListeningProgress(payload);
    if (ok) {
      notifyIeltsHubProgressChanged();
      if (input.submitted && typeof input.correctCount === "number" && typeof input.totalCount === "number") {
        void postListeningHistory(
          input.setId, input.testId,
          input.correctCount, input.totalCount, input.band,
          input.historyPart ?? null,
          input.historyAnswers ?? input.answers,
        );
      }
    }
    return ok;
  }
  const ok = await upsertPublicListening({
    username: input.username,
    ...payload,
  });
  if (ok) notifyIeltsHubProgressChanged();
  return ok;
}

export async function saveWritingExamProgress(input: {
  user: AuthUser;
  username: string;
  setId: string;
  testId: string;
  task1Html: string;
  task2Html: string;
  feedback?: Record<string, unknown>;
}) {
  if (input.user) {
    const result = await upsertWritingProgress({
      setId: input.setId,
      testId: input.testId,
      task1Html: input.task1Html,
      task2Html: input.task2Html,
      ...(input.feedback ? { feedback: input.feedback } : {}),
    });
    if (result.ok) notifyIeltsHubProgressChanged();
    return result;
  }
  const result = await upsertPublicWriting({
    username: input.username,
    setId: input.setId,
    testId: input.testId,
    task1Html: input.task1Html,
    task2Html: input.task2Html,
  });
  if (result.ok) notifyIeltsHubProgressChanged();
  return {
    ok: result.ok,
    dailyWritingWords: result.dailyWritingWords ?? null,
    dailyWritingCompleted: result.dailyWritingCompleted ?? false,
  };
}
