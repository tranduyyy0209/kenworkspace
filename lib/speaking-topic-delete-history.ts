import { SPEAKING_AUDIO_BUCKET } from "@/lib/ielts-speaking-audio-storage";
import { parseRecordingClips } from "@/lib/ielts-speaking-recordings";
import type { SupabaseClient } from "@supabase/supabase-js";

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
    if (error) console.warn("[topic-delete] storage remove:", error.message);
  }
}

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

export async function deleteTopicPracticeAttempt(
  db: SupabaseClient,
  storage: SupabaseClient | null,
  input: { topicId: string; questionId: string; practicedAt: string },
): Promise<{ deleted: boolean; clearedQuestion?: boolean }> {
  const { data: question } = await db
    .from("ielts_questions")
    .select("id")
    .eq("id", input.questionId)
    .eq("topic_id", input.topicId)
    .maybeSingle();
  if (!question) throw new Error("invalid_question");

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
    await deleteTopicPracticeQuestion(db, storage, {
      topicId: input.topicId,
      questionId: input.questionId,
    });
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
  return { deleted: true, clearedQuestion: false };
}

export async function deleteTopicPracticeQuestion(
  db: SupabaseClient,
  storage: SupabaseClient | null,
  input: { topicId: string; questionId: string },
): Promise<{ deleted: boolean }> {
  const { data: question } = await db
    .from("ielts_questions")
    .select("id")
    .eq("id", input.questionId)
    .eq("topic_id", input.topicId)
    .maybeSingle();
  if (!question) throw new Error("invalid_question");

  const { data: row } = await db
    .from("ielts_practice")
    .select("meta,history")
    .eq("question_id", input.questionId)
    .maybeSingle();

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
  return { deleted: true };
}
