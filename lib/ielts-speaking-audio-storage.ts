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

export function requireServiceStorage(): SupabaseClient {
  const db = getSupabaseServiceClient();
  if (!db) {
    throw new Error("missing_service_role");
  }
  return db;
}

export function buildAudioStoragePath(questionId: string, ext: string): string {
  const safeQ = questionId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  return `practice/${safeQ}/${Date.now()}.${ext}`;
}
