import { SPEAKING_AUDIO_BUCKET } from "@/lib/ielts-speaking-audio-storage";
import { parseRecordingClips } from "@/lib/ielts-speaking-recordings";
import { camTestQuestionPrefix } from "@/lib/speaking-cam-clear-history";
import {
  camMockSessionId,
  parseCamMockSessionMeta,
} from "@/lib/speaking-cam-mock-session";
import { parseCamRecordingSource } from "@/lib/speaking-cam-recording-status";
import type { SupabaseClient } from "@supabase/supabase-js";

function assertCamQuestionInTest(
  questionId: string,
  setId: string,
  testId: string,
): void {
  const prefix = camTestQuestionPrefix(setId, testId);
  if (
    !questionId.startsWith(prefix) ||
    questionId.endsWith(":mock") ||
    questionId === camMockSessionId(setId, testId)
  ) {
    throw new Error("invalid_question");
  }
}

function audioPathsFromAttempt(raw: unknown): string[] {
  if (!raw || typeof raw !== "object") return [];
  const row = raw as { audioPath?: string };
  return typeof row.audioPath === "string" && row.audioPath.trim()
    ? [row.audioPath.trim()]
    : [];
}

function audioPathsFromPracticeRow(row: {
  meta?: unknown;
  history?: unknown;
}): string[] {
  const paths = new Set<string>();
  if (row.meta && typeof row.meta === "object" && !Array.isArray(row.meta)) {
    const m = row.meta as { lastAudioPath?: string };
    if (typeof m.lastAudioPath === "string" && m.lastAudioPath.trim()) {
      paths.add(m.lastAudioPath.trim());
    }
    for (const clip of parseRecordingClips(row.meta)) {
      if (clip.audioPath && !clip.audioPath.startsWith("local-")) {
        paths.add(clip.audioPath);
      }
    }
  }
  if (Array.isArray(row.history)) {
    for (const item of row.history) {
      for (const p of audioPathsFromAttempt(item)) paths.add(p);
    }
  }
  return [...paths];
}

async function removeStoragePaths(
  storage: SupabaseClient | null,
  paths: string[],
): Promise<void> {
  if (!storage || paths.length === 0) return;
  const unique = [...new Set(paths.filter(Boolean))];
  const batchSize = 100;
  for (let i = 0; i < unique.length; i += batchSize) {
    const batch = unique.slice(i, i + batchSize);
    const { error } = await storage.storage
      .from(SPEAKING_AUDIO_BUCKET)
      .remove(batch);
    if (error) console.warn("[cam-delete] storage remove:", error.message);
  }
}

async function clearPracticeAggregateMeta(
  db: SupabaseClient,
  setId: string,
  testId: string,
): Promise<void> {
  const sessionId = camMockSessionId(setId, testId);
  const { data: row } = await db
    .from("ielts_practice")
    .select("history,meta,draft")
    .eq("question_id", sessionId)
    .maybeSingle();
  if (!row?.meta || typeof row.meta !== "object" || Array.isArray(row.meta)) {
    return;
  }
  const meta = { ...(row.meta as Record<string, unknown>) };
  delete meta.practiceSession;
  delete meta.practiceOverallBand;
  delete meta.practicePartBands;
  delete meta.practiceCompletedAt;

  const hasMock = parseCamMockSessionMeta(meta) != null;
  if (!hasMock && Object.keys(meta).length === 0) {
    await db.from("ielts_practice").delete().eq("question_id", sessionId);
    return;
  }

  await db.from("ielts_practice").upsert(
    {
      question_id: sessionId,
      draft: typeof row.draft === "string" ? row.draft : "",
      history: Array.isArray(row.history) ? row.history : [],
      meta,
    },
    { onConflict: "question_id" },
  );
}

type PracticeRow = {
  draft?: string | null;
  meta?: unknown;
  history?: unknown;
};

function nextMetaAfterHistory(
  prevMeta: Record<string, unknown>,
  history: unknown[],
): Record<string, unknown> {
  const next = history[0];
  if (!next || typeof next !== "object") {
    const { lastAudioPath: _a, shareId: _s, lastTranscript: _t, ...rest } =
      prevMeta;
    return rest;
  }
  const attempt = next as {
    answer?: string;
    audioPath?: string;
    shareId?: string;
  };
  return {
    ...prevMeta,
    lastAudioPath:
      typeof attempt.audioPath === "string" ? attempt.audioPath : undefined,
    shareId: typeof attempt.shareId === "string" ? attempt.shareId : undefined,
    lastTranscript:
      typeof attempt.answer === "string" ? attempt.answer : undefined,
  };
}

