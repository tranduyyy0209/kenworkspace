import { toast } from "react-toastify";
import { authFetch } from "@/lib/auth-context";
import { markDailyTask } from "@/components/daily-tasks/daily-tasks-auto-detect";
import type { ChecklistEntry } from "@/lib/ielts-checklist/model";
import { CHECKLIST_ENTRY_EVENT } from "@/lib/ielts-checklist/record-parts";
import { parseCamQuestionMeta } from "@/lib/daily-ielts-speaking-part-mark";
import { IELTS_SPEAKING_DAILY_TASK_ID } from "@/lib/daily-ielts-speaking-task";
import { scoreMockQuestionsWithProgress } from "@/lib/ielts-speaking-exam-machine";
import {
  formatBandDisplay,
  type MockScoreAggregate,
  type MockScoreQuestionInput,
} from "@/lib/ielts-speaking-mock-score";

/** Uploads normally take ~10 s; after this, score with the live transcripts. */
const UPLOAD_WAIT_MS = 45_000;

/** Log the mistakes of the scored answers, to be said again from tomorrow. Never throws. */
export async function logSpeakingMistakes(result: MockScoreAggregate): Promise<void> {
  const questions = result.questions
    .filter((q) => q.overall_band != null)
    .map((q) => ({ questionId: q.questionId, questionText: q.questionText, part: q.part }));
  if (questions.length === 0) return;
  try {
    const res = await authFetch("/api/ielts-mistakes/speaking/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questions: questions.slice(0, 20) }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { added, repeated } = (await res.json()) as { added: number; repeated: number };
    if (added + repeated > 0) {
      toast.info(`${added + repeated} Speaking ${added + repeated === 1 ? "mistake" : "mistakes"} to say again tomorrow`);
    }
  } catch (e) {
    console.error("speaking mistakes", e);
    toast.error("Your score is saved, but its mistakes were not logged.");
  }
}

/** Put the scored Cambridge parts into Progress. Never throws: the scores themselves are saved. */
export async function recordSpeakingResult(
  result: MockScoreAggregate,
  opts: { finished: boolean; daily: boolean },
): Promise<ChecklistEntry[]> {
  const parts = new Map<string, NonNullable<ReturnType<typeof parseCamQuestionMeta>>>();
  for (const q of result.questions) {
    const meta = q.overall_band != null ? parseCamQuestionMeta(q.questionId) : null;
    if (meta) parts.set(`${meta.setId}|${meta.testId}|${meta.part}`, meta);
  }
  const entries: ChecklistEntry[] = [];
  for (const meta of parts.values()) {
    try {
      const res = await authFetch("/api/ielts-checklist/speaking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...meta, finished: opts.finished }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { entry: ChecklistEntry | null; scored?: number; total?: number };
      if (!data.entry) continue;
      entries.push(data.entry);
      window.dispatchEvent(new CustomEvent(CHECKLIST_ENTRY_EVENT, { detail: data.entry }));
      if (opts.daily) markDailyTask(IELTS_SPEAKING_DAILY_TASK_ID);
      const missing = (data.total ?? 0) - (data.scored ?? 0);
      toast.success(
        `Speaking Part ${meta.part}: band ${formatBandDisplay(data.entry.band)}, saved to Progress` +
          (missing > 0 ? ` (${data.scored}/${data.total} answers heard and scored, say the others again)` : ""),
      );
    } catch (e) {
      console.error("speaking progress save", e);
      toast.error("The score is saved, but Progress was not updated.");
    }
  }
  return entries;
}

export type SpeakingScoreJob = {
  /** Redo: this take was thrown away. */
  cancelled: boolean;
  /** The learner left the screen: report by toast. */
  left: boolean;
};

let running = 0;
/** Answers being scored in the background right now. */
const scoringIds = new Set<string>();
export const isSpeakingAnswerScoring = (questionId: string) => scoringIds.has(questionId);

const warnBeforeClose = (e: BeforeUnloadEvent) => e.preventDefault();
const release = () => {
  if (--running === 0) window.removeEventListener("beforeunload", warnBeforeClose);
};

/**
 * Score answers and put them into Progress. It does not belong to any screen: leaving the
 * exam does not stop it, only closing the tab does (the browser asks first).
 * Null when cancelled; throws when nothing could be scored.
 */
export async function runSpeakingScoreJob(input: {
  job: SpeakingScoreJob;
  /** Resolves once the recordings are uploaded; `fallback` is used if that takes too long. */
  answers: Promise<MockScoreQuestionInput[]>;
  fallback: MockScoreQuestionInput[];
  locale: "en" | "vi";
  /** The whole part was done in one go. */
  finished: boolean;
  onProgress: (done: number, total: number) => void;
}): Promise<MockScoreAggregate | null> {
  const { job } = input;
  const ids = input.fallback.map((a) => a.questionId);
  ids.forEach((id) => scoringIds.add(id));
  if (running++ === 0) window.addEventListener("beforeunload", warnBeforeClose);
  try {
    const answers = await Promise.race([
      input.answers,
      new Promise<MockScoreQuestionInput[]>((r) => setTimeout(() => r(input.fallback), UPLOAD_WAIT_MS)),
    ]);
    if (job.cancelled) return null;
    const scorable = answers.filter((a) => a.transcript?.trim() || a.audioPath?.trim());
    if (scorable.length === 0) throw new Error("no_answer");
    const result = await scoreMockQuestionsWithProgress(
      scorable,
      input.locale,
      input.onProgress,
      () => job.cancelled,
    );
    if (job.cancelled) return null;
    if (result.questions.every((q) => q.overall_band == null)) throw new Error("score_failed");
    const entries = await recordSpeakingResult(result, { finished: input.finished, daily: true });
    // The score shows at once; the tab still warns before closing until the mistakes are logged.
    running++;
    void logSpeakingMistakes(result).finally(release);
    if (job.left && entries.length === 0) {
      toast.success(`Speaking: band ${formatBandDisplay(result.mockOverallBand)}`);
    }
    return result;
  } catch (e) {
    if (job.left && !job.cancelled) {
      toast.error("Couldn't score your Speaking answers. They are saved: score them from Progress.");
    }
    throw e;
  } finally {
    ids.forEach((id) => scoringIds.delete(id));
    release();
  }
}
