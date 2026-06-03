import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseServiceClient } from "@/lib/supabase-server";

export const SPEAKING_AUDIO_BUCKET = "ielts-speaking-audio";

export function audioExtensionFromMime(mime: string): string {
  const m = mime.toLowerCase();
  if (m.includes("mp4") || m.includes("m4a")) return "m4a";
  if (m.includes("ogg")) return "ogg";
  if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
  if (m.includes("wav")) return "wav";
  return "webm";
}

export type OpenAiInputAudioFormat = "wav" | "mp3";

export function openAiAudioFormat(ext: string): OpenAiInputAudioFormat {
  const e = ext.toLowerCase().replace(/^\./, "");
  if (e === "wav") return "wav";
  if (e === "mp3" || e === "m4a" || e === "mp4" || e === "webm" || e === "ogg") {
    return "mp3";
  }
  return "mp3";
}

export async function uploadSpeakingAudio(
  db: SupabaseClient,
  storagePath: string,
  buffer: Buffer,
  contentType: string,
): Promise<void> {
  await ensureSpeakingAudioBucket(db);
  const { error } = await db.storage
    .from(SPEAKING_AUDIO_BUCKET)
    .upload(storagePath, buffer, {
      contentType: contentType || "audio/webm",
      upsert: true,
    });
  if (error) throw error;
}

export async function downloadSpeakingAudio(
  db: SupabaseClient,
  storagePath: string,
): Promise<Buffer> {
  const { data, error } = await db.storage
    .from(SPEAKING_AUDIO_BUCKET)
    .download(storagePath);
  if (error || !data) throw error ?? new Error("download_failed");
  const ab = await data.arrayBuffer();
  return Buffer.from(ab);
}

export async function signedSpeakingAudioUrl(
  db: SupabaseClient,
  storagePath: string,
  expiresSec = 60 * 60 * 24 * 7,
): Promise<string | null> {
  const { data, error } = await db.storage
    .from(SPEAKING_AUDIO_BUCKET)
    .createSignedUrl(storagePath, expiresSec);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export function isSpeakingStorageEnvConfigured(): boolean {
  return getSupabaseServiceClient() != null;
}

export function requireServiceStorage(): SupabaseClient {
  const db = getSupabaseServiceClient();
  if (!db) {
    const missing: string[] = [];
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) {
      missing.push("NEXT_PUBLIC_SUPABASE_URL");
    }
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
      missing.push("SUPABASE_SERVICE_ROLE_KEY");
    }
    throw new Error(
      missing.length > 0
        ? `missing_env:${missing.join(",")}`
        : "missing_service_role",
    );
  }
  return db;
}

export function buildAudioStoragePath(questionId: string, ext: string): string {
  const safeQ = questionId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  return `practice/${safeQ}/${Date.now()}.${ext}`;
}

export function mimeTypeForAudioExt(ext: string): string {
  const e = ext.toLowerCase().replace(/^\./, "");
  if (e === "webm") return "audio/webm";
  if (e === "m4a" || e === "mp4") return "audio/mp4";
  if (e === "ogg") return "audio/ogg";
  if (e === "wav") return "audio/wav";
  if (e === "mp3" || e === "mpeg") return "audio/mpeg";
  return "application/octet-stream";
}

/** Stable File for OpenAI Whisper (Node FormData uploads often lack type/name). */
export function whisperFileFromBuffer(
  buffer: Buffer,
  ext: string,
  mimeHint?: string,
): File {
  const extNorm = ext.toLowerCase().replace(/^\./, "");
  const mime =
    mimeHint?.split(";")[0]?.trim() || mimeTypeForAudioExt(extNorm);
  return new File([new Uint8Array(buffer)], `answer.${extNorm}`, { type: mime });
}

let bucketEnsured = false;

/** Create private bucket once per runtime if missing (service role). */
export async function ensureSpeakingAudioBucket(db: SupabaseClient): Promise<void> {
  if (bucketEnsured) return;
  try {
    const { data: buckets, error: listErr } = await db.storage.listBuckets();
    if (!listErr && buckets?.some((b) => b.name === SPEAKING_AUDIO_BUCKET || b.id === SPEAKING_AUDIO_BUCKET)) {
      bucketEnsured = true;
      return;
    }
    if (!listErr) {
      const { error: createErr } = await db.storage.createBucket(SPEAKING_AUDIO_BUCKET, {
        public: false,
        fileSizeLimit: 25 * 1024 * 1024,
      });
      if (createErr && !/already exists/i.test(createErr.message)) {
        console.warn("[ielts-speaking-audio] createBucket:", createErr.message);
      }
    }
  } catch (e) {
    console.warn("[ielts-speaking-audio] ensure bucket:", e);
  }
  bucketEnsured = true;
}

export function isStorageConfigError(err: unknown): boolean {
  const msg =
    err && typeof err === "object" && "message" in err
      ? String((err as { message: string }).message)
      : String(err ?? "");
  return /bucket not found|missing service role|missing_service_role|storage unavailable|row-level security|RLS|JWT|service_role/i.test(
    msg,
  );
}

export function isTranscriptionError(err: unknown): boolean {
  const msg =
    err && typeof err === "object" && "message" in err
      ? String((err as { message: string }).message)
      : String(err ?? "");
  return /transcription|whisper|invalid file format|audio file/i.test(msg);
}