/** Remove one practice attempt (by practicedAt) for a Cam question. */
export async function deleteCamPracticeAttempt(
  db: SupabaseClient,
  storage: SupabaseClient | null,
  input: { setId: string; testId: string; questionId: string; practicedAt: string },
): Promise<{ deleted: boolean; clearedQuestion?: boolean }> {
  assertCamQuestionInTest(input.questionId, input.setId, input.testId);

  const { data: row } = await db
    .from("ielts_practice")
    .select("draft,history,meta")
    .eq("question_id", input.questionId)
    .maybeSingle();

  if (!row) return { deleted: false };

  const history = Array.isArray(row.history) ? [...row.history] : [];
  const idx = history.findIndex(
    (item) =>
      item &&
      typeof item === "object" &&
      (item as { practicedAt?: string }).practicedAt === input.practicedAt,
  );
  if (idx < 0) throw new Error("attempt_not_found");

  const removedPaths = audioPathsFromAttempt(history[idx]);
  history.splice(idx, 1);

  if (history.length === 0) {
    await deleteCamPracticeQuestion(db, storage, {
      setId: input.setId,
      testId: input.testId,
      questionId: input.questionId,
    });
    await clearPracticeAggregateMeta(db, input.setId, input.testId);
    return { deleted: true, clearedQuestion: true };
  }

  const prevMeta =
    row.meta && typeof row.meta === "object" && !Array.isArray(row.meta)
      ? { ...(row.meta as Record<string, unknown>) }
      : {};
  const nextAttempt = history[0] as { answer?: string } | undefined;
  const draft =
    typeof nextAttempt?.answer === "string" ? nextAttempt.answer : row.draft ?? "";

  await db.from("ielts_practice").upsert(
    {
      question_id: input.questionId,
      draft,
      history,
      meta: nextMetaAfterHistory(prevMeta, history),
    },
    { onConflict: "question_id" },
  );

  await removeStoragePaths(storage, removedPaths);
  await clearPracticeAggregateMeta(db, input.setId, input.testId);
  return { deleted: true, clearedQuestion: false };
}

/** Remove all practice attempts for one Cam question (per-question delete). */
export async function deleteCamPracticeQuestion(
  db: SupabaseClient,
  storage: SupabaseClient | null,
  input: { setId: string; testId: string; questionId: string },
): Promise<{ deleted: boolean }> {
  assertCamQuestionInTest(input.questionId, input.setId, input.testId);

  const { data: row } = await db
    .from("ielts_practice")
    .select("meta,history")
    .eq("question_id", input.questionId)
    .maybeSingle();

  const source = parseCamRecordingSource(row?.meta);
  if (source === "full_mock") {
    throw new Error("question_is_full_mock");
  }

  const audioPaths = row ? audioPathsFromPracticeRow(row) : [];
  const { data: share } = await db
    .from("ielts_speaking_shares")
    .select("audio_path")
    .eq("question_id", input.questionId)
    .maybeSingle();
  if (share?.audio_path?.trim()) audioPaths.push(share.audio_path.trim());

  await db.from("ielts_practice").delete().eq("question_id", input.questionId);
  await db
    .from("ielts_speaking_shares")
    .delete()
    .eq("question_id", input.questionId);
  await removeStoragePaths(storage, audioPaths);
  await clearPracticeAggregateMeta(db, input.setId, input.testId);
  return { deleted: true };
}

/** Remove full mock session only — keeps per-question practice rows. */
export async function deleteCamMockSession(
  db: SupabaseClient,
  storage: SupabaseClient | null,
  input: { setId: string; testId: string },
): Promise<{ deleted: boolean }> {
  const prefix = camTestQuestionPrefix(input.setId, input.testId);
  const sessionId = camMockSessionId(input.setId, input.testId);

  const { data: mockRow } = await db
    .from("ielts_practice")
    .select("draft,history,meta")
    .eq("question_id", sessionId)
    .maybeSingle();

  const mockAudioPaths: string[] = [];
  if (mockRow) {
    mockAudioPaths.push(...audioPathsFromPracticeRow(mockRow));
  }

  const { data: mockShares } = await db
    .from("ielts_speaking_shares")
    .select("audio_path")
    .eq("question_id", sessionId);
  for (const s of mockShares ?? []) {
    if (s.audio_path?.trim()) mockAudioPaths.push(s.audio_path.trim());
  }

  const { data: fullMockQuestions } = await db
    .from("ielts_practice")
    .select("question_id,meta,history")
    .like("question_id", `${prefix}%`)
    .neq("question_id", sessionId);

  for (const q of fullMockQuestions ?? []) {
    if (parseCamRecordingSource(q.meta) !== "full_mock") continue;
    mockAudioPaths.push(...audioPathsFromPracticeRow(q));
    await db.from("ielts_practice").delete().eq("question_id", q.question_id);
    await db
      .from("ielts_speaking_shares")
      .delete()
      .eq("question_id", q.question_id);
  }

  if (mockRow?.meta && typeof mockRow.meta === "object" && !Array.isArray(mockRow.meta)) {
    const prev = mockRow.meta as Record<string, unknown>;
    const keepPractice = prev.practiceSession === true;
    const nextMeta: Record<string, unknown> = {};
    if (keepPractice) {
      if (typeof prev.practiceOverallBand === "number") {
        nextMeta.practiceOverallBand = prev.practiceOverallBand;
      }
      if (prev.practicePartBands && typeof prev.practicePartBands === "object") {
        nextMeta.practicePartBands = prev.practicePartBands;
      }
      if (typeof prev.practiceCompletedAt === "string") {
        nextMeta.practiceCompletedAt = prev.practiceCompletedAt;
      }
      nextMeta.practiceSession = true;
    }

    if (Object.keys(nextMeta).length === 0) {
      await db.from("ielts_practice").delete().eq("question_id", sessionId);
    } else {
      await db.from("ielts_practice").upsert(
        {
          question_id: sessionId,
          draft: "",
          history: [],
          meta: nextMeta,
        },
        { onConflict: "question_id" },
      );
    }
  } else {
    await db.from("ielts_practice").delete().eq("question_id", sessionId);
  }

  await db.from("ielts_speaking_shares").delete().eq("question_id", sessionId);
  await removeStoragePaths(storage, mockAudioPaths);
  return { deleted: true };
}
